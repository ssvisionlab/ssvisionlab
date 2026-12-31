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
	FrontendOrigin             string
	DatabaseURL                string
	ICEncryptionKey            string
	GoogleOAuthClientID        string
	GoogleOAuthClientSecret    string
	FirebaseProjectID          string
	FirebaseServiceAccountJSON string
}

// New creates a new Config struct and loads values from environment variables.
func New() *Config {
	port := getEnv("PORT", "8080")
	// Honor explicit APP_ENV or GO_ENV first, falling back to ENV / development.
	env := strings.ToLower(strings.TrimSpace(getEnv("APP_ENV", "")))
	if env == "" {
		env = strings.ToLower(strings.TrimSpace(getEnv("GO_ENV", "")))
	}
	if env == "" {
		env = strings.ToLower(strings.TrimSpace(getEnv("ENV", "development")))
	}

	// Define the workspace root directory.
	// Render deployments can mount a persistent disk at /data or custom folder.
	workspaceRoot := getEnv("WORKSPACE_ROOT", "jobs")
	if err := os.MkdirAll(workspaceRoot, 0755); err != nil {
		log.Fatalf("failed to create workspace root directory: %v", err)
	}

	// Parse allowed origins for CORS (comma-separated, trailing slashes stripped).
	frontendOrigin := strings.TrimRight(strings.TrimSpace(getEnv("FRONTEND_ORIGIN", "")), "/")
	originsStr := getEnv("ALLOWED_ORIGINS", "")
	var allowedOrigins []string
	seen := make(map[string]struct{})
	addOrigins := func(raw string) {
		for _, origin := range strings.Split(raw, ",") {
			cleaned := strings.TrimRight(strings.TrimSpace(origin), "/")
			if cleaned == "" {
				continue
			}
			if _, ok := seen[cleaned]; !ok {
				seen[cleaned] = struct{}{}
				allowedOrigins = append(allowedOrigins, cleaned)
			}
		}
	}
	if frontendOrigin != "" {
		addOrigins(frontendOrigin)
	}
	if originsStr != "" {
		addOrigins(originsStr)
	}
	if len(allowedOrigins) == 0 {
		// Default origins for local development safety
		allowedOrigins = []string{
			"http://localhost:3000",
			"http://localhost:5173",
			"http://localhost:8080",
			"https://ssvisionlab.web.app",
			"https://ssvisionlab-46026.web.app",
			"https://ssvision.web.app",
			"https://ssvisionlab.onrender.com",
		}
	}

	return &Config{
		Port:                       port,
		Env:                        env,
		WorkspaceRoot:              workspaceRoot,
		AllowedOrigins:             allowedOrigins,
		FrontendOrigin:             frontendOrigin,
		DatabaseURL:                strings.TrimSpace(getEnv("DATABASE_URL", "")),
		ICEncryptionKey:            strings.TrimSpace(getEnv("IC_ENCRYPTION_KEY", "")),
		GoogleOAuthClientID:        strings.TrimSpace(getEnv("GOOGLE_OAUTH_CLIENT_ID", "")),
		GoogleOAuthClientSecret:    strings.TrimSpace(getEnv("GOOGLE_OAUTH_CLIENT_SECRET", "")),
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
