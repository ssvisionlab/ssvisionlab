package services

import (
	"regexp"
	"strings"

	"ssvisionlab/engineering-kernel/internal/domain"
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
				Name:       moduleName,
				Path:       file.Path,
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
