package middleware

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"ssvisionlab/engineering-kernel/internal/application/services"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

type testFirebaseVerifier struct {
	uid string
	err error
}

type testBroadcaster struct{}

func (testBroadcaster) Broadcast(string, interface{}) {}

func (v testFirebaseVerifier) VerifyIDToken(context.Context, string) (string, error) {
	return v.uid, v.err
}

func TestFirebaseAuthenticationRequiresAndVerifiesBearerToken(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(FirebaseAuthentication(testFirebaseVerifier{uid: "user-123"}))
	router.GET("/api/v1/project/list", func(c *gin.Context) {
		c.String(http.StatusOK, FirebaseUID(c))
	})
	router.POST("/api/simulate", func(c *gin.Context) {
		c.Status(http.StatusOK)
	})

	unauthenticated := httptest.NewRecorder()
	router.ServeHTTP(unauthenticated, httptest.NewRequest(http.MethodGet, "/api/v1/project/list", nil))
	require.Equal(t, http.StatusUnauthorized, unauthenticated.Code)

	authenticated := httptest.NewRequest(http.MethodGet, "/api/v1/project/list", nil)
	authenticated.Header.Set("Authorization", "Bearer valid-token")
	verified := httptest.NewRecorder()
	router.ServeHTTP(verified, authenticated)
	require.Equal(t, http.StatusOK, verified.Code)
	require.Equal(t, "user-123", verified.Body.String())

	simulation := httptest.NewRecorder()
	router.ServeHTTP(simulation, httptest.NewRequest(http.MethodPost, "/api/simulate", nil))
	require.Equal(t, http.StatusUnauthorized, simulation.Code)
}

func TestFirebaseAuthenticationRejectsInvalidToken(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(FirebaseAuthentication(testFirebaseVerifier{err: errors.New("invalid")}))
	router.GET("/api/v1/project/list", func(c *gin.Context) { c.Status(http.StatusOK) })

	req := httptest.NewRequest(http.MethodGet, "/api/v1/project/list", nil)
	req.Header.Set("Authorization", "Bearer invalid-token")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	require.Equal(t, http.StatusUnauthorized, res.Code)
}

func TestFirebaseAuthenticationAllowsExpiredTokenOnPublicCatalogReads(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(FirebaseAuthentication(testFirebaseVerifier{err: errors.New("expired")}))
	router.GET("/api/catalog/:id/internals", func(c *gin.Context) {
		require.Empty(t, FirebaseUID(c))
		c.Status(http.StatusOK)
	})

	req := httptest.NewRequest(http.MethodGet, "/api/catalog/sn74hc04/internals", nil)
	req.Header.Set("Authorization", "Bearer expired-token")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)

	require.Equal(t, http.StatusOK, res.Code)
}

func TestFirebaseAuthenticationReadsWebSocketSubprotocolToken(t *testing.T) {
	require.Equal(t, "jwt-token", websocketBearerToken("ek-auth, jwt-token"))
	require.Empty(t, websocketBearerToken("jwt-token, ek-auth"))
}

func TestProjectAccessRejectsOtherUsers(t *testing.T) {
	gin.SetMode(gin.TestMode)
	sandbox, err := filesystem.NewSandbox(t.TempDir())
	require.NoError(t, err)
	projects := services.NewSessionProjectManager(sandbox, testBroadcaster{})
	project, err := projects.CreateProject("private", "")
	require.NoError(t, err)
	require.NoError(t, projects.SetProjectOwner(project.ID, "alice"))

	router := gin.New()
	router.Use(func(c *gin.Context) {
		c.Set(FirebaseUIDKey, c.GetHeader("X-Test-UID"))
		c.Next()
	})
	router.POST("/api/v1/project/:id/open", ProjectAccess(projects), func(c *gin.Context) {
		c.String(http.StatusOK, "opened")
	})

	otherUser := httptest.NewRequest(http.MethodPost, "/api/v1/project/"+project.ID+"/open", strings.NewReader("{}"))
	otherUser.Header.Set("X-Test-UID", "bob")
	otherUserRes := httptest.NewRecorder()
	router.ServeHTTP(otherUserRes, otherUser)
	require.Equal(t, http.StatusNotFound, otherUserRes.Code)

	owner := httptest.NewRequest(http.MethodPost, "/api/v1/project/"+project.ID+"/open", strings.NewReader("{}"))
	owner.Header.Set("X-Test-UID", "alice")
	ownerRes := httptest.NewRecorder()
	router.ServeHTTP(ownerRes, owner)
	require.Equal(t, http.StatusOK, ownerRes.Code)
}

func TestCORSRejectsUnlistedOrigin(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(CORS([]string{"https://app.example"}))
	router.GET("/health", func(c *gin.Context) { c.Status(http.StatusOK) })

	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	req.Header.Set("Origin", "https://attacker.example")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)

	require.Equal(t, http.StatusForbidden, res.Code)
	require.Empty(t, res.Header().Get("Access-Control-Allow-Origin"))
}

func TestCORSAllowsConfiguredOrigin(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(CORS([]string{"https://app.example"}))
	router.GET("/health", func(c *gin.Context) { c.Status(http.StatusOK) })

	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	req.Header.Set("Origin", "https://app.example")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)

	require.Equal(t, http.StatusOK, res.Code)
	require.Equal(t, "https://app.example", res.Header().Get("Access-Control-Allow-Origin"))
	require.Equal(t, "true", res.Header().Get("Access-Control-Allow-Credentials"))
}

func TestCORSAllowsAnyOriginWhenWildcardConfigured(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(CORS([]string{"*"}))
	router.GET("/health", func(c *gin.Context) { c.Status(http.StatusOK) })

	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	req.Header.Set("Origin", "https://preview.example")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)

	require.Equal(t, http.StatusOK, res.Code)
	require.Equal(t, "https://preview.example", res.Header().Get("Access-Control-Allow-Origin"))
	require.Equal(t, "true", res.Header().Get("Access-Control-Allow-Credentials"))
}
