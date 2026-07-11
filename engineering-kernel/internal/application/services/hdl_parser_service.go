package services

import "ssvisionlab/engineering-kernel/internal/domain"

// ModuleInfo contains information about a single Verilog module.
type ModuleInfo struct {
	Name       string
	Path       string
	IsTestbench bool
}

// AnalysisResult contains the results of a project analysis.
type AnalysisResult struct {
	TopModules  []ModuleInfo
	Testbenches []ModuleInfo
	Diagnostics []error
}

// HDLParserService defines the interface for HDL code analysis.
type HDLParserService interface {
	AnalyzeProject(workspace *domain.Workspace) (*AnalysisResult, error)
}
