package middleware

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"

	firebase "firebase.google.com/go/v4"
	firebaseauth "firebase.google.com/go/v4/auth"
	"github.com/gin-gonic/gin"
	"google.golang.org/api/option"
)

const FirebaseUIDKey = "firebaseUID"

type FirebaseIDTokenVerifier interface {
	VerifyIDToken(context.Context, string) (string, error)
}

type firebaseAdminVerifier struct {
	client *firebaseauth.Client
}

func NewFirebaseIDTokenVerifier(ctx context.Context, projectID, serviceAccountJSON string) (FirebaseIDTokenVerifier, error) {
	if strings.TrimSpace(projectID) == "" {
		return nil, errors.New("FIREBASE_PROJECT_ID is required")
	}
	if strings.TrimSpace(serviceAccountJSON) == "" {
		return nil, errors.New("FIREBASE_SERVICE_ACCOUNT_JSON is required")
	}
	if !json.Valid([]byte(serviceAccountJSON)) {
		return nil, errors.New("FIREBASE_SERVICE_ACCOUNT_JSON must contain valid JSON")
	}

	app, err := firebase.NewApp(ctx, &firebase.Config{ProjectID: projectID},
		option.WithCredentialsJSON([]byte(serviceAccountJSON)))
	if err != nil {
		return nil, fmt.Errorf("failed to initialize Firebase Admin SDK: %w", err)
	}
	client, err := app.Auth(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to initialize Firebase Auth verifier: %w", err)
	}
	return &firebaseAdminVerifier{client: client}, nil
}

func (v *firebaseAdminVerifier) VerifyIDToken(ctx context.Context, idToken string) (string, error) {
	token, err := v.client.VerifyIDToken(ctx, idToken)
	if err != nil {
		return "", err
	}
	if token.UID == "" {
		return "", errors.New("verified Firebase ID token has no UID")
	}
	return token.UID, nil
}

func FirebaseAuthentication(verifier FirebaseIDTokenVerifier) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Method == http.MethodOptions {
			c.Next()
			return
		}

		token := bearerToken(c.GetHeader("Authorization"))
		if c.Request.URL.Path == "/ws" {
			if token == "" {
				token = websocketBearerToken(c.GetHeader("Sec-WebSocket-Protocol"))
			}
		}

		publicEndpoint := c.Request.Method == http.MethodGet &&
			(c.Request.URL.Path == "/api/v1/health" ||
				c.Request.URL.Path == "/api/v1/tools" ||
				c.Request.URL.Path == "/api/catalog" ||
				strings.HasPrefix(c.Request.URL.Path, "/api/catalog/"))
		if token == "" && publicEndpoint {
			c.Next()
			return
		}
		if token == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "Firebase authentication required"})
			return
		}
		if verifier == nil {
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": "Firebase authentication is not configured"})
			return
		}

		uid, err := verifier.VerifyIDToken(c.Request.Context(), token)
		if err == nil && uid == "" {
			err = errors.New("verified Firebase ID token has no UID")
		}
		if err != nil {
			if publicEndpoint {
				c.Next()
				return
			}
			slog.Warn("firebase auth failed", "err", err)
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "invalid Firebase ID token"})
			return
		}
		c.Set(FirebaseUIDKey, uid)
		c.Next()
	}
}

func FirebaseUID(c *gin.Context) string {
	uid, _ := c.Get(FirebaseUIDKey)
	value, _ := uid.(string)
	return value
}

func bearerToken(header string) string {
	parts := strings.Fields(header)
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
		return ""
	}
	return parts[1]
}

func websocketBearerToken(protocolHeader string) string {
	protocols := strings.Split(protocolHeader, ",")
	for i, protocol := range protocols {
		if strings.TrimSpace(protocol) == "ek-auth" && i+1 < len(protocols) {
			return strings.TrimSpace(protocols[i+1])
		}
	}
	return ""
}
