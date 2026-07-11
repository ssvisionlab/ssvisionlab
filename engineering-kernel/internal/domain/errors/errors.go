// Package errors defines custom domain errors to map logic failures to HTTP status codes cleanly.
package errors

import "fmt"

// ErrorCode is a string representation of the error category.
type ErrorCode string

const (
	CodeNotFound           ErrorCode = "NOT_FOUND"
	CodeConflict           ErrorCode = "CONFLICT"
	CodeValidation         ErrorCode = "VALIDATION"
	CodePermission         ErrorCode = "PERMISSION"
	CodeTimeout            ErrorCode = "TIMEOUT"
	CodeInternal           ErrorCode = "INTERNAL"
	CodeServiceUnavailable ErrorCode = "SERVICE_UNAVAILABLE"
)

// DomainError represents a custom error that holds a category code, human-readable message, and underlying cause.
type DomainError struct {
	Code    ErrorCode
	Message string
	Err     error
}

// Error implements the standard error interface.
func (e *DomainError) Error() string {
	if e.Err != nil {
		return fmt.Sprintf("[%s] %s: %v", e.Code, e.Message, e.Err)
	}
	return fmt.Sprintf("[%s] %s", e.Code, e.Message)
}

// Unwrap returns the underlying cause of the error.
func (e *DomainError) Unwrap() error {
	return e.Err
}

// NewNotFound creates a CodeNotFound error.
func NewNotFound(msg string, err error) error {
	return &DomainError{Code: CodeNotFound, Message: msg, Err: err}
}

// NewConflict creates a CodeConflict error.
func NewConflict(msg string, err error) error {
	return &DomainError{Code: CodeConflict, Message: msg, Err: err}
}

// NewValidation creates a CodeValidation error.
func NewValidation(msg string, err error) error {
	return &DomainError{Code: CodeValidation, Message: msg, Err: err}
}

// NewPermission creates a CodePermission error.
func NewPermission(msg string, err error) error {
	return &DomainError{Code: CodePermission, Message: msg, Err: err}
}

// NewTimeout creates a CodeTimeout error.
func NewTimeout(msg string, err error) error {
	return &DomainError{Code: CodeTimeout, Message: msg, Err: err}
}

// NewInternal creates a CodeInternal error.
func NewInternal(msg string, err error) error {
	return &DomainError{Code: CodeInternal, Message: msg, Err: err}
}

// NewServiceUnavailable creates a CodeServiceUnavailable error.
func NewServiceUnavailable(msg string, err error) error {
	return &DomainError{Code: CodeServiceUnavailable, Message: msg, Err: err}
}
