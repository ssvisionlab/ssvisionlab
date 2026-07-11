package domain

// Stage defines a single step in a pipeline.
type Stage struct {
	Name string
	Tool string
}

// Pipeline defines a sequence of stages.
type Pipeline struct {
	ID     string
	Stages []Stage
}
