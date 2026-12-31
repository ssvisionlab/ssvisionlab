package crypto

import (
	"bytes"
	"encoding/base64"
	"encoding/hex"
	"testing"
)

func TestAESGCMRoundTrip(t *testing.T) {
	rawKey := []byte("0123456789abcdef0123456789abcdef")
	keys := []string{
		string(rawKey),
		hex.EncodeToString(rawKey),
		base64.StdEncoding.EncodeToString(rawKey),
	}
	plaintext := []byte(`{"components":[{"id":"R1","type":"R","n1":"IN","n2":"OUT","value":1000}],"wires":[]}`)

	for i, k := range keys {
		c, err := NewCipher(k)
		if err != nil {
			t.Fatalf("case %d: NewCipher failed: %v", i, err)
		}
		enc, err := c.Encrypt(plaintext)
		if err != nil {
			t.Fatalf("case %d: Encrypt failed: %v", i, err)
		}
		if bytes.Equal(enc, plaintext) {
			t.Fatalf("case %d: ciphertext equals plaintext", i)
		}
		dec, err := c.Decrypt(enc)
		if err != nil {
			t.Fatalf("case %d: Decrypt failed: %v", i, err)
		}
		if !bytes.Equal(dec, plaintext) {
			t.Fatalf("case %d: decrypted mismatch: got %s", i, string(dec))
		}
		// Tampering must fail authentication.
		tampered := append([]byte(nil), enc...)
		tampered[len(tampered)-1] ^= 0xFF
		if _, err := c.Decrypt(tampered); err == nil {
			t.Fatalf("case %d: expected decrypt failure on tampered ciphertext", i)
		}
	}
}
