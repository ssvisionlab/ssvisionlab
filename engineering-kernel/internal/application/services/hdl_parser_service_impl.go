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

	moduleRegex := regexp.MustCompile(`\bmodule\s+(\w+)`)
	instanceRegex := regexp.MustCompile(`\b(\w+)\s+(\w+)\s*\(`)
	portRegex := regexp.MustCompile(`\b(input|output|inout)\s+(?:wire|reg\s+)?(?:\[[^\]]+\]\s+)?(\w+)`)
	defRegex := regexp.MustCompile(`\b(wire|reg|parameter|localparam)\s+(?:\[[^\]]+\]\s+)?(\w+)`)

	for _, file := range workspace.Files {
		if filePath != "" && file.Path != filePath {
			continue
		}

		lines := strings.Split(string(file.Content), "\n")
		for idx, l := range lines {
			lineNum := idx + 1

			for _, m := range moduleRegex.FindAllStringSubmatchIndex(l, -1) {
				if len(m) >= 4 {
					start, end := m[2], m[3]
					symName := l[start:end]
					symbols = append(symbols, SymbolInfo{
						Name:       symName,
						Type:       "module",
						FilePath:   file.Path,
						Line:       lineNum,
						Column:     start + 1,
						Definition: strings.TrimSpace(l),
					})
				}
			}

			for _, inst := range instanceRegex.FindAllStringSubmatchIndex(l, -1) {
				if len(inst) >= 6 {
					modStart, modEnd := inst[2], inst[3]
					instStart, instEnd := inst[4], inst[5]
					modName := l[modStart:modEnd]
					instName := l[instStart:instEnd]
					if modName != "begin" && modName != "initial" && modName != "always" && modName != "end" && modName != "or" && modName != "and" {
						symbols = append(symbols, SymbolInfo{
							Name:       instName,
							Type:       "instance",
							FilePath:   file.Path,
							Line:       lineNum,
							Column:     instStart + 1,
							Definition: fmt.Sprintf("instance %s of %s", instName, modName),
						})
					}
				}
			}

			for _, p := range portRegex.FindAllStringSubmatchIndex(l, -1) {
				if len(p) >= 6 {
					pTypeStart, pTypeEnd := p[2], p[3]
					pNameStart, pNameEnd := p[4], p[5]
					pType := l[pTypeStart:pTypeEnd]
					pName := l[pNameStart:pNameEnd]
					symbols = append(symbols, SymbolInfo{
						Name:       pName,
						Type:       "port",
						FilePath:   file.Path,
						Line:       lineNum,
						Column:     pNameStart + 1,
						Definition: fmt.Sprintf("%s port %s", pType, pName),
					})
				}
			}

			for _, d := range defRegex.FindAllStringSubmatchIndex(l, -1) {
				if len(d) >= 6 {
					dTypeStart, dTypeEnd := d[2], d[3]
					dNameStart, dNameEnd := d[4], d[5]
					dType := l[dTypeStart:dTypeEnd]
					dName := l[dNameStart:dNameEnd]
					symbols = append(symbols, SymbolInfo{
						Name:       dName,
						Type:       dType,
						FilePath:   file.Path,
						Line:       lineNum,
						Column:     dNameStart + 1,
						Definition: strings.TrimSpace(l),
					})
				}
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

func extractVerilogSymbols(content string) (modules []string, ports []string, definitions []string) {
	moduleRegex := regexp.MustCompile(`\bmodule\s+(\w+)`)
	portRegex := regexp.MustCompile(`\b(input|output|inout)\s+(?:wire|reg\s+)?(?:\[[^\]]+\]\s+)?(\w+)`)
	defRegex := regexp.MustCompile(`\b(wire|reg|parameter|localparam)\s+(?:\[[^\]]+\]\s+)?(\w+)`)

	seenModules := make(map[string]bool)
	for _, m := range moduleRegex.FindAllStringSubmatch(content, -1) {
		if !seenModules[m[1]] {
			seenModules[m[1]] = true
			modules = append(modules, m[1])
		}
	}

	seenPorts := make(map[string]bool)
	for _, p := range portRegex.FindAllStringSubmatch(content, -1) {
		if !seenPorts[p[2]] {
			seenPorts[p[2]] = true
			ports = append(ports, p[2])
		}
	}

	seenDefs := make(map[string]bool)
	for _, d := range defRegex.FindAllStringSubmatch(content, -1) {
		if !seenDefs[d[2]] {
			seenDefs[d[2]] = true
			definitions = append(definitions, d[2])
		}
	}

	return
}
