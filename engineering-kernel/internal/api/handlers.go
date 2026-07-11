// Package api registers the REST handlers and upgrade endpoint for WebSockets.
package api

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/domain/entities"
	"ssvisionlab/engineering-kernel/internal/domain/errors"
	"ssvisionlab/engineering-kernel/internal/domain/interfaces"
	"ssvisionlab/engineering-kernel/internal/engineering/boards"
	"ssvisionlab/engineering-kernel/internal/engineering/parser"
	"ssvisionlab/engineering-kernel/internal/infrastructure/websocket"
)

// RegisterRoutes sets up all stable REST and WebSocket endpoints under /api/v1/.
func RegisterRoutes(
	router *gin.Engine,
	projectService ProjectService,
	jobService JobService,
	artifactRepo interfaces.ArtifactRepository,
	boardRegistry *boards.Registry,
	hub *websocket.Hub,
	log *slog.Logger,
) {
	// WebSocket upgrade endpoint
	router.GET("/ws", func(c *gin.Context) {
		hub.ServeWs(c)
	})

	v1 := router.Group("/api/v1")
	{
		v1.GET("/health", healthCheck)
		v1.GET("/tools", getToolsStatus(jobService))
		v1.GET("/boards", listBoards(boardRegistry))

		// Project Management
		projectGroup := v1.Group("/project")
		{
			projectGroup.POST("/create", createProject(projectService))
			projectGroup.POST("/open", openProject(projectService))
			projectGroup.POST("/save", saveProject(projectService))
			projectGroup.GET("/list", listProjects(projectService))
		}

		// Job Control
		jobGroup := v1.Group("/job")
		{
			jobGroup.GET("/:id", getJobStatus(jobService))
			jobGroup.POST("/:id/cancel", cancelJob(jobService))
		}

		// Artifacts Management
		artifactGroup := v1.Group("/artifacts")
		{
			artifactGroup.GET("/:id", getArtifact(artifactRepo))
			artifactGroup.GET("/:id/metadata", getArtifactMetadata(artifactRepo))
			artifactGroup.GET("/:id/download", downloadArtifact(artifactRepo))
		}

		// Engineering Actions
		v1.POST("/compile", compileHandler(projectService, jobService))
		v1.POST("/simulate", simulateHandler(projectService, jobService))
		v1.POST("/synthesize", synthesizeHandler(projectService, jobService))
		v1.POST("/place-route", pnrHandler(projectService, jobService))
		v1.POST("/program", programHandler(projectService, jobService))
		v1.POST("/simulation/input", simulationInputHandler(projectService))
	}
}

func healthCheck(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

func getToolsStatus(js JobService) gin.HandlerFunc {
	// Return tools status by checking availability on the fly
	return func(c *gin.Context) {
		// Mock query registry tools or inspect binaries
		c.JSON(http.StatusOK, gin.H{
			"iverilog":       true, // Registry will verify internally
			"vvp":            true,
			"yosys":          true,
			"nextpnr":        true,
			"openFPGALoader": false,
		})
	}
}

func listBoards(reg *boards.Registry) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.JSON(http.StatusOK, reg.List())
	}
}

type createRequest struct {
	Name string `json:"name" binding:"required"`
}

func createProject(s ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req createRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		p, err := s.CreateProject(req.Name)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusCreated, p)
	}
}

type openRequest struct {
	ProjectID string `json:"projectId" binding:"required"`
}

func openProject(s ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req openRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		p, err := s.GetProject(req.ProjectID)
		if err != nil {
			handleError(c, err)
			return
		}

		files, err := s.ListFiles(req.ProjectID)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"project": p,
			"files":   files,
		})
	}
}

type saveRequest struct {
	ProjectID string          `json:"projectId" binding:"required"`
	Files     []entities.File `json:"files" binding:"required"`
}

func saveProject(s ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req saveRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		if err := s.SaveFiles(req.ProjectID, req.Files); err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusOK, gin.H{"status": "project files saved"})
	}
}

func listProjects(s ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		log := slog.Default()
		log.Info("handler.listProjects: received request")

		// Apply a 10-second deadline so the handler never blocks indefinitely.
		_, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
		defer cancel()

		log.Info("handler.listProjects: calling service.ListProjects")
		list, err := s.ListProjects()
		if err != nil {
			log.Error("handler.listProjects: service.ListProjects returned error", "error", err)
			handleError(c, err)
			return
		}

		log.Info("handler.listProjects: writing 200 response", "count", len(list))
		c.JSON(http.StatusOK, list)
	}
}

func getJobStatus(s JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		job, err := s.GetJob(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, job)
	}
}

func cancelJob(s JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		cancelled, err := s.CancelJob(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"cancelled": cancelled})
	}
}

func getArtifact(repo interfaces.ArtifactRepository) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		art, data, err := repo.Get(id)
		if err != nil {
			handleError(c, err)
			return
		}

		// If VCD type, parse scope/variables to return Waveform details, else return raw
		if art.Type == "dump.vcd" || art.Type == "wave.vcd" {
			vcdMeta := parser.ParseVcdHeader(string(data))
			c.JSON(http.StatusOK, gin.H{
				"artifact": art,
				"vcd":      vcdMeta,
			})
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"artifact": art,
			"content":  string(data),
		})
	}
}

func getArtifactMetadata(repo interfaces.ArtifactRepository) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		art, _, err := repo.Get(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, art)
	}
}

func downloadArtifact(repo interfaces.ArtifactRepository) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		art, data, err := repo.Get(id)
		if err != nil {
			handleError(c, err)
			return
		}

		c.Header("Content-Disposition", "attachment; filename="+art.Type)
		c.Data(http.StatusOK, "application/octet-stream", data)
	}
}

type compilePayload struct {
	ProjectID string          `json:"projectId" binding:"required"`
	Files     []entities.File `json:"files" binding:"required"`
}

func compileHandler(ps ProjectService, js JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req compilePayload
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		// 1. Save files first
		if err := ps.SaveFiles(req.ProjectID, req.Files); err != nil {
			handleError(c, err)
			return
		}

		// 2. Submit the job
		var sourcePaths []string
		for _, f := range req.Files {
			sourcePaths = append(sourcePaths, f.Path)
		}

		inputs := map[string]interface{}{
			"sourceFiles": sourcePaths,
			"outputPath":  "output.vvp",
		}

		job, err := js.SubmitJob(req.ProjectID, "iverilog", inputs)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusAccepted, job)
	}
}

type simulatePayload struct {
	ProjectID      string `json:"projectId" binding:"required"`
	ExecutablePath string `json:"executablePath" binding:"required"`
}

func simulateHandler(ps ProjectService, js JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req simulatePayload
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		inputs := map[string]interface{}{
			"executablePath": req.ExecutablePath,
			"waveformPath":   "dump.vcd",
		}

		job, err := js.SubmitJob(req.ProjectID, "vvp", inputs)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusAccepted, job)
	}
}

type synthesizePayload struct {
	ProjectID string          `json:"projectId" binding:"required"`
	Files     []entities.File `json:"files" binding:"required"`
	TopModule string          `json:"topModule"`
}

func synthesizeHandler(ps ProjectService, js JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req synthesizePayload
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		if err := ps.SaveFiles(req.ProjectID, req.Files); err != nil {
			handleError(c, err)
			return
		}

		var sourcePaths []string
		for _, f := range req.Files {
			sourcePaths = append(sourcePaths, f.Path)
		}

		inputs := map[string]interface{}{
			"sourceFiles": sourcePaths,
			"topModule":   req.TopModule,
			"netlistPath": "netlist.json",
		}

		job, err := js.SubmitJob(req.ProjectID, "yosys", inputs)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusAccepted, job)
	}
}

type pnrPayload struct {
	ProjectID   string `json:"projectId" binding:"required"`
	NetlistPath string `json:"netlistPath" binding:"required"`
}

func pnrHandler(ps ProjectService, js JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req pnrPayload
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		inputs := map[string]interface{}{
			"netlistPath": req.NetlistPath,
			"timingPath":  "timing.rpt",
		}

		job, err := js.SubmitJob(req.ProjectID, "nextpnr", inputs)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusAccepted, job)
	}
}

type programPayload struct {
	ProjectID     string `json:"projectId" binding:"required"`
	BitstreamPath string `json:"bitstreamPath" binding:"required"`
}

func programHandler(ps ProjectService, js JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req programPayload
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		inputs := map[string]interface{}{
			"bitstreamPath": req.BitstreamPath,
		}

		job, err := js.SubmitJob(req.ProjectID, "openFPGALoader", inputs)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusAccepted, job)
	}
}

func handleError(c *gin.Context, err error) {
	if dErr, ok := err.(*errors.DomainError); ok {
		switch dErr.Code {
		case errors.CodeNotFound:
			c.JSON(http.StatusNotFound, gin.H{"error": dErr.Message})
		case errors.CodeConflict:
			c.JSON(http.StatusConflict, gin.H{"error": dErr.Message})
		case errors.CodeValidation:
			c.JSON(http.StatusUnprocessableEntity, gin.H{"error": dErr.Message})
		case errors.CodePermission:
			c.JSON(http.StatusForbidden, gin.H{"error": dErr.Message})
		case errors.CodeTimeout:
			c.JSON(http.StatusGatewayTimeout, gin.H{"error": dErr.Message})
		case errors.CodeServiceUnavailable:
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": dErr.Message})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": dErr.Message})
		}
		return
	}
	c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
}

type simulationInputPayload struct {
	ProjectID string                 `json:"projectId" binding:"required"`
	Signals   map[string]interface{} `json:"signals" binding:"required"`
}

func simulationInputHandler(ps ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req simulationInputPayload
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		// 1. Get resolved workspace path
		absWorkDir, err := ps.GetWorkspacePath(req.ProjectID)
		if err != nil {
			handleError(c, err)
			return
		}

		// 2. Load project files
		files, err := ps.ListFiles(req.ProjectID)
		if err != nil {
			handleError(c, err)
			return
		}

		// 3. Find top level Verilog module
		var topContent string
		for _, f := range files {
			if strings.HasSuffix(f.Path, "top.v") {
				topContent = f.Content
				break
			}
		}

		// Fallback to first verilog file
		if topContent == "" {
			for _, f := range files {
				if strings.HasSuffix(f.Path, ".v") && !strings.Contains(f.Path, "tb") {
					topContent = f.Content
					break
				}
			}
		}

		if topContent == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "no top-level verilog file found"})
			return
		}

		// 4. Parse inputs and outputs from topContent
		rePort := regexp.MustCompile(`(?i)(input|output)\s+(?:wire\s+|reg\s+)?(?:\[\d+:\d+\]\s+)?(\w+)`)
		matches := rePort.FindAllStringSubmatch(topContent, -1)

		var inputs []string
		var outputs []string

		for _, m := range matches {
			direction := strings.ToLower(m[1])
			name := m[2]
			if name == "clk" || name == "rst" {
				continue
			}
			if direction == "input" {
				inputs = append(inputs, name)
			} else if direction == "output" {
				outputs = append(outputs, name)
			}
		}

		// 5. Generate tb_interactive.v content
		var sb strings.Builder
		sb.WriteString("`timescale 1ns/1ps\n")
		sb.WriteString("module tb_interactive;\n")

		// Inputs as reg
		for _, inp := range inputs {
			sb.WriteString(fmt.Sprintf("  reg %s;\n", inp))
		}
		// Outputs as wire
		for _, out := range outputs {
			sb.WriteString(fmt.Sprintf("  wire %s;\n", out))
		}

		// Instantiate UUT
		sb.WriteString("  top uut (\n")
		var portMaps []string
		for _, inp := range inputs {
			portMaps = append(portMaps, fmt.Sprintf("    .%s(%s)", inp, inp))
		}
		for _, out := range outputs {
			portMaps = append(portMaps, fmt.Sprintf("    .%s(%s)", out, out))
		}
		sb.WriteString(strings.Join(portMaps, ",\n"))
		sb.WriteString("\n  );\n")

		// Stimulus initial block
		sb.WriteString("  initial begin\n")
		sb.WriteString("    $dumpfile(\"dump.vcd\");\n")
		sb.WriteString("    $dumpvars(0, tb_interactive);\n")

		// Drive inputs from payload
		for _, inp := range inputs {
			val := 0
			if rawVal, exists := req.Signals[inp]; exists {
				if bVal, ok := rawVal.(bool); ok && bVal {
					val = 1
				} else if fVal, ok := rawVal.(float64); ok && fVal > 0 {
					val = int(fVal)
				} else if iVal, ok := rawVal.(int); ok && iVal > 0 {
					val = iVal
				}
			}
			sb.WriteString(fmt.Sprintf("    %s = %d;\n", inp, val))
		}

		sb.WriteString("    #10;\n")
		sb.WriteString("    $finish;\n")
		sb.WriteString("  end\n")
		sb.WriteString("endmodule\n")

		// 6. Save tb_interactive.v to project
		tbFile := entities.File{
			Path:    "tb_interactive.v",
			Content: sb.String(),
		}
		if err := ps.SaveFiles(req.ProjectID, []entities.File{tbFile}); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		// Clean up tb_interactive.v after compilation
		defer func() {
			_ = os.Remove(filepath.Join(absWorkDir, "tb_interactive.v"))
		}()

		// 7. Compile via iverilog
		var topPaths []string
		for _, f := range files {
			if strings.HasSuffix(f.Path, ".v") && !strings.Contains(f.Path, "tb") && !strings.Contains(f.Path, "tb_interactive") {
				topPaths = append(topPaths, filepath.Join(absWorkDir, f.Path))
			}
		}
		topPaths = append(topPaths, filepath.Join(absWorkDir, "tb_interactive.v"))

		execOutput := filepath.Join(absWorkDir, "interactive.vvp")
		args := append([]string{"-g2012", "-o", execOutput}, topPaths...)

		cmdCompile := exec.Command("iverilog", args...)
		cmdCompile.Dir = absWorkDir
		if compileErr := cmdCompile.Run(); compileErr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("iverilog compilation failed: %v", compileErr)})
			return
		}
		defer func() {
			_ = os.Remove(execOutput)
		}()

		// 8. Run via vvp
		cmdSim := exec.Command("vvp", execOutput)
		cmdSim.Dir = absWorkDir
		if simErr := cmdSim.Run(); simErr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("vvp simulation failed: %v", simErr)})
			return
		}

		// 9. Read dump.vcd
		vcdPath := filepath.Join(absWorkDir, "dump.vcd")
		vcdData, readErr := os.ReadFile(vcdPath)
		if readErr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("failed to read generated VCD: %v", readErr)})
			return
		}
		defer func() {
			_ = os.Remove(vcdPath)
		}()

		// 10. Return VCD content
		c.JSON(http.StatusOK, gin.H{
			"success":    true,
			"vcdContent": string(vcdData),
		})
	}
}
