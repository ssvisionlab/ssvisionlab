package services

import (
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/engineering/parser"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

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

type DiagnosticsResult struct {
	Diagnostics []parser.MonacoDiagnostic `json:"diagnostics"`
	Modules     []string                  `json:"moduleList"`
	Ports       []string                  `json:"ports"`
	Definitions []string                  `json:"definitions"`
}

type SymbolInfo struct {
	Name       string `json:"name"`
	Type       string `json:"type"` // "module" | "instance" | "signal" | "parameter" | "port"
	FilePath   string `json:"filePath"`
	Line       int    `json:"line"`
	Column     int    `json:"column"`
	Definition string `json:"definition"`
}

// HDLParserService defines the interface for HDL code analysis.
type HDLParserService interface {
	AnalyzeProject(workspace *domain.Workspace) (*AnalysisResult, error)
	GetDiagnostics(projectID, filePath, content string, sb *filesystem.Sandbox, ts ToolchainService) (*DiagnosticsResult, error)
	GetSymbols(workspace *domain.Workspace, filePath string, line, column int, name string) ([]SymbolInfo, error)
	ParseProject(workspace *domain.Workspace) (*parser.AST, error)
	Elaborate(ast *parser.AST) (*parser.ElaboratedDesignModel, string, error)
	GenerateBehavioralRTL(elabModel *parser.ElaboratedDesignModel) (*parser.BehavioralRTLModel, error)
}
