package services

import (
	"fmt"
	"ssvisionlab/engineering-kernel/internal/domain"
)

// PipelineService defines the interface for pipeline management.
type PipelineService interface {
	GetPipeline(id string) (*domain.Pipeline, error)
}

type pipelineService struct {
	pipelines map[string]*domain.Pipeline
}

func NewPipelineService() PipelineService {
	return &pipelineService{
		pipelines: map[string]*domain.Pipeline{
			"compile": {
				ID:     "compile",
				Stages: []domain.Stage{{Name: "compile", Tool: "iverilog"}},
			},
			"simulate": {
				ID: "simulate",
				Stages: []domain.Stage{
					{Name: "compile", Tool: "iverilog"},
					{Name: "simulate", Tool: "vvp"},
				},
			},
			"synthesize": {
				ID:     "synthesize",
				Stages: []domain.Stage{{Name: "synthesize", Tool: "yosys"}},
			},
			"place-route": {
				ID:     "place-route",
				Stages: []domain.Stage{{Name: "place-route", Tool: "nextpnr"}},
			},
			"program": {
				ID:     "program",
				Stages: []domain.Stage{{Name: "program", Tool: "openFPGALoader"}},
			},
		},
	}
}

func (s *pipelineService) GetPipeline(id string) (*domain.Pipeline, error) {
	p, ok := s.pipelines[id]
	if !ok {
		return nil, fmt.Errorf("pipeline with ID %s not found", id)
	}
	return p, nil
}
