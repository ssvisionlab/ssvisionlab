package services

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"

	"github.com/google/uuid"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/infrastructure/scheduler"
)

var safePortPattern = regexp.MustCompile(`^[a-zA-Z0-9_./:-]+$`)

func (s *jobService) SubmitEmbeddedJob(req EmbeddedJobRequest) (*domain.Job, error) {
	pipelineID := "embedded-" + req.Action
	job := &domain.Job{
		ID:         uuid.New().String(),
		ProjectID:  req.ProjectID,
		PipelineID: pipelineID,
		Status:     domain.StatusQueued,
		Progress:   0,
	}
	if err := s.jobRepo.Save(job); err != nil {
		return nil, err
	}

	returnedJob := *job

	ctx, cancel := context.WithCancel(context.Background())
	jobForScheduler := *job
	var jobMu sync.Mutex

	task := &scheduler.Task{
		Job:    &jobForScheduler,
		Ctx:    ctx,
		Cancel: cancel,
		Run: func(ctx context.Context) error {
			jobMu.Lock()
			job.Status = domain.StatusRunning
			job.Progress = 10
			_ = s.jobRepo.Save(job)
			runningCopy := *job
			jobMu.Unlock()
			s.broadcaster.Broadcast("job.running", &runningCopy)
			s.appendJobLog(&jobMu, job, fmt.Sprintf("[EMBEDDED] Started %s job for device %q.", req.Action, req.DeviceID), "info")

			result, err := s.runEmbeddedJob(ctx, &jobMu, job, req)
			if err != nil {
				if ctx.Err() != nil {
					jobMu.Lock()
					job.Status = domain.StatusCancelled
					_ = s.jobRepo.Save(job)
					cancelledCopy := *job
					jobMu.Unlock()
					s.appendJobLog(&jobMu, job, "[EMBEDDED] Job cancelled.", "warning")
					s.broadcaster.Broadcast("job.cancelled", &cancelledCopy)
				} else {
					jobMu.Lock()
					job.Status = domain.StatusFailed
					job.Error = err.Error()
					_ = s.jobRepo.Save(job)
					jobMu.Unlock()
					s.appendJobLog(&jobMu, job, fmt.Sprintf("[ERROR] %s", err.Error()), "error")
					s.broadcaster.Broadcast("job.failed", map[string]interface{}{
						"jobId":     job.ID,
						"projectId": job.ProjectID,
						"error":     err.Error(),
					})
				}
				return err
			}

			jobMu.Lock()
			job.Status = domain.StatusCompleted
			job.Progress = 100
			job.Result = result
			_ = s.jobRepo.Save(job)
			completedCopy := *job
			jobMu.Unlock()
			s.appendJobLog(&jobMu, job, fmt.Sprintf("[EMBEDDED] %s completed.", req.Action), "success")
			s.broadcaster.Broadcast("job.completed", &completedCopy)
			return nil
		},
	}

	if err := s.scheduler.TrySubmit(task); err != nil {
		cancel()
		jobMu.Lock()
		job.Status = domain.StatusFailed
		job.Error = err.Error()
		_ = s.jobRepo.Save(job)
		jobMu.Unlock()
		return nil, err
	}
	return &returnedJob, nil
}

func (s *jobService) runEmbeddedJob(ctx context.Context, jobMu *sync.Mutex, job *domain.Job, req EmbeddedJobRequest) (map[string]interface{}, error) {
	workDir, err := s.sandbox.ResolvePath(filepath.Join("projects", req.ProjectID, "embedded"))
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(workDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create embedded workspace: %w", err)
	}

	// Write inline firmware files inside the sandboxed project directory.
	var cSources []string
	var inoSources []string
	for _, f := range req.Files {
		rel := f.Path
		if rel == "" {
			rel = f.Name
		}
		cleaned := filepath.Clean(rel)
		if rel == "" || filepath.IsAbs(cleaned) || strings.HasPrefix(cleaned, "..") {
			continue
		}
		subPath := filepath.Join("projects", req.ProjectID, "embedded", cleaned)
		if err := s.sandbox.WriteFile(subPath, []byte(f.Content)); err != nil {
			return nil, fmt.Errorf("failed to write firmware file %s: %w", cleaned, err)
		}
		lower := strings.ToLower(cleaned)
		if strings.HasSuffix(lower, ".c") || strings.HasSuffix(lower, ".cpp") {
			cSources = append(cSources, filepath.Join(workDir, cleaned))
		} else if strings.HasSuffix(lower, ".ino") {
			inoSources = append(inoSources, filepath.Join(workDir, cleaned))
		}
	}

	s.setJobProgress(jobMu, job, 30)

	toolchain := strings.ToLower(strings.TrimSpace(req.Toolchain))
	device := strings.ToLower(strings.TrimSpace(req.DeviceID))
	programmer := strings.ToLower(strings.TrimSpace(req.Programmer))

	switch req.Action {
	case "compile":
		return s.compileEmbedded(ctx, jobMu, job, workDir, req, toolchain, device, cSources, inoSources)
	case "flash":
		return s.flashEmbedded(ctx, jobMu, job, workDir, req, device, programmer)
	case "erase":
		return s.eraseEmbedded(ctx, jobMu, job, workDir, req, device, programmer)
	case "reset":
		return s.resetEmbedded(ctx, jobMu, job, workDir, req, device, programmer)
	default:
		return nil, fmt.Errorf("unsupported embedded action: %s", req.Action)
	}
}

func (s *jobService) compileEmbedded(
	ctx context.Context,
	jobMu *sync.Mutex,
	job *domain.Job,
	workDir string,
	req EmbeddedJobRequest,
	toolchain, device string,
	cSources, inoSources []string,
) (map[string]interface{}, error) {
	if len(cSources) == 0 && len(inoSources) == 0 {
		return nil, fmt.Errorf("no .c, .cpp, or .ino source files provided")
	}

	// Arduino CLI path for .ino sketches when installed.
	if len(inoSources) > 0 && hasBinary("arduino-cli") {
		fqbn := "arduino:avr:uno"
		if strings.Contains(device, "esp32") {
			fqbn = "esp32:esp32:esp32"
		} else if strings.Contains(device, "stm32") {
			fqbn = "STMicroelectronics:stm32:GenF1"
		}
		buildDir := filepath.Join(workDir, "build")
		_ = os.MkdirAll(buildDir, 0755)
		out, err := runCmd(ctx, workDir, "arduino-cli", "compile", "--fqbn", fqbn, "--output-dir", buildDir, workDir)
		s.logMultiline(jobMu, job, "ARDUINO-CLI", out)
		if err != nil {
			return nil, fmt.Errorf("arduino-cli compile failed: %w", err)
		}
		return buildFirmwareResult(buildDir, req.FlashKB), nil
	}

	// ARM Cortex-M (STM32 / RP2040) via arm-none-eabi-gcc.
	if strings.Contains(toolchain, "arm") || strings.Contains(device, "stm32") {
		if !hasBinary("arm-none-eabi-gcc") {
			return nil, fmt.Errorf("arm-none-eabi-gcc is not installed on this server")
		}
		elfPath := filepath.Join(workDir, "firmware.elf")
		binPath := filepath.Join(workDir, "firmware.bin")
		args := []string{"-mcpu=cortex-m3", "-mthumb", "-Os", "-nostdlib", "-o", elfPath}
		args = append(args, cSources...)
		out, err := runCmd(ctx, workDir, "arm-none-eabi-gcc", args...)
		s.logMultiline(jobMu, job, "ARM-GCC", out)
		if err != nil {
			return nil, fmt.Errorf("arm-none-eabi-gcc compile failed: %w", err)
		}
		s.setJobProgress(jobMu, job, 75)
		if hasBinary("arm-none-eabi-objcopy") {
			_, _ = runCmd(ctx, workDir, "arm-none-eabi-objcopy", "-O", "binary", elfPath, binPath)
		}
		return buildFirmwareResult(workDir, req.FlashKB), nil
	}

	// Default AVR path (Arduino Uno / ATmega328P) via avr-gcc + avr-objcopy.
	if !hasBinary("avr-gcc") {
		return nil, fmt.Errorf("avr-gcc is not installed on this server (install gcc-avr, avr-libc, binutils-avr)")
	}
	elfPath := filepath.Join(workDir, "firmware.elf")
	hexPath := filepath.Join(workDir, "firmware.hex")
	args := []string{"-mmcu=atmega328p", "-DF_CPU=16000000UL", "-Os", "-o", elfPath}
	args = append(args, cSources...)
	out, err := runCmd(ctx, workDir, "avr-gcc", args...)
	s.logMultiline(jobMu, job, "AVR-GCC", out)
	if err != nil {
		return nil, fmt.Errorf("avr-gcc compile failed: %w", err)
	}
	s.setJobProgress(jobMu, job, 75)

	if hasBinary("avr-objcopy") {
		objOut, objErr := runCmd(ctx, workDir, "avr-objcopy", "-O", "ihex", "-R", ".eeprom", elfPath, hexPath)
		s.logMultiline(jobMu, job, "AVR-OBJCOPY", objOut)
		if objErr != nil {
			return nil, fmt.Errorf("avr-objcopy failed: %w", objErr)
		}
	}
	return buildFirmwareResult(workDir, req.FlashKB), nil
}

func (s *jobService) flashEmbedded(
	ctx context.Context,
	jobMu *sync.Mutex,
	job *domain.Job,
	workDir string,
	req EmbeddedJobRequest,
	device, programmer string,
) (map[string]interface{}, error) {
	if req.Port != "" && !safePortPattern.MatchString(req.Port) {
		return nil, fmt.Errorf("invalid serial port format: %q", req.Port)
	}
	hexPath := filepath.Join(workDir, "firmware.hex")
	binPath := filepath.Join(workDir, "firmware.bin")

	if strings.Contains(programmer, "esptool") || strings.Contains(device, "esp32") {
		tool := findFirstBinary("esptool", "esptool.py")
		if tool == "" {
			return nil, fmt.Errorf("esptool is not installed on this server")
		}
		if _, err := os.Stat(binPath); err != nil {
			return nil, fmt.Errorf("compiled firmware binary firmware.bin not found; compile first")
		}
		args := []string{}
		if req.Port != "" {
			args = append(args, "--port", req.Port)
		}
		args = append(args, "write_flash", "0x1000", binPath)
		out, err := runCmd(ctx, workDir, tool, args...)
		s.logMultiline(jobMu, job, "ESPTOOL", out)
		if err != nil {
			return nil, fmt.Errorf("esptool flash failed: %w", err)
		}
		return map[string]interface{}{"success": true}, nil
	}

	if !hasBinary("avrdude") {
		return nil, fmt.Errorf("avrdude is not installed on this server")
	}
	if _, err := os.Stat(hexPath); err != nil {
		return nil, fmt.Errorf("compiled firmware firmware.hex not found; compile first")
	}
	args := []string{"-v", "-patmega328p", "-carduino"}
	if req.Port != "" {
		args = append(args, "-P", req.Port)
	}
	args = append(args, "-Uflash:w:"+hexPath+":i")
	out, err := runCmd(ctx, workDir, "avrdude", args...)
	s.logMultiline(jobMu, job, "AVRDUDE", out)
	if err != nil {
		return nil, fmt.Errorf("avrdude flash failed: %w", err)
	}
	return map[string]interface{}{"success": true}, nil
}

func (s *jobService) eraseEmbedded(
	ctx context.Context,
	jobMu *sync.Mutex,
	job *domain.Job,
	workDir string,
	req EmbeddedJobRequest,
	device, programmer string,
) (map[string]interface{}, error) {
	if req.Port != "" && !safePortPattern.MatchString(req.Port) {
		return nil, fmt.Errorf("invalid serial port format: %q", req.Port)
	}
	if strings.Contains(programmer, "esptool") || strings.Contains(device, "esp32") {
		tool := findFirstBinary("esptool", "esptool.py")
		if tool == "" {
			return nil, fmt.Errorf("esptool is not installed on this server")
		}
		args := []string{}
		if req.Port != "" {
			args = append(args, "--port", req.Port)
		}
		args = append(args, "erase_flash")
		out, err := runCmd(ctx, workDir, tool, args...)
		s.logMultiline(jobMu, job, "ESPTOOL", out)
		if err != nil {
			return nil, fmt.Errorf("esptool erase failed: %w", err)
		}
		return map[string]interface{}{"success": true}, nil
	}

	if !hasBinary("avrdude") {
		return nil, fmt.Errorf("avrdude is not installed on this server")
	}
	args := []string{"-patmega328p", "-carduino"}
	if req.Port != "" {
		args = append(args, "-P", req.Port)
	}
	args = append(args, "-e")
	out, err := runCmd(ctx, workDir, "avrdude", args...)
	s.logMultiline(jobMu, job, "AVRDUDE", out)
	if err != nil {
		return nil, fmt.Errorf("avrdude erase failed: %w", err)
	}
	return map[string]interface{}{"success": true}, nil
}

func (s *jobService) resetEmbedded(
	ctx context.Context,
	jobMu *sync.Mutex,
	job *domain.Job,
	workDir string,
	req EmbeddedJobRequest,
	device, programmer string,
) (map[string]interface{}, error) {
	if req.Port != "" && !safePortPattern.MatchString(req.Port) {
		return nil, fmt.Errorf("invalid serial port format: %q", req.Port)
	}
	if strings.Contains(programmer, "esptool") || strings.Contains(device, "esp32") {
		tool := findFirstBinary("esptool", "esptool.py")
		if tool == "" {
			return nil, fmt.Errorf("esptool is not installed on this server")
		}
		args := []string{}
		if req.Port != "" {
			args = append(args, "--port", req.Port)
		}
		args = append(args, "chip_id")
		out, err := runCmd(ctx, workDir, tool, args...)
		s.logMultiline(jobMu, job, "ESPTOOL", out)
		if err != nil {
			return nil, fmt.Errorf("esptool reset failed: %w", err)
		}
		return map[string]interface{}{"success": true}, nil
	}

	if !hasBinary("avrdude") {
		return nil, fmt.Errorf("avrdude is not installed on this server")
	}
	args := []string{"-patmega328p", "-carduino"}
	if req.Port != "" {
		args = append(args, "-P", req.Port)
	}
	out, err := runCmd(ctx, workDir, "avrdude", args...)
	s.logMultiline(jobMu, job, "AVRDUDE", out)
	if err != nil {
		return nil, fmt.Errorf("avrdude reset failed: %w", err)
	}
	return map[string]interface{}{"success": true}, nil
}

func (s *jobService) logMultiline(jobMu *sync.Mutex, job *domain.Job, tool, output string) {
	for _, line := range strings.Split(output, "\n") {
		if trimmed := strings.TrimSpace(line); trimmed != "" {
			s.appendJobLog(jobMu, job, fmt.Sprintf("[%s] %s", tool, trimmed), logTypeForLine(trimmed))
		}
	}
}

func buildFirmwareResult(dir string, flashKB int) map[string]interface{} {
	res := map[string]interface{}{
		"success":         true,
		"binarySize":      0,
		"flashPercentage": 0.0,
	}
	hexPath := filepath.Join(dir, "firmware.hex")
	binPath := filepath.Join(dir, "firmware.bin")
	elfPath := filepath.Join(dir, "firmware.elf")

	if data, err := os.ReadFile(hexPath); err == nil {
		res["hexContent"] = string(data)
		res["binarySize"] = len(data)
	} else if info, err := os.Stat(binPath); err == nil {
		res["binarySize"] = info.Size()
	} else if info, err := os.Stat(elfPath); err == nil {
		res["binarySize"] = info.Size()
	}

	if flashKB > 0 {
		if sz, ok := res["binarySize"].(int); ok {
			res["flashPercentage"] = float64(sz) / float64(flashKB*1024) * 100.0
		} else if sz64, ok := res["binarySize"].(int64); ok {
			res["flashPercentage"] = float64(sz64) / float64(flashKB*1024) * 100.0
		}
	}
	return res
}

func hasBinary(name string) bool {
	_, err := exec.LookPath(name)
	return err == nil
}

func findFirstBinary(names ...string) string {
	for _, name := range names {
		if _, err := exec.LookPath(name); err == nil {
			return name
		}
	}
	return ""
}

func runCmd(ctx context.Context, dir, bin string, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Dir = dir
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	out := stdout.String()
	if stderr.Len() > 0 {
		if out != "" {
			out += "\n"
		}
		out += stderr.String()
	}
	return out, err
}
