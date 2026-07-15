package parser

// Position represents a specific point in a source file.
type Position struct {
	Line   int `json:"line"`
	Column int `json:"column"`
}

// SourceLocation represents the span of a construct in source code.
type SourceLocation struct {
	FilePath string   `json:"filePath"`
	Start    Position `json:"start"`
	End      Position `json:"end"`
}

// SliceRange represents a part-select range, e.g., [msb:lsb]
type SliceRange struct {
	MSB string `json:"msb"`
	LSB string `json:"lsb"`
}

// SignalRef represents a reference to a signal, which can be a full signal,
// a bit select (e.g., sig[index]), or a part select (e.g., sig[msb:lsb]).
type SignalRef struct {
	Name  string      `json:"name"`
	Index *string     `json:"index,omitempty"`
	Slice *SliceRange `json:"slice,omitempty"`
}

// Port represents a module port.
type Port struct {
	Name           string         `json:"name"`
	Direction      string         `json:"direction"` // "input" | "output" | "inout"
	Type           string         `json:"type"`      // "wire" | "reg" | "logic"
	Width          int            `json:"width"`
	MSB            string         `json:"msb"`
	LSB            string         `json:"lsb"`
	SourceLocation SourceLocation `json:"sourceLocation"`
}

// Signal represents a wire, reg, or logic signal.
type Signal struct {
	Name           string         `json:"name"`
	Type           string         `json:"type"` // "wire" | "reg" | "logic"
	Width          int            `json:"width"`
	MSB            string         `json:"msb"`
	LSB            string         `json:"lsb"`
	BitMetadata    []string       `json:"bitMetadata"` // E.g., ["[3]", "[2]", "[1]", "[0]"]
	SourceLocation SourceLocation `json:"sourceLocation"`
}

// Parameter represents a module parameter.
type Parameter struct {
	Name           string         `json:"name"`
	Value          string         `json:"value"`
	SourceLocation SourceLocation `json:"sourceLocation"`
}

// LocalParam represents a module localparam.
type LocalParam struct {
	Name           string         `json:"name"`
	Value          string         `json:"value"`
	SourceLocation SourceLocation `json:"sourceLocation"`
}

// Assignment represents a continuous assign statement.
type Assignment struct {
	LHS            SignalRef      `json:"lhs"`
	RHS            string         `json:"rhs"`
	SourceLocation SourceLocation `json:"sourceLocation"`
}

// AlwaysBlock represents an always block.
type AlwaysBlock struct {
	Type              string         `json:"type"` // "always" | "always_comb" | "always_ff" | "always_latch"
	Sensitivity       string         `json:"sensitivity"`
	ParsedSensitivity string         `json:"-"`
	Body              Statement      `json:"body"`
	SourceLocation    SourceLocation `json:"sourceLocation"`
}

// StatementType specifies the kind of procedural statement.
type StatementType string

const (
	StmtBlock      StatementType = "block"
	StmtAssign     StatementType = "assign"
	StmtIf         StatementType = "if"
	StmtCase       StatementType = "case"
	StmtFor        StatementType = "for"
	StmtWhile      StatementType = "while"
	StmtRepeat     StatementType = "repeat"
	StmtProcedural StatementType = "procedural"
)

// Statement represents a statement inside an always block or procedural context.
type Statement struct {
	Type           StatementType  `json:"type"`
	BlockType      string         `json:"blockType,omitempty"` // "begin" | "fork"
	Statements     []Statement    `json:"statements,omitempty"`
	LHS            *SignalRef     `json:"lhs,omitempty"`
	RHS            string         `json:"rhs,omitempty"`
	IsNonBlocking  bool           `json:"isNonBlocking,omitempty"`
	Condition      string         `json:"condition,omitempty"`
	TrueBranch     *Statement     `json:"trueBranch,omitempty"`
	FalseBranch    *Statement     `json:"falseBranch,omitempty"`
	Selector       string         `json:"selector,omitempty"`
	CaseItems      []CaseItem     `json:"caseItems,omitempty"`
	DefaultBranch  *Statement     `json:"defaultBranch,omitempty"`
	Initializer    string         `json:"initializer,omitempty"`
	Increment      string         `json:"increment,omitempty"`
	SourceLocation SourceLocation `json:"sourceLocation"`
}

// CaseItem represents a case item inside a case statement.
type CaseItem struct {
	Values         []string       `json:"values"` // Multiple values allowed, e.g. val1, val2: stmt;
	Body           Statement      `json:"body"`
	SourceLocation SourceLocation `json:"sourceLocation"`
}

// ModuleInstance represents a submodule instantiation.
type ModuleInstance struct {
	ModuleName     string            `json:"moduleName"`
	InstanceName   string            `json:"instanceName"`
	Parameters     map[string]string `json:"parameters"`  // Parameter overrides
	PortConnections map[string]string `json:"connections"` // Port connection mapping
	SourceLocation SourceLocation    `json:"sourceLocation"`
}

// GenerateBlock represents a generate block.
type GenerateBlock struct {
	Type           string         `json:"type"` // "if" | "for" | "named"
	Name           string         `json:"name,omitempty"`
	Condition      string         `json:"condition,omitempty"`
	Body           []Statement    `json:"body,omitempty"`
	SourceLocation SourceLocation `json:"sourceLocation"`
}

// ElaboratedModule represents the elaborated AST of a single module.
type ElaboratedModule struct {
	Name           string           `json:"name"`
	Ports          []Port           `json:"ports"`
	Signals        []Signal         `json:"signals"`
	Parameters     []Parameter      `json:"parameters"`
	LocalParams    []LocalParam     `json:"localParams"`
	Assignments    []Assignment     `json:"assignments"`
	AlwaysBlocks   []AlwaysBlock    `json:"alwaysBlocks"`
	Instances      []ModuleInstance `json:"instances"`
	GenerateBlocks []GenerateBlock  `json:"generateBlocks"`
	SourceLocation SourceLocation   `json:"sourceLocation"`
}

// ElaboratedDesignModel represents the complete elaborated design containing multiple modules.
type ElaboratedDesignModel struct {
	Modules []ElaboratedModule `json:"modules"`
}

// AST represents the raw Abstract Syntax Tree of the design files.
type AST struct {
	Modules []ElaboratedModule `json:"modules"`
}
