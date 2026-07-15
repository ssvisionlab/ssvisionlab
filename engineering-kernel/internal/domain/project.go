package domain

import "time"

// Project represents the core entity for a user's workspace.
type Project struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	TopModule string    `json:"topModule,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}
