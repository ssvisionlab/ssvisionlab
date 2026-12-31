package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"google.golang.org/api/idtoken"
	"ssvisionlab/engineering-kernel/internal/middleware"
)

type googleExchangeRequest struct {
	Code         string `json:"code"`
	CodeVerifier string `json:"codeVerifier"`
	RedirectURI  string `json:"redirectUri"`
	IDToken      string `json:"idToken"`
	State        string `json:"state"`
	ExpectedState string `json:"expectedState"`
}

type googleExchangeUser struct {
	ID     string `json:"id"`
	Email  string `json:"email"`
	Name   string `json:"name"`
	Avatar string `json:"avatar"`
}

type googleExchangeQuota struct {
	Used      int `json:"used"`
	Remaining int `json:"remaining"`
	Limit     int `json:"limit"`
}

type googleTokenResponse struct {
	IDToken     string `json:"id_token"`
	AccessToken string `json:"access_token"`
	Error       string `json:"error"`
	ErrorDesc   string `json:"error_description"`
}

func registerAuthGoogleExchangeRoute(router *gin.Engine, quotaStore *QuotaStore, isProduction bool) {
	router.POST("/api/auth/google/exchange", googleExchangeHandler(quotaStore, isProduction))
}

func googleExchangeHandler(quotaStore *QuotaStore, isProduction bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req googleExchangeRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid JSON payload"})
			return
		}

		// Verify OAuth state parameter when expectedState or cookie state is provided.
		stateCookie, _ := c.Cookie("ssv_oauth_state")
		if req.ExpectedState != "" && req.State != req.ExpectedState {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid OAuth state"})
			return
		}
		if stateCookie != "" && (req.State == "" || req.State != stateCookie) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "OAuth state mismatch"})
			return
		}

		clientID := strings.TrimSpace(os.Getenv("GOOGLE_OAUTH_CLIENT_ID"))
		clientSecret := strings.TrimSpace(os.Getenv("GOOGLE_OAUTH_CLIENT_SECRET"))

		idTok := strings.TrimSpace(req.IDToken)
		if idTok == "" && strings.TrimSpace(req.Code) != "" {
			if clientID == "" {
				c.JSON(http.StatusServiceUnavailable, gin.H{"error": "GOOGLE_OAUTH_CLIENT_ID is not configured"})
				return
			}
			ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
			defer cancel()
			exchanged, err := exchangeGoogleAuthCode(ctx, req.Code, req.CodeVerifier, req.RedirectURI, clientID, clientSecret)
			if err != nil {
				c.JSON(http.StatusUnauthorized, gin.H{"error": "failed to exchange Google authorization code"})
				return
			}
			idTok = exchanged.IDToken
		}

		if idTok == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "either code (PKCE) or idToken is required"})
			return
		}

		ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
		defer cancel()

		user, err := verifyGoogleIDToken(ctx, idTok, clientID)
		if err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid Google ID token"})
			return
		}

		// Merge today's anonymous device_id usage into user_id so signing in never resets quota.
		deviceID := middleware.GetDeviceID(c)
		status, err := quotaStore.MergeDeviceIntoUser(ctx, deviceID, user.ID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to merge daily quota"})
			return
		}

		// Clear temporary OAuth state cookie if present.
		if stateCookie != "" {
			http.SetCookie(c.Writer, &http.Cookie{
				Name:     "ssv_oauth_state",
				Value:    "",
				Path:     "/",
				MaxAge:   -1,
				HttpOnly: true,
				SameSite: http.SameSiteLaxMode,
				Secure:   isProduction,
			})
		}

		// Establish session cookie with HttpOnly + SameSite=Lax.
		http.SetCookie(c.Writer, &http.Cookie{
			Name:     "ssv_uid",
			Value:    user.ID,
			Path:     "/",
			MaxAge:   60 * 60 * 24 * 7,
			HttpOnly: true,
			SameSite: http.SameSiteLaxMode,
			Secure:   isProduction,
		})

		c.JSON(http.StatusOK, gin.H{
			"user": user,
			"quota": googleExchangeQuota{
				Used:      status.Used,
				Remaining: status.RemainingQuota,
				Limit:     status.Limit,
			},
		})
	}
}

func exchangeGoogleAuthCode(ctx context.Context, code, codeVerifier, redirectURI, clientID, clientSecret string) (*googleTokenResponse, error) {
	form := url.Values{}
	form.Set("grant_type", "authorization_code")
	form.Set("code", strings.TrimSpace(code))
	form.Set("client_id", clientID)
	if clientSecret != "" {
		form.Set("client_secret", clientSecret)
	}
	if strings.TrimSpace(codeVerifier) != "" {
		form.Set("code_verifier", strings.TrimSpace(codeVerifier))
	}
	if strings.TrimSpace(redirectURI) != "" {
		form.Set("redirect_uri", strings.TrimSpace(redirectURI))
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://oauth2.googleapis.com/token", strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, err
	}

	var parsed googleTokenResponse
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 || parsed.IDToken == "" {
		if parsed.Error != "" {
			return nil, fmt.Errorf("google token error: %s", parsed.Error)
		}
		return nil, errors.New("google token exchange failed")
	}
	return &parsed, nil
}

func verifyGoogleIDToken(ctx context.Context, rawToken, audience string) (googleExchangeUser, error) {
	payload, err := idtoken.Validate(ctx, rawToken, audience)
	if err != nil {
		return googleExchangeUser{}, err
	}
	sub := payload.Subject
	if sub == "" {
		return googleExchangeUser{}, errors.New("missing subject in Google ID token")
	}
	email, _ := payload.Claims["email"].(string)
	name, _ := payload.Claims["name"].(string)
	avatar, _ := payload.Claims["picture"].(string)
	return googleExchangeUser{
		ID:     sub,
		Email:  email,
		Name:   name,
		Avatar: avatar,
	}, nil
}
