package services

import (
	"context"
	"fmt"
	"path/filepath"
	"regexp"
	"strings"

	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/engineering/parser"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

type hdlParserService struct{}

func NewHDLParserService() HDLParserService {
	return &hdlParserService{}
}

func (s *hdlParserService) AnalyzeProject(workspace *domain.Workspace) (*AnalysisResult, error) {
	moduleRegex := regexp.MustCompile(`(?m)^\s*module\s+(\w+)`)
	instanceRegex := regexp.MustCompile(`(?m)^\s*(\w+)\s+\w+\s*\(`)

	modules := make(map[string]ModuleInfo)
	instances := make(map[string]bool)

	for _, file := range workspace.Files {
		content := string(file.Content)
		moduleMatches := moduleRegex.FindAllStringSubmatch(content, -1)
		for _, match := range moduleMatches {
			moduleName := match[1]
			modules[moduleName] = ModuleInfo{
				Name:        moduleName,
				Path:        file.Path,
				IsTestbench: strings.Contains(file.Path, "tb"),
			}
		}

		instanceMatches := instanceRegex.FindAllStringSubmatch(content, -1)
		for _, match := range instanceMatches {
			instanceName := match[1]
			instances[instanceName] = true
		}
	}

	var topModules []ModuleInfo
	var testbenches []ModuleInfo

	for name, module := range modules {
		if _, ok := instances[name]; !ok {
			if module.IsTestbench {
				testbenches = append(testbenches, module)
			} else {
				topModules = append(topModules, module)
			}
		}
	}

	return &AnalysisResult{
		TopModules:  topModules,
		Testbenches: testbenches,
	}, nil
}

func (s *hdlParserService) GetDiagnostics(projectID, filePath, content string, sb *filesystem.Sandbox, ts ToolchainService) (*DiagnosticsResult, error) {
	subPath := filepath.Join("projects", projectID, "workspace", filePath)

	origContent, origErr := sb.ReadFile(subPath)

	if err := sb.WriteFile(subPath, []byte(content)); err != nil {
		return nil, err
	}

	defer func() {
		if origErr == nil {
			_ = sb.WriteFile(subPath, origContent)
		} else {
			_ = sb.Remove(subPath)
		}
	}()

	projectPath := filepath.Join("projects", projectID, "workspace")
	absWorkDir, err := sb.ResolvePath(projectPath)
	if err != nil {
		return nil, err
	}

	_, stderr, _ := ts.Execute(context.Background(), absWorkDir, "iverilog", "-t", "null", "-g2012", filePath)

	diagnostics := parser.ParseCompilerDiagnostics(string(stderr))

	modules, ports, definitions := extractVerilogSymbols(content)

	return &DiagnosticsResult{
		Diagnostics: diagnostics,
		Modules:     modules,
		Ports:       ports,
		Definitions: definitions,
	}, nil
}

func (s *hdlParserService) GetSymbols(workspace *domain.Workspace, filePath string, line, column int, name string) ([]SymbolInfo, error) {
	var symbols []SymbolInfo

	for _, file := range workspace.Files {
		if filePath != "" && file.Path != filePath {
			continue
		}
		if !strings.HasSuffix(strings.ToLower(file.Path), ".v") && !strings.HasSuffix(strings.ToLower(file.Path), ".sv") {
			continue
		}

		fileModel, err := parser.ElaborateSource(string(file.Content), file.Path)
		if err != nil {
			continue
		}

		for _, mod := range fileModel.Modules {
			symbols = append(symbols, SymbolInfo{
				Name:       mod.Name,
				Type:       "module",
				FilePath:   file.Path,
				Line:       mod.SourceLocation.Start.Line,
				Column:     mod.SourceLocation.Start.Column,
				Definition: fmt.Sprintf("module %s", mod.Name),
			})

			for _, port := range mod.Ports {
				symbols = append(symbols, SymbolInfo{
					Name:       port.Name,
					Type:       "port",
					FilePath:   file.Path,
					Line:       port.SourceLocation.Start.Line,
					Column:     port.SourceLocation.Start.Column,
					Definition: fmt.Sprintf("%s port %s", port.Direction, port.Name),
				})
			}

			for _, sig := range mod.Signals {
				def := fmt.Sprintf("%s %s", sig.Type, sig.Name)
				if sig.Width > 1 {
					def = fmt.Sprintf("%s [%s:%s] %s", sig.Type, sig.MSB, sig.LSB, sig.Name)
				}
				symbols = append(symbols, SymbolInfo{
					Name:       sig.Name,
					Type:       sig.Type,
					FilePath:   file.Path,
					Line:       sig.SourceLocation.Start.Line,
					Column:     sig.SourceLocation.Start.Column,
					Definition: def,
				})
			}

			for _, param := range mod.Parameters {
				symbols = append(symbols, SymbolInfo{
					Name:       param.Name,
					Type:       "parameter",
					FilePath:   file.Path,
					Line:       param.SourceLocation.Start.Line,
					Column:     param.SourceLocation.Start.Column,
					Definition: fmt.Sprintf("parameter %s = %s", param.Name, param.Value),
				})
			}

			for _, lp := range mod.LocalParams {
				symbols = append(symbols, SymbolInfo{
					Name:       lp.Name,
					Type:       "localparam",
					FilePath:   file.Path,
					Line:       lp.SourceLocation.Start.Line,
					Column:     lp.SourceLocation.Start.Column,
					Definition: fmt.Sprintf("localparam %s = %s", lp.Name, lp.Value),
				})
			}

			for _, inst := range mod.Instances {
				symbols = append(symbols, SymbolInfo{
					Name:       inst.InstanceName,
					Type:       "instance",
					FilePath:   file.Path,
					Line:       inst.SourceLocation.Start.Line,
					Column:     inst.SourceLocation.Start.Column,
					Definition: fmt.Sprintf("instance %s of %s", inst.InstanceName, inst.ModuleName),
				})
			}
		}
	}

	if name != "" {
		var filtered []SymbolInfo
		for _, sym := range symbols {
			if strings.EqualFold(sym.Name, name) {
				filtered = append(filtered, sym)
			}
		}
		return filtered, nil
	}

	return symbols, nil
}

func (s *hdlParserService) ParseProject(workspace *domain.Workspace) (*parser.AST, error) {
	var ast parser.AST
	ast.Modules = []parser.ElaboratedModule{}

	for _, file := range workspace.Files {
		if strings.HasSuffix(strings.ToLower(file.Path), ".v") || strings.HasSuffix(strings.ToLower(file.Path), ".sv") {
			lexer := parser.NewLexer(string(file.Content), file.Path)
			p := parser.NewParser(lexer)
			fileAst, err := p.ParseDesign()
			if err != nil {
				continue
			}
			if fileAst != nil {
				ast.Modules = append(ast.Modules, fileAst.Modules...)
			}
		}
	}
	return &ast, nil
}

func (s *hdlParserService) Elaborate(ast *parser.AST) (*parser.ElaboratedDesignModel, string, error) {
	elabModel, err := parser.Elaborate(ast)
	if err != nil {
		return nil, "", err
	}
	report := parser.GenerateVerificationReport(elabModel)
	return elabModel, report, nil
}

func (s *hdlParserService) GenerateBehavioralRTL(elabModel *parser.ElaboratedDesignModel) (*parser.BehavioralRTLModel, error) {
	model := parser.GenerateBehavioralRTL(elabModel)
	return model, nil
}

func extractVerilogSymbols(content string) (modules []string, ports []string, definitions []string) {
	fileModel, err := parser.ElaborateSource(content, "temp.v")
	if err != nil || fileModel == nil {
		return
	}
	seenModules := make(map[string]bool)
	seenPorts := make(map[string]bool)
	seenDefs := make(map[string]bool)

	for _, mod := range fileModel.Modules {
		if !seenModules[mod.Name] {
			seenModules[mod.Name] = true
			modules = append(modules, mod.Name)
		}
		for _, port := range mod.Ports {
			if !seenPorts[port.Name] {
				seenPorts[port.Name] = true
				ports = append(ports, port.Name)
			}
		}
		for _, sig := range mod.Signals {
			if !seenDefs[sig.Name] {
				seenDefs[sig.Name] = true
				definitions = append(definitions, sig.Name)
			}
		}
	}
	return
}
