package services

import (
	"fmt"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"ssvisionlab/engineering-kernel/internal/domain"
)

type Session struct {
	ID        string         `json:"sessionId"`
	ProjectID string         `json:"projectId"`
	Inputs    map[string]int `json:"inputs"`
	Outputs   map[string]int `json:"outputs"`
	LastSeen  time.Time      `json:"lastSeen"`
}

type SessionService interface {
	CreateSession(projectID string, projectService ProjectService) (*Session, error)
	GetSessionProjectID(id string) (string, error)
	KeepAlive(id string) error
	ToggleInputs(id string, inputs map[string]int, projectService ProjectService) (*Session, error)
	DestroySession(id string) error
	ListSessions() []*Session
	Close()
}

type sessionService struct {
	sessions map[string]*Session
	mutex    sync.RWMutex
	stopChan chan struct{}
}

func NewSessionService() SessionService {
	s := &sessionService{
		sessions: make(map[string]*Session),
		stopChan: make(chan struct{}),
	}
	go s.startCleaner(1*time.Minute, 5*time.Minute)
	return s
}

func (s *sessionService) CreateSession(projectID string, projectService ProjectService) (*Session, error) {
	s.mutex.Lock()
	defer s.mutex.Unlock()

	workspace, err := projectService.GetWorkspace(projectID)
	if err != nil {
		return nil, err
	}

	inputs := make(map[string]int)
	outputs := make(map[string]int)

	portRegex := regexp.MustCompile(`\b(input|output)\s+(?:wire|reg\s+)?(?:\[[^\]]+\]\s+)?(\w+)`)

	for _, file := range workspace.Files {
		if !strings.HasSuffix(file.Path, ".v") {
			continue
		}
		lines := strings.Split(string(file.Content), "\n")
		for _, l := range lines {
			matches := portRegex.FindAllStringSubmatch(l, -1)
			for _, m := range matches {
				direction := m[1]
				name := m[2]
				if direction == "input" {
					inputs[name] = 0
				} else if direction == "output" {
					outputs[name] = 0
				}
			}
		}
	}

	sess := &Session{
		ID:        uuid.New().String(),
		ProjectID: projectID,
		Inputs:    inputs,
		Outputs:   outputs,
		LastSeen:  time.Now(),
	}

	s.evaluate(sess, workspace)

	s.sessions[sess.ID] = sess
	return sess, nil
}

func (s *sessionService) GetSessionProjectID(id string) (string, error) {
	s.mutex.RLock()
	defer s.mutex.RUnlock()

	sess, ok := s.sessions[id]
	if !ok {
		return "", fmt.Errorf("session not found")
	}
	return sess.ProjectID, nil
}

func (s *sessionService) KeepAlive(id string) error {
	s.mutex.Lock()
	defer s.mutex.Unlock()

	sess, ok := s.sessions[id]
	if !ok {
		return fmt.Errorf("session with ID %s not found", id)
	}
	sess.LastSeen = time.Now()
	return nil
}

func (s *sessionService) ToggleInputs(id string, inputChanges map[string]int, projectService ProjectService) (*Session, error) {
	s.mutex.Lock()
	defer s.mutex.Unlock()

	sess, ok := s.sessions[id]
	if !ok {
		return nil, fmt.Errorf("session with ID %s not found", id)
	}
	sess.LastSeen = time.Now()

	for k, v := range inputChanges {
		sess.Inputs[k] = v
	}

	workspace, err := projectService.GetWorkspace(sess.ProjectID)
	if err != nil {
		return nil, err
	}

	s.evaluate(sess, workspace)

	return sess, nil
}

func (s *sessionService) evaluate(sess *Session, workspace *domain.Workspace) {
	assignRegex := regexp.MustCompile(`\bassign\s+(\w+)\s*=\s*([^;]+);`)

	assignments := make(map[string]string)
	for _, file := range workspace.Files {
		if !strings.HasSuffix(file.Path, ".v") {
			continue
		}
		matches := assignRegex.FindAllStringSubmatch(string(file.Content), -1)
		for _, m := range matches {
			assignments[m[1]] = m[2]
		}
	}

	values := make(map[string]int)
	for k, v := range sess.Inputs {
		values[k] = v
	}
	for k, v := range sess.Outputs {
		values[k] = v
	}

	for pass := 0; pass < 10; pass++ {
		changed := false
		for outSignal, expr := range assignments {
			newVal := evaluateExpression(expr, values)
			if values[outSignal] != newVal {
				values[outSignal] = newVal
				changed = true
			}
		}
		if !changed {
			break
		}
	}

	for k := range sess.Outputs {
		if val, ok := values[k]; ok {
			sess.Outputs[k] = val
		}
	}
}

func evaluateExpression(expr string, values map[string]int) int {
	expr = strings.TrimSpace(expr)

	if strings.HasPrefix(expr, "~") {
		operand := strings.TrimSpace(expr[1:])
		val := getSignalValue(operand, values)
		if val == 0 {
			return 1
		}
		return 0
	}

	if strings.Contains(expr, "&") {
		parts := strings.Split(expr, "&")
		res := 1
		for _, p := range parts {
			res = res & getSignalValue(strings.TrimSpace(p), values)
		}
		return res
	}

	if strings.Contains(expr, "|") {
		parts := strings.Split(expr, "|")
		res := 0
		for _, p := range parts {
			res = res | getSignalValue(strings.TrimSpace(p), values)
		}
		return res
	}

	if strings.Contains(expr, "^") {
		parts := strings.Split(expr, "^")
		res := 0
		for i, p := range parts {
			val := getSignalValue(strings.TrimSpace(p), values)
			if i == 0 {
				res = val
			} else {
				res = res ^ val
			}
		}
		return res
	}

	return getSignalValue(expr, values)
}

func getSignalValue(name string, values map[string]int) int {
	if name == "0" || name == "1'b0" {
		return 0
	}
	if name == "1" || name == "1'b1" {
		return 1
	}
	if val, ok := values[name]; ok {
		return val
	}
	return 0
}

func (s *sessionService) DestroySession(id string) error {
	s.mutex.Lock()
	defer s.mutex.Unlock()

	if _, ok := s.sessions[id]; !ok {
		return fmt.Errorf("session with ID %s not found", id)
	}
	delete(s.sessions, id)
	return nil
}

func (s *sessionService) ListSessions() []*Session {
	s.mutex.RLock()
	defer s.mutex.RUnlock()

	var list []*Session
	for _, sess := range s.sessions {
		list = append(list, sess)
	}
	return list
}

func (s *sessionService) Close() {
	close(s.stopChan)
}

func (s *sessionService) startCleaner(interval, timeout time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			s.mutex.Lock()
			now := time.Now()
			for id, sess := range s.sessions {
				if now.Sub(sess.LastSeen) > timeout {
					delete(s.sessions, id)
				}
			}
			s.mutex.Unlock()
		case <-s.stopChan:
			return
		}
	}
}
