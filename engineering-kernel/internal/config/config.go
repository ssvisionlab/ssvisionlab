package config

import (
	"log"
	"os"
	"strconv"
	"strings"
)

// Config holds the application configuration.
type Config struct {
	Port                       string
	Env                        string
	WorkspaceRoot              string
	AllowedOrigins             []string
	FirebaseProjectID          string
	FirebaseServiceAccountJSON string
}

// New creates a new Config struct and loads values from environment variables.
func New() *Config {
	port := getEnv("PORT", "8080")
	env := getEnv("ENV", "development")

	// Define the workspace root directory.
	// Render deployments can mount a persistent disk at /data or custom folder.
	workspaceRoot := getEnv("WORKSPACE_ROOT", "jobs")
	if err := os.MkdirAll(workspaceRoot, 0755); err != nil {
		log.Fatalf("failed to create workspace root directory: %v", err)
	}

	// Parse allowed origins for CORS.
	originsStr := getEnv("ALLOWED_ORIGINS", "")
	var allowedOrigins []string
	if originsStr != "" {
		allowedOrigins = strings.Split(originsStr, ",")
		for i, origin := range allowedOrigins {
			allowedOrigins[i] = strings.TrimSpace(origin)
		}
	} else {
		// Default origins for safety
		allowedOrigins = []string{
			"http://localhost:3000",
			"http://localhost:5173",
			"http://localhost:8080",
			"https://ssvisionlab.web.app",
			"https://ssvisionlab.onrender.com",
		}
	}

	return &Config{
		Port:                       port,
		Env:                        env,
		WorkspaceRoot:              workspaceRoot,
		AllowedOrigins:             allowedOrigins,
		FirebaseProjectID:          getEnv("FIREBASE_PROJECT_ID", ""),
		FirebaseServiceAccountJSON: getEnv("FIREBASE_SERVICE_ACCOUNT_JSON", ""),
	}
}

// getEnv retrieves an environment variable or returns a default value.
func getEnv(key, defaultValue string) string {
	if value, exists := os.LookupEnv(key); exists {
		return value
	}
	return defaultValue
}

// getEnvAsInt retrieves an environment variable as an integer or returns a default value.
func getEnvAsInt(key string, defaultValue int) int {
	valueStr := getEnv(key, "")
	if value, err := strconv.Atoi(valueStr); err == nil {
		return value
	}
	return defaultValue
}
