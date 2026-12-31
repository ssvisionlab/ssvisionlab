package crypto

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"strings"
)

const gcmNonceSize = 12

// Cipher encrypts and decrypts payloads using AES-256-GCM.
type Cipher struct {
	aead cipher.AEAD
}

// NewCipher builds an AES-256-GCM Cipher from a key string.
// Accepts:
//   - a 64-character hex string (32 bytes),
//   - a base64-encoded 32-byte key, or
//   - a raw 32-byte string.
func NewCipher(rawKey string) (*Cipher, error) {
	key, err := parseKey32(rawKey)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, fmt.Errorf("aes.NewCipher: %w", err)
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, fmt.Errorf("cipher.NewGCM: %w", err)
	}
	return &Cipher{aead: aead}, nil
}

// NewDevFallbackCipher creates a deterministic key ONLY for non-production local testing
// when IC_ENCRYPTION_KEY is not set. Never use in production.
func NewDevFallbackCipher(seed string) (*Cipher, error) {
	sum := sha256.Sum256([]byte("ssvisionlab-dev-ic-key:" + seed))
	block, err := aes.NewCipher(sum[:])
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &Cipher{aead: aead}, nil
}

func parseKey32(raw string) ([]byte, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, errors.New("IC_ENCRYPTION_KEY is empty")
	}
	// 1. Hex (64 hex chars = 32 bytes)
	if len(trimmed) == 64 {
		if b, err := hex.DecodeString(trimmed); err == nil && len(b) == 32 {
			return b, nil
		}
	}
	// 2. Base64 (standard or URL-safe)
	for _, enc := range []*base64.Encoding{base64.StdEncoding, base64.RawStdEncoding, base64.URLEncoding, base64.RawURLEncoding} {
		if b, err := enc.DecodeString(trimmed); err == nil && len(b) == 32 {
			return b, nil
		}
	}
	// 3. Raw 32-byte key
	if len(trimmed) == 32 {
		return []byte(trimmed), nil
	}
	return nil, errors.New("IC_ENCRYPTION_KEY must be a 32-byte raw, base64, or 64-char hex key")
}

// Encrypt seals plaintext into nonce || ciphertext || tag.
func (c *Cipher) Encrypt(plaintext []byte) ([]byte, error) {
	if c == nil || c.aead == nil {
		return nil, errors.New("encryption cipher not initialized")
	}
	nonce := make([]byte, gcmNonceSize)
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, fmt.Errorf("generate nonce: %w", err)
	}
	return c.aead.Seal(nonce, nonce, plaintext, nil), nil
}

// Decrypt opens nonce || ciphertext || tag produced by Encrypt.
func (c *Cipher) Decrypt(ciphertext []byte) ([]byte, error) {
	if c == nil || c.aead == nil {
		return nil, errors.New("encryption cipher not initialized")
	}
	if len(ciphertext) < gcmNonceSize+c.aead.Overhead() {
		return nil, errors.New("ciphertext too short")
	}
	nonce := ciphertext[:gcmNonceSize]
	sealed := ciphertext[gcmNonceSize:]
	plaintext, err := c.aead.Open(nil, nonce, sealed, nil)
	if err != nil {
		return nil, fmt.Errorf("decrypt failed: %w", err)
	}
	return plaintext, nil
}
