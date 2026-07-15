package parser

// RTLConnection represents a port connection to a signal, preserving bus metadata.
type RTLConnection struct {
	Signal string      `json:"signal"`
	Width  int         `json:"width"`
	Index  *string     `json:"index,omitempty"`
	Slice  *SliceRange `json:"slice,omitempty"`
}

// RTLBlock represents an engineering block (e.g. Decoder, Multiplexer, Register).
type RTLBlock struct {
	ID             string                   `json:"id"`
	Type           string                   `json:"type"` // "Register" | "Counter" | "Decoder" | "Multiplexer" | "FSM" | "ArithmeticUnit" | "LogicUnit" | "Buffer" | "Inverter" | "Instance" | "Constant"
	Inputs         map[string]RTLConnection `json:"inputs"`
	Outputs        map[string]RTLConnection `json:"outputs"`
	Parameters     map[string]string        `json:"parameters,omitempty"`
	SourceFile     string                   `json:"sourceFile"`
	SourceLine     int                      `json:"sourceLine"`
	SourceColumn   int                      `json:"sourceColumn"`
	HierarchyPath  string                   `json:"hierarchyPath"`
}

// RTLModule represents a module at the Behavioral RTL level.
type RTLModule struct {
	Name           string     `json:"name"`
	Blocks         []RTLBlock `json:"blocks"`
	SourceLocation SourceLocation `json:"sourceLocation"`
}

// BehavioralRTLModel holds the entire Behavioral RTL design representation.
type BehavioralRTLModel struct {
	Modules []RTLModule `json:"modules"`
}
