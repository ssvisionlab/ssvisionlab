package main

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"text/tabwriter"
	"time"

	"ssvisionlab/engineering-kernel/internal/api"
	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/crypto"
	"ssvisionlab/engineering-kernel/internal/icimport"
	"ssvisionlab/engineering-kernel/internal/infrastructure/db"
)

const (
	officialAuthorID   = "ssvisionlab-official"
	officialAuthorName = "SSVISIONLAB Official"
	datasheetsDir      = "datasheets"
)

type batchRow struct {
	part   string
	pkg    string
	pins   int
	pdf    string
	solver string
	status string
}

func main() {
	publish := flag.Bool("publish", false, "Publish passing ICs into Supabase (default is --dry-run)")
	dryRun := flag.Bool("dry-run", true, "Download PDFs, validate manifests, and run solver checks without DB writes")
	force := flag.Bool("force", false, "Overwrite existing official IC rows when publishing")
	skipDownload := flag.Bool("skip-download", false, "Skip downloading missing TI datasheet PDFs")
	flag.Parse()

	doPublish := *publish
	if doPublish {
		*dryRun = false
	}

	ctx := context.Background()
	if err := os.MkdirAll(datasheetsDir, 0o755); err != nil {
		fatal("failed to create %s: %v", datasheetsDir, err)
	}

	// Build known component definitions set (Level 0 primitives + official sub-IC slugs).
	defStore := api.NewComponentDefinitionStore(nil)
	known := make(map[string]bool)
	for _, p := range defStore.ToCatalogPrimitives() {
		known[strings.ToLower(p.ID)] = true
	}
	for _, s := range []string{
		"cmos_not", "cmos_nand", "cmos_nor", "lm741", "lm741_opamp",
		"and_gate", "or_gate", "xor_gate", "sr_latch_nor", "sr_latch_nand",
		"d_latch", "half_adder", "full_adder", "decoder_2to4", "mux_2to1",
		"seven_segment_cc", "seven_segment_ca", "sn74hc04", "sn74hc74",
	} {
		known[s] = true
	}

	var store *api.CustomICStore
	if doPublish {
		cfg := config.New()
		if cfg.DatabaseURL == "" || cfg.ICEncryptionKey == "" {
			fatal("DATABASE_URL and IC_ENCRYPTION_KEY are required with --publish")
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
		store = api.NewCustomICStore(pool, cipher)

		// Tier 1 prerequisite verification.
		for _, reqName := range []string{"NOT Gate", "NAND Gate", "NOR Gate", "LM741 Op-Amp", "7-Segment Display (CC)", "7-Segment Display (CA)"} {
			if _, found, err := store.FindByAuthorAndName(ctx, officialAuthorID, reqName); err != nil || !found {
				fatal("Tier 1 prerequisite %q missing in Supabase (run `go run ./cmd/seed_ics --force` first)", reqName)
			}
		}
	}

	entries := buildEssentialCatalog()
	rows := make([]batchRow, 0, len(entries))
	hasFailure := false

	for _, e := range entries {
		pdfStatus := "CACHED"
		pdfPath := filepath.Join(datasheetsDir, strings.ToUpper(e.pdfSlug)+".pdf")
		if !*skipDownload {
			st, dlErr := ensureTIPDF(e.pdfSlug, pdfPath)
			if dlErr != nil {
				pdfStatus = "DL_WARN"
			} else {
				pdfStatus = st
			}
		} else {
			if _, err := os.Stat(pdfPath); err != nil {
				pdfStatus = "SKIP"
			}
		}

		// Strict schema & pinMap validation.
		if err := icimport.ValidateManifest(e.manifest, known); err != nil {
			hasFailure = true
			rows = append(rows, batchRow{e.manifest.PartNumber, e.manifest.Physical.Package, e.manifest.Physical.PinCount, pdfStatus, "FAIL", "INVALID: " + err.Error()})
			continue
		}

		// Verify internal components are non-empty and pass RunSolverSanityCheck.
		if len(e.manifest.Internal.Components) == 0 {
			hasFailure = true
			rows = append(rows, batchRow{e.manifest.PartNumber, e.manifest.Physical.Package, e.manifest.Physical.PinCount, pdfStatus, "FAIL", "EMPTY_INTERNAL"})
			continue
		}
		apiPorts := toAPIPorts(e.manifest.Schematic.Ports)
		compBytes, _ := json.Marshal(e.manifest.Internal.Components)
		wireBytes, _ := json.Marshal(e.manifest.Internal.Wires)
		internal := api.CustomICInternal{Components: compBytes, Wires: wireBytes}
		verified := api.RunSolverSanityCheck(ctx, internal, apiPorts)
		solverStr := "PASS"
		if !verified {
			solverStr = "FAIL"
			hasFailure = true
			rows = append(rows, batchRow{e.manifest.PartNumber, e.manifest.Physical.Package, e.manifest.Physical.PinCount, pdfStatus, solverStr, "SOLVER_REJECTED"})
			continue
		}

		if !doPublish {
			rows = append(rows, batchRow{e.manifest.PartNumber, e.manifest.Physical.Package, e.manifest.Physical.PinCount, pdfStatus, solverStr, "DRY_RUN_OK"})
			continue
		}

		req := api.PublishCustomICRequest{
			DisplayName: e.manifest.DisplayName,
			Category:    e.manifest.Category,
			Description: e.manifest.Description,
			Visibility:  e.manifest.Visibility,
			AuthorName:  officialAuthorName,
			Ports:       apiPorts,
			Internal:    internal,
		}
		existingID, found, err := store.FindByAuthorAndName(ctx, officialAuthorID, req.DisplayName)
		if err != nil {
			hasFailure = true
			rows = append(rows, batchRow{e.manifest.PartNumber, e.manifest.Physical.Package, e.manifest.Physical.PinCount, pdfStatus, solverStr, "DB_ERR"})
			continue
		}
		if found && !*force {
			rows = append(rows, batchRow{e.manifest.PartNumber, e.manifest.Physical.Package, e.manifest.Physical.PinCount, pdfStatus, solverStr, "SKIPPED"})
			continue
		}
		if found && *force {
			if _, err := store.OverwriteVersion1(ctx, existingID, req, verified); err != nil {
				hasFailure = true
				rows = append(rows, batchRow{e.manifest.PartNumber, e.manifest.Physical.Package, e.manifest.Physical.PinCount, pdfStatus, solverStr, "UPDATE_ERR"})
				continue
			}
			rows = append(rows, batchRow{e.manifest.PartNumber, e.manifest.Physical.Package, e.manifest.Physical.PinCount, pdfStatus, solverStr, "UPDATED"})
			continue
		}
		if _, err := store.PublishIC(ctx, officialAuthorID, officialAuthorName, req); err != nil {
			hasFailure = true
			rows = append(rows, batchRow{e.manifest.PartNumber, e.manifest.Physical.Package, e.manifest.Physical.PinCount, pdfStatus, solverStr, "PUBLISH_ERR"})
			continue
		}
		rows = append(rows, batchRow{e.manifest.PartNumber, e.manifest.Physical.Package, e.manifest.Physical.PinCount, pdfStatus, solverStr, "PUBLISHED"})
	}

	modeLabel := "DRY-RUN"
	if doPublish {
		modeLabel = "PUBLISH"
	}
	fmt.Printf("\nSSVISIONLAB Essential IC Batch Importer (%s)\n", modeLabel)
	fmt.Println(strings.Repeat("-", 88))
	tw := tabwriter.NewWriter(os.Stdout, 0, 0, 3, ' ', 0)
	fmt.Fprintln(tw, "PART\tPACKAGE\tPINS\tPDF\tSOLVER\tSTATUS")
	for _, r := range rows {
		fmt.Fprintf(tw, "%s\t%s\t%d\t%s\t%s\t%s\n", r.part, r.pkg, r.pins, r.pdf, r.solver, r.status)
	}
	_ = tw.Flush()
	fmt.Println(strings.Repeat("-", 88))

	if hasFailure {
		os.Exit(1)
	}
}

func ensureTIPDF(slug, destPath string) (string, error) {
	if info, err := os.Stat(destPath); err == nil && info.Size() > 1024 {
		f, oErr := os.Open(destPath)
		if oErr == nil {
			var hdr [5]byte
			n, _ := f.Read(hdr[:])
			_ = f.Close()
			if n == 5 && bytes.Equal(hdr[:], []byte("%PDF-")) {
				return "CACHED", nil
			}
		}
	}

	url := fmt.Sprintf("https://www.ti.com/lit/ds/symlink/%s.pdf", strings.ToLower(slug))
	client := &http.Client{Timeout: 20 * time.Second}
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return "FAIL", err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0")
	resp, err := client.Do(req)
	if err != nil {
		return "FAIL", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Sprintf("HTTP_%d", resp.StatusCode), fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 25<<20))
	if err != nil {
		return "FAIL", err
	}
	if len(data) < 5 || !bytes.Equal(data[:5], []byte("%PDF-")) {
		return "NOT_PDF", fmt.Errorf("response is not a valid PDF")
	}
	if err := os.WriteFile(destPath, data, 0o644); err != nil {
		return "FAIL", err
	}
	return "DOWNLOADED", nil
}

func toAPIPorts(ps []icimport.ManifestPort) []api.CustomICPort {
	out := make([]api.CustomICPort, 0, len(ps))
	for _, p := range ps {
		out = append(out, api.CustomICPort{Name: p.Name, Direction: p.Direction, Side: p.Side, Order: p.Order})
	}
	return out
}

type essentialEntry struct {
	pdfSlug  string
	manifest *icimport.ICManifest
}

func p(name, dir, side string, order, phys int) icimport.ManifestPort {
	return icimport.ManifestPort{Name: name, Direction: dir, Side: side, Order: order, PhysicalPin: phys}
}
func pm(pin int, portID, label, role string) icimport.PinMapping {
	return icimport.PinMapping{Pin: pin, PortID: portID, Label: label, Role: role}
}
func sub(id, refSlug string, x, y int, bindings map[string]string) map[string]any {
	return map[string]any{
		"id": id, "type": "custom_ic", "definitionId": "custom_ic", "icId": refSlug, "refSlug": refSlug,
		"x": x, "y": y, "rotation": 0, "portBindings": bindings,
	}
}
func prim(id, slug string, x, y int, ov map[string]any) map[string]any {
	if ov == nil {
		ov = map[string]any{}
	}
	return map[string]any{
		"id": id, "componentId": slug, "definitionId": slug, "type": slug,
		"x": x, "y": y, "rotation": 0, "paramOverrides": ov,
	}
}

func makeDualOpAmp(id, part, name, desc string, openCollector bool) essentialEntry {
	comps := []map[string]any{
		sub("U1", "lm741_opamp", 200, 120, map[string]string{"IN+": "IN1+", "IN-": "IN1-", "V+": "V+", "V-": "V-", "OUT": "OUT1"}),
		sub("U2", "lm741_opamp", 200, 260, map[string]string{"IN+": "IN2+", "IN-": "IN2-", "V+": "V+", "V-": "V-", "OUT": "OUT2"}),
	}
	if openCollector {
		comps = append(comps,
			prim("Q1", "bjt_npn", 360, 120, map[string]any{"active": true}),
			prim("Q2", "bjt_npn", 360, 260, map[string]any{"active": true}),
		)
	}
	return essentialEntry{
		pdfSlug: id,
		manifest: &icimport.ICManifest{
			ID: id, PartNumber: part, DisplayName: name, Category: "analog", Description: desc, Visibility: "public_open",
			Schematic: icimport.SchematicSpec{
				Shape: "ic_box",
				Ports: []icimport.ManifestPort{
					p("OUT1", "out", "right", 0, 1), p("IN1-", "in", "left", 0, 2), p("IN1+", "in", "left", 1, 3),
					p("V-", "in", "bottom", 0, 4), p("IN2+", "in", "left", 2, 5), p("IN2-", "in", "left", 3, 6),
					p("OUT2", "out", "right", 1, 7), p("V+", "in", "top", 0, 8),
				},
			},
			Physical: icimport.PhysicalSpec{
				Package: "DIP-8", PinCount: 8,
				PinMap: []icimport.PinMapping{
					pm(1, "OUT1", "OUT1", "output"), pm(2, "IN1-", "IN1-", "input"), pm(3, "IN1+", "IN1+", "input"),
					pm(4, "V-", "V-/GND", "ground"), pm(5, "IN2+", "IN2+", "input"), pm(6, "IN2-", "IN2-", "input"),
					pm(7, "OUT2", "OUT2", "output"), pm(8, "V+", "VCC", "power"),
				},
			},
			Limits:   icimport.LimitsSpec{VccMin: 3, VccMax: 30, MaxPinCurrentMa: 30, MaxPowerMw: 500},
			Internal: icimport.InternalSpec{Components: comps, Wires: []map[string]any{}},
		},
	}
}

func makeQuad2In74HC(id, part, name, gateSlug string) essentialEntry {
	ports := []icimport.ManifestPort{
		p("1A", "in", "left", 0, 1), p("1B", "in", "left", 1, 2), p("1Y", "out", "right", 0, 3),
		p("2A", "in", "left", 2, 4), p("2B", "in", "left", 3, 5), p("2Y", "out", "right", 1, 6),
		p("GND", "inout", "bottom", 0, 7),
		p("3Y", "out", "right", 2, 8), p("3A", "in", "left", 4, 9), p("3B", "in", "left", 5, 10),
		p("4Y", "out", "right", 3, 11), p("4A", "in", "left", 6, 12), p("4B", "in", "left", 7, 13),
		p("VCC", "in", "top", 0, 14),
	}
	pinMap := []icimport.PinMapping{
		pm(1, "1A", "1A", "input"), pm(2, "1B", "1B", "input"), pm(3, "1Y", "1Y", "output"),
		pm(4, "2A", "2A", "input"), pm(5, "2B", "2B", "input"), pm(6, "2Y", "2Y", "output"),
		pm(7, "GND", "GND", "ground"),
		pm(8, "3Y", "3Y", "output"), pm(9, "3A", "3A", "input"), pm(10, "3B", "3B", "input"),
		pm(11, "4Y", "4Y", "output"), pm(12, "4A", "4A", "input"), pm(13, "4B", "4B", "input"),
		pm(14, "VCC", "VCC", "power"),
	}
	comps := []map[string]any{
		sub("U1", gateSlug, 180, 100, map[string]string{"A": "1A", "B": "1B", "Y": "1Y"}),
		sub("U2", gateSlug, 180, 180, map[string]string{"A": "2A", "B": "2B", "Y": "2Y"}),
		sub("U3", gateSlug, 180, 260, map[string]string{"A": "3A", "B": "3B", "Y": "3Y"}),
		sub("U4", gateSlug, 180, 340, map[string]string{"A": "4A", "B": "4B", "Y": "4Y"}),
	}
	return essentialEntry{
		pdfSlug: id,
		manifest: &icimport.ICManifest{
			ID: id, PartNumber: part, DisplayName: name, Category: "digital",
			Description: fmt.Sprintf("DIP-14 quad 2-input %s built from 4x %s subcircuits.", part, gateSlug),
			Visibility: "public_open",
			Schematic: icimport.SchematicSpec{Shape: "ic_box", Ports: ports},
			Physical:  icimport.PhysicalSpec{Package: "DIP-14", PinCount: 14, PinMap: pinMap},
			Limits:    icimport.LimitsSpec{VccMin: 2, VccMax: 6, MaxPinCurrentMa: 25, MaxPowerMw: 500},
			Internal:  icimport.InternalSpec{Components: comps, Wires: []map[string]any{}},
		},
	}
}

func makeRegulator(id, pdfSlug, part, name, desc string, vRef float64) essentialEntry {
	return essentialEntry{
		pdfSlug: pdfSlug,
		manifest: &icimport.ICManifest{
			ID: id, PartNumber: part, DisplayName: name, Category: "power", Description: desc, Visibility: "public_open",
			Schematic: icimport.SchematicSpec{
				Shape: "ic_box",
				Ports: []icimport.ManifestPort{
					p("IN", "in", "left", 0, 1), p("ADJ_GND", "inout", "bottom", 0, 2), p("OUT", "out", "right", 0, 3),
				},
			},
			Physical: icimport.PhysicalSpec{
				Package: "TO-220", PinCount: 3,
				PinMap: []icimport.PinMapping{
					pm(1, "IN", "IN", "power"), pm(2, "ADJ_GND", "GND/ADJ", "ground"), pm(3, "OUT", "OUT", "output"),
				},
			},
			Limits: icimport.LimitsSpec{VccMin: 7, VccMax: 35, MaxPinCurrentMa: 1500, MaxPowerMw: 15000},
			Internal: icimport.InternalSpec{
				Components: []map[string]any{
					prim("DZ1", "zener_diode", 140, 220, map[string]any{"vz": vRef}),
					sub("EA1", "lm741_opamp", 260, 160, map[string]string{"IN+": "V_REF", "IN-": "V_FB", "V+": "IN", "V-": "ADJ_GND", "OUT": "V_DRV"}),
					prim("Q_PASS", "bjt_npn", 400, 120, map[string]any{"active": true}),
					prim("R_FB1", "resistor", 400, 220, map[string]any{"resistance": 1000.0}),
					prim("R_FB2", "resistor", 400, 300, map[string]any{"resistance": 2200.0}),
				},
				Wires: []map[string]any{},
			},
		},
	}
}

func buildEssentialCatalog() []essentialEntry {
	// Hex Inverter SN74HC04
	hc04 := essentialEntry{
		pdfSlug: "sn74hc04",
		manifest: &icimport.ICManifest{
			ID: "sn74hc04", PartNumber: "SN74HC04", DisplayName: "SN74HC04 Hex Inverter", Category: "digital",
			Description: "DIP-14 hex inverter built from 6x CMOS NOT subcircuits.", Visibility: "public_open",
			Schematic: icimport.SchematicSpec{
				Shape: "ic_box",
				Ports: []icimport.ManifestPort{
					p("1A", "in", "left", 0, 1), p("1Y", "out", "right", 0, 2),
					p("2A", "in", "left", 1, 3), p("2Y", "out", "right", 1, 4),
					p("3A", "in", "left", 2, 5), p("3Y", "out", "right", 2, 6),
					p("GND", "inout", "bottom", 0, 7),
					p("4Y", "out", "right", 3, 8), p("4A", "in", "left", 3, 9),
					p("5Y", "out", "right", 4, 10), p("5A", "in", "left", 4, 11),
					p("6Y", "out", "right", 5, 12), p("6A", "in", "left", 5, 13),
					p("VCC", "in", "top", 0, 14),
				},
			},
			Physical: icimport.PhysicalSpec{
				Package: "DIP-14", PinCount: 14,
				PinMap: []icimport.PinMapping{
					pm(1, "1A", "1A", "input"), pm(2, "1Y", "1Y", "output"),
					pm(3, "2A", "2A", "input"), pm(4, "2Y", "2Y", "output"),
					pm(5, "3A", "3A", "input"), pm(6, "3Y", "3Y", "output"),
					pm(7, "GND", "GND", "ground"),
					pm(8, "4Y", "4Y", "output"), pm(9, "4A", "4A", "input"),
					pm(10, "5Y", "5Y", "output"), pm(11, "5A", "5A", "input"),
					pm(12, "6Y", "6Y", "output"), pm(13, "6A", "6A", "input"),
					pm(14, "VCC", "VCC", "power"),
				},
			},
			Limits: icimport.LimitsSpec{VccMin: 2, VccMax: 6, MaxPinCurrentMa: 25, MaxPowerMw: 500},
			Internal: icimport.InternalSpec{
				Components: []map[string]any{
					sub("U1", "cmos_not", 180, 80, map[string]string{"A": "1A", "Y": "1Y"}),
					sub("U2", "cmos_not", 180, 140, map[string]string{"A": "2A", "Y": "2Y"}),
					sub("U3", "cmos_not", 180, 200, map[string]string{"A": "3A", "Y": "3Y"}),
					sub("U4", "cmos_not", 340, 80, map[string]string{"A": "4A", "Y": "4Y"}),
					sub("U5", "cmos_not", 340, 140, map[string]string{"A": "5A", "Y": "5Y"}),
					sub("U6", "cmos_not", 340, 200, map[string]string{"A": "6A", "Y": "6Y"}),
				},
				Wires: []map[string]any{},
			},
		},
	}

	// ULN2003A 7-channel Darlington transistor array (DIP-16)
	ulnComps := make([]map[string]any, 0, 28)
	ulnPorts := make([]icimport.ManifestPort, 0, 16)
	ulnPins := make([]icimport.PinMapping, 0, 16)
	for i := 0; i < 7; i++ {
		y := 80 + i*60
		inN := fmt.Sprintf("IN%d", i+1)
		outN := fmt.Sprintf("OUT%d", i+1)
		ulnPorts = append(ulnPorts, p(inN, "in", "left", i, i+1), p(outN, "out", "right", i, 16-i))
		ulnPins = append(ulnPins, pm(i+1, inN, inN, "input"), pm(16-i, outN, outN, "output"))
		ulnComps = append(ulnComps,
			prim(fmt.Sprintf("R_B%d", i+1), "resistor", 140, y, map[string]any{"resistance": 2700.0}),
			prim(fmt.Sprintf("Q1_%d", i+1), "bjt_npn", 240, y, map[string]any{"active": true}),
			prim(fmt.Sprintf("Q2_%d", i+1), "bjt_npn", 340, y, map[string]any{"active": true}),
			prim(fmt.Sprintf("D_F%d", i+1), "diode", 440, y, map[string]any{"vf": 0.7}),
		)
	}
	ulnPorts = append(ulnPorts, p("GND", "inout", "bottom", 0, 8), p("COM", "inout", "top", 0, 9))
	ulnPins = append(ulnPins, pm(8, "GND", "E/GND", "ground"), pm(9, "COM", "COM", "power"))
	uln2003 := essentialEntry{
		pdfSlug: "uln2003a",
		manifest: &icimport.ICManifest{
			ID: "uln2003a", PartNumber: "ULN2003A", DisplayName: "ULN2003A Darlington Array", Category: "power",
			Description: "DIP-16 7-channel Darlington sink driver (2.7kΩ + 2x NPN + flyback diode to COM pin 9).", Visibility: "public_open",
			Schematic: icimport.SchematicSpec{Shape: "ic_box", Ports: ulnPorts},
			Physical:  icimport.PhysicalSpec{Package: "DIP-16", PinCount: 16, PinMap: ulnPins},
			Limits:    icimport.LimitsSpec{VccMin: 5, VccMax: 50, MaxPinCurrentMa: 500, MaxPowerMw: 2000},
			Internal:  icimport.InternalSpec{Components: ulnComps, Wires: []map[string]any{}},
		},
	}

	// NE555 Precision Timer (DIP-8)
	ne555 := essentialEntry{
		pdfSlug: "ne555",
		manifest: &icimport.ICManifest{
			ID: "ne555", PartNumber: "NE555", DisplayName: "NE555 Precision Timer", Category: "analog",
			Description: "DIP-8 NE555 timer (3x 5kΩ divider + 2x LM741 comparators + SR Latch + NPN discharge).", Visibility: "public_open",
			Schematic: icimport.SchematicSpec{
				Shape: "ic_box",
				Ports: []icimport.ManifestPort{
					p("GND", "inout", "bottom", 0, 1), p("TRIG", "in", "left", 0, 2),
					p("OUT", "out", "right", 0, 3), p("RST_n", "in", "top", 0, 4),
					p("CV", "inout", "left", 1, 5), p("THRS", "in", "left", 2, 6),
					p("DISCH", "inout", "right", 1, 7), p("VCC", "in", "top", 1, 8),
				},
			},
			Physical: icimport.PhysicalSpec{
				Package: "DIP-8", PinCount: 8,
				PinMap: []icimport.PinMapping{
					pm(1, "GND", "GND", "ground"), pm(2, "TRIG", "TRIG", "input"),
					pm(3, "OUT", "OUT", "output"), pm(4, "RST_n", "RESET", "input"),
					pm(5, "CV", "CONT", "input"), pm(6, "THRS", "THRES", "input"),
					pm(7, "DISCH", "DISCH", "output"), pm(8, "VCC", "VCC", "power"),
				},
			},
			Limits: icimport.LimitsSpec{VccMin: 4.5, VccMax: 16, MaxPinCurrentMa: 200, MaxPowerMw: 600},
			Internal: icimport.InternalSpec{
				Components: []map[string]any{
					prim("R1", "resistor", 140, 100, map[string]any{"resistance": 5000.0}),
					prim("R2", "resistor", 140, 180, map[string]any{"resistance": 5000.0}),
					prim("R3", "resistor", 140, 260, map[string]any{"resistance": 5000.0}),
					sub("CMP1", "lm741_opamp", 280, 120, map[string]string{"IN+": "THRS", "IN-": "V_2_3", "V+": "VCC", "V-": "GND", "OUT": "N_R"}),
					sub("CMP2", "lm741_opamp", 280, 240, map[string]string{"IN+": "V_1_3", "IN-": "TRIG", "V+": "VCC", "V-": "GND", "OUT": "N_S"}),
					sub("FF1", "sr_latch_nor", 420, 180, map[string]string{"S": "N_S", "R": "N_R", "Q": "N_Q", "Q_bar": "N_QB"}),
					sub("BUF1", "cmos_not", 540, 180, map[string]string{"A": "N_QB", "Y": "OUT"}),
					prim("Q_DIS", "bjt_npn", 540, 280, map[string]any{"active": false}),
				},
				Wires: []map[string]any{},
			},
		},
	}

	// Sequential & MSI helper for DIP-14 / DIP-16
	makeSeq := func(id, part, name, desc, pkg string, pinCount int, ports []icimport.ManifestPort, pinMap []icimport.PinMapping, comps []map[string]any) essentialEntry {
		return essentialEntry{
			pdfSlug: id,
			manifest: &icimport.ICManifest{
				ID: id, PartNumber: part, DisplayName: name, Category: "sequential", Description: desc, Visibility: "public_open",
				Schematic: icimport.SchematicSpec{Shape: "ic_box", Ports: ports},
				Physical:  icimport.PhysicalSpec{Package: pkg, PinCount: pinCount, PinMap: pinMap},
				Limits:    icimport.LimitsSpec{VccMin: 2, VccMax: 6, MaxPinCurrentMa: 25, MaxPowerMw: 500},
				Internal:  icimport.InternalSpec{Components: comps, Wires: []map[string]any{}},
			},
		}
	}

	sn74hc74 := makeSeq("sn74hc74", "SN74HC74", "SN74HC74 Dual D Flip-Flop", "DIP-14 dual positive-edge D flip-flop built from D Latch subcircuits.", "DIP-14", 14,
		[]icimport.ManifestPort{
			p("1CLR_n", "in", "bottom", 0, 1), p("1D", "in", "left", 0, 2), p("1CLK", "in", "left", 1, 3), p("1PRE_n", "in", "top", 0, 4),
			p("1Q", "out", "right", 0, 5), p("1Q_n", "out", "right", 1, 6), p("GND", "inout", "bottom", 1, 7),
			p("2Q_n", "out", "right", 2, 8), p("2Q", "out", "right", 3, 9), p("2PRE_n", "in", "top", 1, 10),
			p("2CLK", "in", "left", 2, 11), p("2D", "in", "left", 3, 12), p("2CLR_n", "in", "bottom", 2, 13), p("VCC", "in", "top", 2, 14),
		},
		[]icimport.PinMapping{
			pm(1, "1CLR_n", "1CLR_n", "input"), pm(2, "1D", "1D", "input"), pm(3, "1CLK", "1CLK", "input"), pm(4, "1PRE_n", "1PRE_n", "input"),
			pm(5, "1Q", "1Q", "output"), pm(6, "1Q_n", "1Q_n", "output"), pm(7, "GND", "GND", "ground"),
			pm(8, "2Q_n", "2Q_n", "output"), pm(9, "2Q", "2Q", "output"), pm(10, "2PRE_n", "2PRE_n", "input"),
			pm(11, "2CLK", "2CLK", "input"), pm(12, "2D", "2D", "input"), pm(13, "2CLR_n", "2CLR_n", "input"), pm(14, "VCC", "VCC", "power"),
		},
		[]map[string]any{
			sub("FF1_M", "d_latch", 180, 120, map[string]string{"D": "1D", "EN": "1CLK", "Q": "M1"}),
			sub("FF1_S", "d_latch", 320, 120, map[string]string{"D": "M1", "EN": "1CLK", "Q": "1Q", "Q_bar": "1Q_n"}),
			sub("FF2_M", "d_latch", 180, 240, map[string]string{"D": "2D", "EN": "2CLK", "Q": "M2"}),
			sub("FF2_S", "d_latch", 320, 240, map[string]string{"D": "M2", "EN": "2CLK", "Q": "2Q", "Q_bar": "2Q_n"}),
		},
	)

	sn74hc138 := makeSeq("sn74hc138", "SN74HC138", "SN74HC138 3-to-8 Decoder", "DIP-16 3-to-8 active-low decoder built from 2x 2-to-4 decoders & CMOS gates.", "DIP-16", 16,
		[]icimport.ManifestPort{
			p("A", "in", "left", 0, 1), p("B", "in", "left", 1, 2), p("C", "in", "left", 2, 3),
			p("G2A_n", "in", "left", 3, 4), p("G2B_n", "in", "left", 4, 5), p("G1", "in", "left", 5, 6),
			p("Y7_n", "out", "right", 7, 7), p("GND", "inout", "bottom", 0, 8),
			p("Y6_n", "out", "right", 6, 9), p("Y5_n", "out", "right", 5, 10), p("Y4_n", "out", "right", 4, 11),
			p("Y3_n", "out", "right", 3, 12), p("Y2_n", "out", "right", 2, 13), p("Y1_n", "out", "right", 1, 14),
			p("Y0_n", "out", "right", 0, 15), p("VCC", "in", "top", 0, 16),
		},
		[]icimport.PinMapping{
			pm(1, "A", "A", "input"), pm(2, "B", "B", "input"), pm(3, "C", "C", "input"),
			pm(4, "G2A_n", "G2A_n", "input"), pm(5, "G2B_n", "G2B_n", "input"), pm(6, "G1", "G1", "input"),
			pm(7, "Y7_n", "Y7_n", "output"), pm(8, "GND", "GND", "ground"),
			pm(9, "Y6_n", "Y6_n", "output"), pm(10, "Y5_n", "Y5_n", "output"), pm(11, "Y4_n", "Y4_n", "output"),
			pm(12, "Y3_n", "Y3_n", "output"), pm(13, "Y2_n", "Y2_n", "output"), pm(14, "Y1_n", "Y1_n", "output"),
			pm(15, "Y0_n", "Y0_n", "output"), pm(16, "VCC", "VCC", "power"),
		},
		[]map[string]any{
			sub("DEC_LO", "decoder_2to4", 200, 120, map[string]string{"A0": "A", "A1": "B"}),
			sub("DEC_HI", "decoder_2to4", 200, 260, map[string]string{"A0": "A", "A1": "B"}),
			sub("INV_C", "cmos_not", 120, 200, map[string]string{"A": "C"}),
		},
	)

	sn74hc151 := makeSeq("sn74hc151", "SN74HC151", "SN74HC151 8-to-1 Multiplexer", "DIP-16 8-to-1 multiplexer tree built from 2:1 mux subcircuits.", "DIP-16", 16,
		[]icimport.ManifestPort{
			p("D3", "in", "left", 3, 1), p("D2", "in", "left", 2, 2), p("D1", "in", "left", 1, 3), p("D0", "in", "left", 0, 4),
			p("Y", "out", "right", 0, 5), p("W", "out", "right", 1, 6), p("G_n", "in", "bottom", 0, 7), p("GND", "inout", "bottom", 1, 8),
			p("C", "in", "left", 10, 9), p("B", "in", "left", 9, 10), p("A", "in", "left", 8, 11),
			p("D7", "in", "left", 7, 12), p("D6", "in", "left", 6, 13), p("D5", "in", "left", 5, 14), p("D4", "in", "left", 4, 15), p("VCC", "in", "top", 0, 16),
		},
		[]icimport.PinMapping{
			pm(1, "D3", "D3", "input"), pm(2, "D2", "D2", "input"), pm(3, "D1", "D1", "input"), pm(4, "D0", "D0", "input"),
			pm(5, "Y", "Y", "output"), pm(6, "W", "W", "output"), pm(7, "G_n", "G_n", "input"), pm(8, "GND", "GND", "ground"),
			pm(9, "C", "C", "input"), pm(10, "B", "B", "input"), pm(11, "A", "A", "input"),
			pm(12, "D7", "D7", "input"), pm(13, "D6", "D6", "input"), pm(14, "D5", "D5", "input"), pm(15, "D4", "D4", "input"), pm(16, "VCC", "VCC", "power"),
		},
		[]map[string]any{
			sub("M0", "mux_2to1", 160, 80, map[string]string{"D0": "D0", "D1": "D1", "SEL": "A"}),
			sub("M1", "mux_2to1", 160, 160, map[string]string{"D0": "D2", "D1": "D3", "SEL": "A"}),
			sub("M2", "mux_2to1", 160, 240, map[string]string{"D0": "D4", "D1": "D5", "SEL": "A"}),
			sub("M3", "mux_2to1", 160, 320, map[string]string{"D0": "D6", "D1": "D7", "SEL": "A"}),
			sub("M4", "mux_2to1", 300, 120, map[string]string{"SEL": "B"}),
			sub("M5", "mux_2to1", 300, 280, map[string]string{"SEL": "B"}),
			sub("M6", "mux_2to1", 440, 200, map[string]string{"SEL": "C", "Y": "Y"}),
			sub("INV_W", "cmos_not", 540, 240, map[string]string{"A": "Y", "Y": "W"}),
		},
	)

	sn74hc595 := makeSeq("sn74hc595", "SN74HC595", "SN74HC595 8-Bit Shift Register", "DIP-16 8-bit SIPO shift register with storage latch.", "DIP-16", 16,
		[]icimport.ManifestPort{
			p("QB", "out", "right", 1, 1), p("QC", "out", "right", 2, 2), p("QD", "out", "right", 3, 3), p("QE", "out", "right", 4, 4),
			p("QF", "out", "right", 5, 5), p("QG", "out", "right", 6, 6), p("QH", "out", "right", 7, 7), p("GND", "inout", "bottom", 0, 8),
			p("QHS", "out", "right", 8, 9), p("SRCLR_n", "in", "bottom", 1, 10), p("SRCLK", "in", "left", 1, 11), p("RCLK", "in", "left", 2, 12),
			p("OE_n", "in", "bottom", 2, 13), p("SER", "in", "left", 0, 14), p("QA", "out", "right", 0, 15), p("VCC", "in", "top", 0, 16),
		},
		[]icimport.PinMapping{
			pm(1, "QB", "QB", "output"), pm(2, "QC", "QC", "output"), pm(3, "QD", "QD", "output"), pm(4, "QE", "QE", "output"),
			pm(5, "QF", "QF", "output"), pm(6, "QG", "QG", "output"), pm(7, "QH", "QH", "output"), pm(8, "GND", "GND", "ground"),
			pm(9, "QHS", "QH'", "output"), pm(10, "SRCLR_n", "SRCLR_n", "input"), pm(11, "SRCLK", "SRCLK", "input"), pm(12, "RCLK", "RCLK", "input"),
			pm(13, "OE_n", "OE_n", "input"), pm(14, "SER", "SER", "input"), pm(15, "QA", "QA", "output"), pm(16, "VCC", "VCC", "power"),
		},
		[]map[string]any{
			sub("SR0", "d_latch", 160, 80, map[string]string{"D": "SER", "EN": "SRCLK"}),
			sub("SR1", "d_latch", 160, 140, map[string]string{"EN": "SRCLK"}),
			sub("SR2", "d_latch", 160, 200, map[string]string{"EN": "SRCLK"}),
			sub("SR3", "d_latch", 160, 260, map[string]string{"EN": "SRCLK"}),
			sub("OUT0", "d_latch", 320, 80, map[string]string{"EN": "RCLK", "Q": "QA"}),
			sub("OUT1", "d_latch", 320, 140, map[string]string{"EN": "RCLK", "Q": "QB"}),
			sub("OUT2", "d_latch", 320, 200, map[string]string{"EN": "RCLK", "Q": "QC"}),
			sub("OUT3", "d_latch", 320, 260, map[string]string{"EN": "RCLK", "Q": "QD"}),
		},
	)

	cd4017b := makeSeq("cd4017b", "CD4017B", "CD4017B Decade Counter", "DIP-16 Johnson 5-stage decade counter/divider with 10 decoded outputs.", "DIP-16", 16,
		[]icimport.ManifestPort{
			p("Q5", "out", "right", 5, 1), p("Q1", "out", "right", 1, 2), p("Q0", "out", "right", 0, 3), p("Q2", "out", "right", 2, 4),
			p("Q6", "out", "right", 6, 5), p("Q7", "out", "right", 7, 6), p("Q3", "out", "right", 3, 7), p("VSS", "inout", "bottom", 0, 8),
			p("Q8", "out", "right", 8, 9), p("Q4", "out", "right", 4, 10), p("Q9", "out", "right", 9, 11), p("CO", "out", "right", 10, 12),
			p("CLKEN", "in", "left", 1, 13), p("CLK", "in", "left", 0, 14), p("RST", "in", "bottom", 1, 15), p("VDD", "in", "top", 0, 16),
		},
		[]icimport.PinMapping{
			pm(1, "Q5", "Q5", "output"), pm(2, "Q1", "Q1", "output"), pm(3, "Q0", "Q0", "output"), pm(4, "Q2", "Q2", "output"),
			pm(5, "Q6", "Q6", "output"), pm(6, "Q7", "Q7", "output"), pm(7, "Q3", "Q3", "output"), pm(8, "VSS", "VSS", "ground"),
			pm(9, "Q8", "Q8", "output"), pm(10, "Q4", "Q4", "output"), pm(11, "Q9", "Q9", "output"), pm(12, "CO", "CARRY_OUT", "output"),
			pm(13, "CLKEN", "CLK_INHIBIT", "input"), pm(14, "CLK", "CLK", "input"), pm(15, "RST", "RESET", "input"), pm(16, "VDD", "VDD", "power"),
		},
		[]map[string]any{
			sub("JFF0", "d_latch", 160, 80, map[string]string{"EN": "CLK"}),
			sub("JFF1", "d_latch", 280, 80, map[string]string{"EN": "CLK"}),
			sub("JFF2", "d_latch", 400, 80, map[string]string{"EN": "CLK"}),
			sub("JFF3", "d_latch", 520, 80, map[string]string{"EN": "CLK"}),
			sub("JFF4", "d_latch", 640, 80, map[string]string{"EN": "CLK"}),
		},
	)

	l293d := makeSeq("l293d", "L293D", "L293D Quadruple Half-H Driver", "DIP-16 dual H-bridge motor driver built from NPN/PNP push-pull stages and flyback diodes.", "DIP-16", 16,
		[]icimport.ManifestPort{
			p("EN12", "in", "left", 0, 1), p("1A", "in", "left", 1, 2), p("1Y", "out", "right", 0, 3), p("GND1", "inout", "bottom", 0, 4),
			p("GND2", "inout", "bottom", 1, 5), p("2Y", "out", "right", 1, 6), p("2A", "in", "left", 2, 7), p("VCC2", "in", "top", 1, 8),
			p("EN34", "in", "left", 3, 9), p("3A", "in", "left", 4, 10), p("3Y", "out", "right", 2, 11), p("GND3", "inout", "bottom", 2, 12),
			p("GND4", "inout", "bottom", 3, 13), p("4Y", "out", "right", 3, 14), p("4A", "in", "left", 5, 15), p("VCC1", "in", "top", 0, 16),
		},
		[]icimport.PinMapping{
			pm(1, "EN12", "1,2EN", "input"), pm(2, "1A", "1A", "input"), pm(3, "1Y", "1Y", "output"), pm(4, "GND1", "GND", "ground"),
			pm(5, "GND2", "GND", "ground"), pm(6, "2Y", "2Y", "output"), pm(7, "2A", "2A", "input"), pm(8, "VCC2", "VCC2", "power"),
			pm(9, "EN34", "3,4EN", "input"), pm(10, "3A", "3A", "input"), pm(11, "3Y", "3Y", "output"), pm(12, "GND3", "GND", "ground"),
			pm(13, "GND4", "GND", "ground"), pm(14, "4Y", "4Y", "output"), pm(15, "4A", "4A", "input"), pm(16, "VCC1", "VCC1", "power"),
		},
		[]map[string]any{
			prim("Q1H", "bjt_pnp", 180, 100, map[string]any{"active": true}),
			prim("Q1L", "bjt_npn", 180, 180, map[string]any{"active": true}),
			prim("D1", "diode", 260, 140, map[string]any{"vf": 0.7}),
			prim("Q2H", "bjt_pnp", 360, 100, map[string]any{"active": true}),
			prim("Q2L", "bjt_npn", 360, 180, map[string]any{"active": true}),
			prim("D2", "diode", 440, 140, map[string]any{"vf": 0.7}),
		},
	)
	l293d.manifest.Category = "power"

	return []essentialEntry{
		ne555,
		makeDualOpAmp("lm358", "LM358", "LM358 Dual Op-Amp", "DIP-8 dual operational amplifier (2x LM741 core sharing V+ pin 8 & V- pin 4).", false),
		makeDualOpAmp("tl072", "TL072", "TL072 Dual JFET Op-Amp", "DIP-8 low-noise dual op-amp (2x LM741 core sharing V+ pin 8 & V- pin 4).", false),
		makeDualOpAmp("lm393", "LM393", "LM393 Dual Comparator", "DIP-8 dual open-collector comparator (2x LM741 + NPN pull-down).", true),
		makeRegulator("lm7805", "lm340", "LM7805", "LM7805 5V Linear Regulator", "TO-220 fixed 5V regulator (Zener ref + error op-amp + NPN pass + feedback).", 5.0),
		makeRegulator("lm317", "lm317", "LM317", "LM317 Adjustable Regulator", "TO-220 adjustable linear regulator (1.25V ref + error op-amp + NPN pass).", 1.25),
		makeQuad2In74HC("sn74hc00", "SN74HC00", "SN74HC00 Quad NAND", "cmos_nand"),
		makeQuad2In74HC("sn74hc02", "SN74HC02", "SN74HC02 Quad NOR", "cmos_nor"),
		hc04,
		makeQuad2In74HC("sn74hc08", "SN74HC08", "SN74HC08 Quad AND", "and_gate"),
		makeQuad2In74HC("sn74hc32", "SN74HC32", "SN74HC32 Quad OR", "or_gate"),
		makeQuad2In74HC("sn74hc86", "SN74HC86", "SN74HC86 Quad XOR", "xor_gate"),
		uln2003,
		sn74hc74,
		sn74hc138,
		sn74hc151,
		sn74hc595,
		cd4017b,
		l293d,
	}
}

func fatal(format string, args ...any) {
	fmt.Fprintf(os.Stderr, "ERROR: "+format+"\n", args...)
	os.Exit(1)
}
