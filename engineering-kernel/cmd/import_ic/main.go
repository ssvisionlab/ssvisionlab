package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"ssvisionlab/engineering-kernel/internal/api"
	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/crypto"
	"ssvisionlab/engineering-kernel/internal/icimport"
	"ssvisionlab/engineering-kernel/internal/infrastructure/db"
)

const (
	officialAuthorID   = "ssvisionlab-official"
	officialAuthorName = "SSVISIONLAB Official"
)

func main() {
	manifestPath := flag.String("manifest", "", "Path to Master IC Manifest JSON file")
	spicePath := flag.String("spice", "", "Path to SPICE .lib / .subckt file")
	metaPath := flag.String("meta", "", "Path to metadata manifest JSON (used with --spice)")
	datasheetPath := flag.String("datasheet", "", "Path to semiconductor datasheet PDF")
	partNumber := flag.String("part", "", "Part number (used with --datasheet)")
	internalPath := flag.String("internal", "", "Optional path to internal subcircuit JSON ({components, wires}) to pair with --datasheet")
	dryRun := flag.Bool("dry-run", false, "Validate and run testbench without writing to Supabase")
	force := flag.Bool("force", false, "Overwrite existing official IC version 1")
	flag.Parse()

	ctx := context.Background()
	var (
		manifest *icimport.ICManifest
		err      error
	)

	switch {
	case strings.TrimSpace(*manifestPath) != "":
		raw, rErr := os.ReadFile(*manifestPath)
		if rErr != nil {
			fatal("failed to read manifest: %v", rErr)
		}
		var m icimport.ICManifest
		if uErr := json.Unmarshal(raw, &m); uErr != nil {
			fatal("invalid manifest JSON: %v", uErr)
		}
		manifest = &m

	case strings.TrimSpace(*datasheetPath) != "":
		if strings.TrimSpace(*partNumber) == "" {
			fatal("--part <PART_NUMBER> is required with --datasheet")
		}
		apiKey := strings.TrimSpace(os.Getenv("GEMINI_API_KEY"))
		model := strings.TrimSpace(os.Getenv("LLM_MODEL"))
		manifest, err = icimport.ExtractManifestFromDatasheetPDF(ctx, *datasheetPath, *partNumber, apiKey, model)
		if err != nil {
			fatal("datasheet extraction failed: %v", err)
		}
		// Optionally combine official PDF shell/pinout with real SPICE or internal subcircuit JSON.
		if strings.TrimSpace(*spicePath) != "" {
			spiceRaw, rErr := os.ReadFile(*spicePath)
			if rErr != nil {
				fatal("failed to read SPICE file: %v", rErr)
			}
			manifest, err = icimport.ParseSpiceSubckt(string(spiceRaw), manifest)
			if err != nil {
				fatal("SPICE parse failed: %v", err)
			}
		} else if strings.TrimSpace(*internalPath) != "" {
			intRaw, rErr := os.ReadFile(*internalPath)
			if rErr != nil {
				fatal("failed to read --internal JSON: %v", rErr)
			}
			var internalSpec icimport.InternalSpec
			if uErr := json.Unmarshal(intRaw, &internalSpec); uErr != nil {
				fatal("invalid --internal JSON: %v", uErr)
			}
			manifest.Internal = internalSpec
		}

	case strings.TrimSpace(*spicePath) != "":
		if strings.TrimSpace(*metaPath) == "" {
			fatal("--meta <meta.json> is required with --spice")
		}
		metaRaw, rErr := os.ReadFile(*metaPath)
		if rErr != nil {
			fatal("failed to read meta JSON: %v", rErr)
		}
		var meta icimport.ICManifest
		if uErr := json.Unmarshal(metaRaw, &meta); uErr != nil {
			fatal("invalid meta JSON: %v", uErr)
		}
		spiceRaw, rErr := os.ReadFile(*spicePath)
		if rErr != nil {
			fatal("failed to read SPICE file: %v", rErr)
		}
		manifest, err = icimport.ParseSpiceSubckt(string(spiceRaw), &meta)
		if err != nil {
			fatal("SPICE parse failed: %v", err)
		}

	default:
		fatal("specify one input adapter: --manifest <file.json> | --spice <file> --meta <file> | --datasheet <file.pdf> --part <NAME> [--spice|--internal]")
	}

	// Build known component set from ComponentDefinitionStore (Level 0 primitives + custom ICs).
	cfg := config.New()
	defStore := api.NewComponentDefinitionStore(nil)
	known := make(map[string]bool)
	for _, p := range defStore.ToCatalogPrimitives() {
		known[strings.ToLower(p.ID)] = true
	}

	if err := icimport.ValidateManifest(manifest, known); err != nil {
		fatal("manifest validation failed: %v", err)
	}

	solverScript := filepath.Join("solver", "solve_circuit_cli.py")
	if _, sErr := os.Stat(solverScript); sErr != nil {
		solverScript = "/app/solver/solve_circuit_cli.py"
	}

	tbResults, tbErr := icimport.RunTestbench(ctx, solverScript, manifest)
	if tbErr != nil {
		out, _ := json.MarshalIndent(tbResults, "", "  ")
		fmt.Fprintln(os.Stderr, "Testbench results:\n"+string(out))
		fatal("verification gate failed: %v", tbErr)
	}

	if *dryRun {
		summary := map[string]any{
			"status":           "DRY_RUN_PASSED",
			"manifest":         manifest,
			"testbenchResults": tbResults,
		}
		out, _ := json.MarshalIndent(summary, "", "  ")
		fmt.Println(string(out))
		return
	}

	// Publish safety guard: reject empty-shell, unwired, or failed checks before writing to Supabase.
	if len(manifest.Internal.Components) == 0 || len(manifest.Internal.Wires) == 0 {
		fatal("publish aborted: manifest must have non-empty internal components AND wires (pair --datasheet with --spice or --internal)")
	}
	for _, r := range tbResults {
		if !r.Passed {
			fatal("publish aborted: check %q did not pass (%s)", r.Name, r.Error)
		}
	}

	if cfg.DatabaseURL == "" || cfg.ICEncryptionKey == "" {
		fatal("DATABASE_URL and IC_ENCRYPTION_KEY are required (or pass --dry-run)")
	}
	pool, err := db.ConnectPool(ctx, cfg.DatabaseURL)
	if err != nil {
		fatal("failed to connect to PostgreSQL: %v", err)
	}
	defer pool.Close()

	cipher, err := crypto.NewCipher(cfg.ICEncryptionKey)
	if err != nil {
		fatal("invalid IC_ENCRYPTION_KEY: %v", err)
	}
	store := api.NewCustomICStore(pool, cipher)

	ports := make([]api.CustomICPort, 0, len(manifest.Schematic.Ports))
	for _, p := range manifest.Schematic.Ports {
		ports = append(ports, api.CustomICPort{
			Name:      p.Name,
			Direction: p.Direction,
			Side:      p.Side,
			Order:     p.Order,
		})
	}
	compBytes, _ := json.Marshal(manifest.Internal.Components)
	wireBytes, _ := json.Marshal(manifest.Internal.Wires)
	schBytes, _ := json.Marshal(manifest.Schematic)
	physBytes, _ := json.Marshal(manifest.Physical)
	limBytes, _ := json.Marshal(manifest.Limits)
	req := api.PublishCustomICRequest{
		DisplayName: manifest.DisplayName,
		Category:    manifest.Category,
		Description: manifest.Description,
		PartNumber:  manifest.PartNumber,
		Schematic:   schBytes,
		Physical:    physBytes,
		Limits:      limBytes,
		Visibility:  manifest.Visibility,
		AuthorName:  officialAuthorName,
		Ports:       ports,
		Internal:    api.CustomICInternal{Components: compBytes, Wires: wireBytes},
	}
	if err := api.ValidateInternalConnectivity(req.Internal, req.Ports); err != nil {
		fatal("publish aborted: connectivity check failed: %v", err)
	}
	verified := api.RunSolverSanityCheck(ctx, req.Internal, req.Ports)
	if !verified {
		fatal("publish aborted: solver verification failed for %q", manifest.DisplayName)
	}

	existingID, found, err := store.FindByAuthorAndName(ctx, officialAuthorID, manifest.DisplayName)
	if err != nil {
		fatal("lookup failed: %v", err)
	}
	if found && !*force {
		fmt.Printf("SKIPPED: %q already exists (%s). Pass --force to overwrite.\n", manifest.DisplayName, existingID)
		return
	}
	if found && *force {
		if _, err := store.OverwriteVersion1(ctx, existingID, req, verified); err != nil {
			fatal("update failed: %v", err)
		}
		fmt.Printf("UPDATED: %q (%s) verified=%t\n", manifest.DisplayName, existingID, verified)
		return
	}

	pub, err := store.PublishIC(ctx, officialAuthorID, officialAuthorName, req)
	if err != nil {
		fatal("publish failed: %v", err)
	}
	fmt.Printf("CREATED: %q (%s) visibility=%s verified=%t\n", pub.DisplayName, pub.ID, pub.Visibility, pub.Verified)
}

func fatal(format string, args ...any) {
	fmt.Fprintf(os.Stderr, "ERROR: "+format+"\n", args...)
	os.Exit(1)
}
