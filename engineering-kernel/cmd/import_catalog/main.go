package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"strings"

	"ssvisionlab/engineering-kernel/internal/api"
	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/crypto"
	"ssvisionlab/engineering-kernel/internal/infrastructure/db"
)

const (
	officialAuthorID   = "ssvisionlab-official"
	officialAuthorName = "SSVISIONLAB Official"
)

type catalogImportFile struct {
	Primitives  []api.ComponentDefinition    `json:"primitives"`
	OfficialICs []api.PublishCustomICRequest `json:"officialICs"`
}

func main() {
	filePath := flag.String("file", "", "Path to JSON file containing { primitives: [...], officialICs: [...] }")
	force := flag.Bool("force", false, "Overwrite existing official ICs")
	flag.Parse()

	if strings.TrimSpace(*filePath) == "" {
		fmt.Fprintln(os.Stderr, "ERROR: --file <catalog.json> is required")
		os.Exit(1)
	}
	raw, err := os.ReadFile(*filePath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: read %s: %v\n", *filePath, err)
		os.Exit(1)
	}
	var payload catalogImportFile
	if err := json.Unmarshal(raw, &payload); err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: invalid JSON in %s: %v\n", *filePath, err)
		os.Exit(1)
	}

	cfg := config.New()
	if cfg.DatabaseURL == "" {
		fmt.Fprintln(os.Stderr, "ERROR: DATABASE_URL is required")
		os.Exit(1)
	}
	ctx := context.Background()
	pool, err := db.ConnectPool(ctx, cfg.DatabaseURL)
	if err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: connect PostgreSQL: %v\n", err)
		os.Exit(1)
	}
	defer pool.Close()

	defStore := api.NewComponentDefinitionStore(pool)
	for _, p := range payload.Primitives {
		if err := defStore.Upsert(ctx, p); err != nil {
			fmt.Fprintf(os.Stderr, "ERROR: upsert primitive %q: %v\n", p.ID, err)
			os.Exit(1)
		}
		fmt.Printf("PRIMITIVE UPSERTED: %s (%s)\n", p.ID, p.DisplayName)
	}

	if len(payload.OfficialICs) > 0 {
		if cfg.ICEncryptionKey == "" {
			fmt.Fprintln(os.Stderr, "ERROR: IC_ENCRYPTION_KEY is required when importing officialICs")
			os.Exit(1)
		}
		cipher, err := crypto.NewCipher(cfg.ICEncryptionKey)
		if err != nil {
			fmt.Fprintf(os.Stderr, "ERROR: invalid IC_ENCRYPTION_KEY: %v\n", err)
			os.Exit(1)
		}
		icStore := api.NewCustomICStore(pool, cipher)
		for _, req := range payload.OfficialICs {
			var existingID string
			var found bool
			if req.Slug != "" {
				existingID, found, err = icStore.FindByAuthorAndSlug(ctx, officialAuthorID, req.Slug)
			}
			if err == nil && !found {
				existingID, found, err = icStore.FindByAuthorAndName(ctx, officialAuthorID, req.DisplayName)
			}
			if err != nil {
				fmt.Fprintf(os.Stderr, "ERROR: lookup IC %q: %v\n", req.DisplayName, err)
				os.Exit(1)
			}
			if found && !*force {
				fmt.Printf("IC SKIPPED: %s (%s)\n", req.Slug, req.DisplayName)
				continue
			}
			verified := api.RunSolverSanityCheck(ctx, req.Internal, req.Ports)
			if found && *force {
				if _, err := icStore.OverwriteVersion1(ctx, existingID, req, verified); err != nil {
					fmt.Fprintf(os.Stderr, "ERROR: update IC %q: %v\n", req.DisplayName, err)
					os.Exit(1)
				}
				fmt.Printf("IC UPDATED: %s (%s) verified=%t\n", req.Slug, req.DisplayName, verified)
				continue
			}
			pub, err := icStore.Publish(ctx, officialAuthorID, officialAuthorName, req, verified)
			if err != nil {
				fmt.Fprintf(os.Stderr, "ERROR: publish IC %q: %v\n", req.DisplayName, err)
				os.Exit(1)
			}
			fmt.Printf("IC CREATED: %s (%s) id=%s verified=%t\n", req.Slug, req.DisplayName, pub.ID, pub.Verified)
		}
	}
}
