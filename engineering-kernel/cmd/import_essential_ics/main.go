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
	part     string
	comps    int
	wires    int
	physical string
	solver   string
	verified string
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

		_ = pdfStatus
		// Strict schema & pinMap validation.
		if err := icimport.ValidateManifest(e.manifest, known); err != nil {
			hasFailure = true
			rows = append(rows, batchRow{e.manifest.PartNumber, len(e.manifest.Internal.Components), len(e.manifest.Internal.Wires), e.manifest.Physical.Package, "FAIL", "false (INVALID: " + err.Error() + ")"})
			continue
		}

		// Verify internal components & wires are non-empty and pass strict connectivity + solver check.
		if len(e.manifest.Internal.Components) == 0 || len(e.manifest.Internal.Wires) == 0 {
			rows = append(rows, batchRow{e.manifest.PartNumber, len(e.manifest.Internal.Components), len(e.manifest.Internal.Wires), e.manifest.Physical.Package, "SKIP", "false (UNWIRED)"})
			continue
		}
		apiPorts := toAPIPorts(e.manifest.Schematic.Ports)
		compBytes, _ := json.Marshal(e.manifest.Internal.Components)
		wireBytes, _ := json.Marshal(e.manifest.Internal.Wires)
		schBytes, _ := json.Marshal(e.manifest.Schematic)
		physBytes, _ := json.Marshal(e.manifest.Physical)
		limBytes, _ := json.Marshal(e.manifest.Limits)
		internal := api.CustomICInternal{Components: compBytes, Wires: wireBytes}
		connErr := api.ValidateInternalConnectivity(internal, apiPorts)
		if connErr != nil {
			hasFailure = true
			rows = append(rows, batchRow{e.manifest.PartNumber, len(e.manifest.Internal.Components), len(e.manifest.Internal.Wires), e.manifest.Physical.Package, "FAIL", "false (" + connErr.Error() + ")"})
			continue
		}
		verified, solverErr := api.RunSolverSanityCheckDetailed(ctx, internal, apiPorts)
		solverStr := "PASS"
		if !verified {
			solverStr = "FAIL"
			hasFailure = true
			rows = append(rows, batchRow{e.manifest.PartNumber, len(e.manifest.Internal.Components), len(e.manifest.Internal.Wires), e.manifest.Physical.Package, solverStr, "false (SOLVER_REJECTED: " + solverErr.Error() + ")"})
			continue
		}

		if !doPublish {
			rows = append(rows, batchRow{e.manifest.PartNumber, len(e.manifest.Internal.Components), len(e.manifest.Internal.Wires), e.manifest.Physical.Package, solverStr, "true (DRY_RUN)"})
			continue
		}

		req := api.PublishCustomICRequest{
			Slug:        e.manifest.ID,
			DisplayName: e.manifest.DisplayName,
			Category:    e.manifest.Category,
			Description: e.manifest.Description,
			PartNumber:  e.manifest.PartNumber,
			Schematic:   schBytes,
			Physical:    physBytes,
			Limits:      limBytes,
			Visibility:  e.manifest.Visibility,
			AuthorName:  officialAuthorName,
			Ports:       apiPorts,
			Internal:    internal,
		}
		existingID, found, err := store.FindByAuthorAndSlug(ctx, officialAuthorID, req.Slug)
		if err == nil && !found {
			existingID, found, err = store.FindByAuthorAndName(ctx, officialAuthorID, req.DisplayName)
		}
		if err != nil {
			hasFailure = true
			rows = append(rows, batchRow{e.manifest.PartNumber, len(e.manifest.Internal.Components), len(e.manifest.Internal.Wires), e.manifest.Physical.Package, solverStr, "false (DB_ERR)"})
			continue
		}
		if found && !*force {
			rows = append(rows, batchRow{e.manifest.PartNumber, len(e.manifest.Internal.Components), len(e.manifest.Internal.Wires), e.manifest.Physical.Package, solverStr, "true (SKIPPED)"})
			continue
		}
		if found && *force {
			if _, err := store.OverwriteVersion1(ctx, existingID, req, verified); err != nil {
				hasFailure = true
				rows = append(rows, batchRow{e.manifest.PartNumber, len(e.manifest.Internal.Components), len(e.manifest.Internal.Wires), e.manifest.Physical.Package, solverStr, "false (UPDATE_ERR)"})
				continue
			}
			rows = append(rows, batchRow{e.manifest.PartNumber, len(e.manifest.Internal.Components), len(e.manifest.Internal.Wires), e.manifest.Physical.Package, solverStr, "true (UPDATED)"})
			continue
		}
		if _, err := store.PublishIC(ctx, officialAuthorID, officialAuthorName, req); err != nil {
			hasFailure = true
			rows = append(rows, batchRow{e.manifest.PartNumber, len(e.manifest.Internal.Components), len(e.manifest.Internal.Wires), e.manifest.Physical.Package, solverStr, "false (PUBLISH_ERR)"})
			continue
		}
		rows = append(rows, batchRow{e.manifest.PartNumber, len(e.manifest.Internal.Components), len(e.manifest.Internal.Wires), e.manifest.Physical.Package, solverStr, "true (PUBLISHED)"})
	}

	modeLabel := "DRY-RUN"
	if doPublish {
		modeLabel = "PUBLISH"
	}
	fmt.Printf("\nSSVISIONLAB Essential IC Batch Importer (%s)\n", modeLabel)
	fmt.Println(strings.Repeat("-", 88))
	tw := tabwriter.NewWriter(os.Stdout, 0, 0, 3, ' ', 0)
	fmt.Fprintln(tw, "PART\tCOMPS\tWIRES\tPHYSICAL\tSOLVER\tVERIFIED")
	for _, r := range rows {
		fmt.Fprintf(tw, "%s\t%d\t%d\t%s\t%s\t%s\n", r.part, r.comps, r.wires, r.physical, r.solver, r.verified)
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

func portComp(name, dir, side string, order, x, y int) map[string]any {
	return map[string]any{
		"id": "p_" + name, "definitionId": "port", "type": "port", "name": name,
		"x": x, "y": y, "rotation": 0,
		"properties": map[string]any{"name": name, "label": name, "direction": dir, "side": side, "order": order},
	}
}
func ew(id, from, fromPin, to, toPin string) map[string]any {
	return map[string]any{
		"id": id, "from": from, "fromPin": fromPin, "to": to, "toPin": toPin,
		"startComponentId": from, "startPin": fromPin, "endComponentId": to, "endPin": toPin,
	}
}
func addPortsForManifest(ports []icimport.ManifestPort) []map[string]any {
	out := make([]map[string]any, 0, len(ports))
	l, r, t, b := 0, 0, 0, 0
	for _, pt := range ports {
		x, y := 60, 80
		switch strings.ToLower(pt.Side) {
		case "left":
			x, y = 60, 80+l*40
			l++
		case "right":
			x, y = 620, 80+r*40
			r++
		case "top":
			x, y = 220+t*80, 40
			t++
		case "bottom":
			x, y = 220+b*80, 420
			b++
		}
		out = append(out, portComp(pt.Name, pt.Direction, pt.Side, pt.Order, x, y))
	}
	return out
}

func makeDualOpAmp(id, part, name, desc string, openCollector bool) essentialEntry {
	ports := []icimport.ManifestPort{
		p("OUT1", "out", "right", 0, 1), p("IN1-", "in", "left", 0, 2), p("IN1+", "in", "left", 1, 3),
		p("V-", "in", "bottom", 0, 4), p("IN2+", "in", "left", 2, 5), p("IN2-", "in", "left", 3, 6),
		p("OUT2", "out", "right", 1, 7), p("V+", "in", "top", 0, 8),
	}
	comps := addPortsForManifest(ports)
	comps = append(comps,
		sub("U1", "lm741_opamp", 240, 120, map[string]string{"IN+": "IN1+", "IN-": "IN1-", "V+": "V+", "V-": "V-", "OUT": "OUT1"}),
		sub("U2", "lm741_opamp", 240, 280, map[string]string{"IN+": "IN2+", "IN-": "IN2-", "V+": "V+", "V-": "V-", "OUT": "OUT2"}),
	)
	wires := []map[string]any{
		ew("w1_inp", "p_IN1+", "1", "U1", "IN+"),
		ew("w1_inm", "p_IN1-", "1", "U1", "IN-"),
		ew("w1_vp", "p_V+", "1", "U1", "V+"),
		ew("w1_vm", "p_V-", "1", "U1", "V-"),
		ew("w2_inp", "p_IN2+", "1", "U2", "IN+"),
		ew("w2_inm", "p_IN2-", "1", "U2", "IN-"),
		ew("w2_vp", "p_V+", "1", "U2", "V+"),
		ew("w2_vm", "p_V-", "1", "U2", "V-"),
	}
	if openCollector {
		comps = append(comps,
			prim("Q1", "bjt_npn", 420, 120, map[string]any{"active": true}),
			prim("Q2", "bjt_npn", 420, 280, map[string]any{"active": true}),
		)
		wires = append(wires,
			ew("w1_drv", "U1", "OUT", "Q1", "B"),
			ew("w1_out", "Q1", "C", "p_OUT1", "1"),
			ew("w1_em", "Q1", "E", "p_V-", "1"),
			ew("w2_drv", "U2", "OUT", "Q2", "B"),
			ew("w2_out", "Q2", "C", "p_OUT2", "1"),
			ew("w2_em", "Q2", "E", "p_V-", "1"),
		)
	} else {
		wires = append(wires,
			ew("w1_out", "U1", "OUT", "p_OUT1", "1"),
			ew("w2_out", "U2", "OUT", "p_OUT2", "1"),
		)
	}
	return essentialEntry{
		pdfSlug: id,
		manifest: &icimport.ICManifest{
			ID: id, PartNumber: part, DisplayName: name, Category: "analog", Description: desc, Visibility: "public_open",
			Schematic: icimport.SchematicSpec{
				Shape: "ic_box",
				Ports: ports,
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
			Internal: icimport.InternalSpec{Components: comps, Wires: wires},
		},
	}
}

func makeQuad2In74HC(id, part, name, gateSlug string) essentialEntry {
	is7402 := id == "sn74hc02"
	var ports []icimport.ManifestPort
	var pinMap []icimport.PinMapping
	if is7402 {
		ports = []icimport.ManifestPort{
			p("1Y", "out", "right", 0, 1), p("1A", "in", "left", 0, 2), p("1B", "in", "left", 1, 3),
			p("2Y", "out", "right", 1, 4), p("2A", "in", "left", 2, 5), p("2B", "in", "left", 3, 6),
			p("GND", "inout", "bottom", 0, 7),
			p("3A", "in", "left", 4, 8), p("3B", "in", "left", 5, 9), p("3Y", "out", "right", 2, 10),
			p("4A", "in", "left", 6, 11), p("4B", "in", "left", 7, 12), p("4Y", "out", "right", 3, 13),
			p("VCC", "in", "top", 0, 14),
		}
		pinMap = []icimport.PinMapping{
			pm(1, "1Y", "1Y", "output"), pm(2, "1A", "1A", "input"), pm(3, "1B", "1B", "input"),
			pm(4, "2Y", "2Y", "output"), pm(5, "2A", "2A", "input"), pm(6, "2B", "2B", "input"),
			pm(7, "GND", "GND", "ground"),
			pm(8, "3A", "3A", "input"), pm(9, "3B", "3B", "input"), pm(10, "3Y", "3Y", "output"),
			pm(11, "4A", "4A", "input"), pm(12, "4B", "4B", "input"), pm(13, "4Y", "4Y", "output"),
			pm(14, "VCC", "VCC", "power"),
		}
	} else {
		ports = []icimport.ManifestPort{
			p("1A", "in", "left", 0, 1), p("1B", "in", "left", 1, 2), p("1Y", "out", "right", 0, 3),
			p("2A", "in", "left", 2, 4), p("2B", "in", "left", 3, 5), p("2Y", "out", "right", 1, 6),
			p("GND", "inout", "bottom", 0, 7),
			p("3Y", "out", "right", 2, 8), p("3A", "in", "left", 4, 9), p("3B", "in", "left", 5, 10),
			p("4Y", "out", "right", 3, 11), p("4A", "in", "left", 6, 12), p("4B", "in", "left", 7, 13),
			p("VCC", "in", "top", 0, 14),
		}
		pinMap = []icimport.PinMapping{
			pm(1, "1A", "1A", "input"), pm(2, "1B", "1B", "input"), pm(3, "1Y", "1Y", "output"),
			pm(4, "2A", "2A", "input"), pm(5, "2B", "2B", "input"), pm(6, "2Y", "2Y", "output"),
			pm(7, "GND", "GND", "ground"),
			pm(8, "3Y", "3Y", "output"), pm(9, "3A", "3A", "input"), pm(10, "3B", "3B", "input"),
			pm(11, "4Y", "4Y", "output"), pm(12, "4A", "4A", "input"), pm(13, "4B", "4B", "input"),
			pm(14, "VCC", "VCC", "power"),
		}
	}
	comps := addPortsForManifest(ports)
	wires := make([]map[string]any, 0, 20)
	for i := 1; i <= 4; i++ {
		gid := fmt.Sprintf("U%d", i)
		a, b, y := fmt.Sprintf("%dA", i), fmt.Sprintf("%dB", i), fmt.Sprintf("%dY", i)
		comps = append(comps, sub(gid, gateSlug, 280, 60+i*80, map[string]string{"A": a, "B": b, "Y": y}))
		wires = append(wires,
			ew(fmt.Sprintf("w%d_a", i), "p_"+a, "1", gid, "A"),
			ew(fmt.Sprintf("w%d_b", i), "p_"+b, "1", gid, "B"),
			ew(fmt.Sprintf("w%d_y", i), gid, "Y", "p_"+y, "1"),
			ew(fmt.Sprintf("w%d_vcc", i), "p_VCC", "1", gid, "VDD"),
			ew(fmt.Sprintf("w%d_gnd", i), "p_GND", "1", gid, "VSS"),
		)
	}
	return essentialEntry{
		pdfSlug: id,
		manifest: &icimport.ICManifest{
			ID: id, PartNumber: part, DisplayName: name, Category: "logic_ic",
			Description: fmt.Sprintf("DIP-14 quad 2-input %s built from 4x %s subcircuits.", part, gateSlug),
			Visibility:  "public_open",
			Schematic:   icimport.SchematicSpec{Shape: "ic_box", Ports: ports},
			Physical:    icimport.PhysicalSpec{Package: "DIP-14", PinCount: 14, PinMap: pinMap},
			Limits:      icimport.LimitsSpec{VccMin: 2, VccMax: 6, MaxPinCurrentMa: 25, MaxPowerMw: 500},
			Internal:    icimport.InternalSpec{Components: comps, Wires: wires},
		},
	}
}

func makeRegulator(id, pdfSlug, part, name, desc string, vRef float64) essentialEntry {
	ports := []icimport.ManifestPort{
		p("IN", "in", "left", 0, 1), p("ADJ_GND", "inout", "bottom", 0, 2), p("OUT", "out", "right", 0, 3),
	}
	comps := addPortsForManifest(ports)
	comps = append(comps,
		prim("DZ1", "zener_diode", 180, 240, map[string]any{"vz": vRef}),
		sub("EA1", "lm741_opamp", 300, 160, map[string]string{"IN+": "V_REF", "IN-": "V_FB", "V+": "IN", "V-": "ADJ_GND", "OUT": "V_DRV"}),
		prim("Q_PASS", "bjt_npn", 440, 120, map[string]any{"active": true}),
		prim("R_FB1", "resistor", 440, 220, map[string]any{"resistance": 1000.0}),
		prim("R_FB2", "resistor", 440, 320, map[string]any{"resistance": 2200.0}),
	)
	wires := []map[string]any{
		ew("w_in_vp", "p_IN", "1", "EA1", "V+"),
		ew("w_in_q", "p_IN", "1", "Q_PASS", "C"),
		ew("w_gnd_dz", "p_ADJ_GND", "1", "DZ1", "A"),
		ew("w_gnd_ea", "p_ADJ_GND", "1", "EA1", "V-"),
		ew("w_gnd_fb2", "p_ADJ_GND", "1", "R_FB2", "2"),
		ew("w_ref", "DZ1", "K", "EA1", "IN+"),
		ew("w_drv", "EA1", "OUT", "Q_PASS", "B"),
		ew("w_out", "Q_PASS", "E", "p_OUT", "1"),
		ew("w_out_fb1", "p_OUT", "1", "R_FB1", "1"),
		ew("w_fb_mid1", "R_FB1", "2", "EA1", "IN-"),
		ew("w_fb_mid2", "R_FB1", "2", "R_FB2", "1"),
	}
	return essentialEntry{
		pdfSlug: pdfSlug,
		manifest: &icimport.ICManifest{
			ID: id, PartNumber: part, DisplayName: name, Category: "power", Description: desc, Visibility: "public_open",
			Schematic: icimport.SchematicSpec{
				Shape: "ic_box",
				Ports: ports,
			},
			Physical: icimport.PhysicalSpec{
				Package: "TO-220", PinCount: 3,
				PinMap: []icimport.PinMapping{
					pm(1, "IN", "IN", "power"), pm(2, "ADJ_GND", "GND/ADJ", "ground"), pm(3, "OUT", "OUT", "output"),
				},
			},
			Limits: icimport.LimitsSpec{VccMin: 7, VccMax: 35, MaxPinCurrentMa: 1500, MaxPowerMw: 15000},
			Internal: icimport.InternalSpec{
				Components: comps,
				Wires:      wires,
			},
		},
	}
}

func buildEssentialCatalog() []essentialEntry {
	// Hex Inverter SN74HC04
	hc04Ports := []icimport.ManifestPort{
		p("1A", "in", "left", 0, 1), p("1Y", "out", "right", 0, 2),
		p("2A", "in", "left", 1, 3), p("2Y", "out", "right", 1, 4),
		p("3A", "in", "left", 2, 5), p("3Y", "out", "right", 2, 6),
		p("GND", "inout", "bottom", 0, 7),
		p("4Y", "out", "right", 3, 8), p("4A", "in", "left", 3, 9),
		p("5Y", "out", "right", 4, 10), p("5A", "in", "left", 4, 11),
		p("6Y", "out", "right", 5, 12), p("6A", "in", "left", 5, 13),
		p("VCC", "in", "top", 0, 14),
	}
	hc04Comps := addPortsForManifest(hc04Ports)
	hc04Wires := make([]map[string]any, 0, 24)
	for i := 1; i <= 6; i++ {
		gid := fmt.Sprintf("U%d", i)
		a, y := fmt.Sprintf("%dA", i), fmt.Sprintf("%dY", i)
		hc04Comps = append(hc04Comps, sub(gid, "cmos_not", 280, 40+i*60, map[string]string{"A": a, "Y": y}))
		hc04Wires = append(hc04Wires,
			ew(fmt.Sprintf("w%d_a", i), "p_"+a, "1", gid, "A"),
			ew(fmt.Sprintf("w%d_y", i), gid, "Y", "p_"+y, "1"),
			ew(fmt.Sprintf("w%d_vcc", i), "p_VCC", "1", gid, "VDD"),
			ew(fmt.Sprintf("w%d_gnd", i), "p_GND", "1", gid, "VSS"),
		)
	}
	hc04 := essentialEntry{
		pdfSlug: "sn74hc04",
		manifest: &icimport.ICManifest{
			ID: "sn74hc04", PartNumber: "SN74HC04", DisplayName: "SN74HC04 Hex Inverter", Category: "logic_ic",
			Description: "DIP-14 hex inverter built from 6x NOT Gate subcircuits.", Visibility: "public_open",
			Schematic: icimport.SchematicSpec{
				Shape: "ic_box",
				Ports: hc04Ports,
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
				Components: hc04Comps,
				Wires:      hc04Wires,
			},
		},
	}

	// ULN2003A 7-channel Darlington transistor array (DIP-16)
	ulnComps := make([]map[string]any, 0, 44)
	ulnWires := make([]map[string]any, 0, 49)
	ulnPorts := make([]icimport.ManifestPort, 0, 16)
	ulnPins := make([]icimport.PinMapping, 0, 16)
	for i := 0; i < 7; i++ {
		n := i + 1
		y := 80 + i*60
		inN := fmt.Sprintf("IN%d", n)
		outN := fmt.Sprintf("OUT%d", n)
		ulnPorts = append(ulnPorts, p(inN, "in", "left", i, n), p(outN, "out", "right", i, 16-i))
		ulnPins = append(ulnPins, pm(n, inN, inN, "input"), pm(16-i, outN, outN, "output"))
		rb, q1, q2, df := fmt.Sprintf("R_B%d", n), fmt.Sprintf("Q1_%d", n), fmt.Sprintf("Q2_%d", n), fmt.Sprintf("D_F%d", n)
		ulnComps = append(ulnComps,
			prim(rb, "resistor", 160, y, map[string]any{"resistance": 2700.0}),
			prim(q1, "bjt_npn", 260, y, map[string]any{"active": true}),
			prim(q2, "bjt_npn", 360, y, map[string]any{"active": true}),
			prim(df, "diode", 460, y, map[string]any{"vf": 0.7}),
		)
		ulnWires = append(ulnWires,
			ew(fmt.Sprintf("w%d_in", n), "p_"+inN, "1", rb, "1"),
			ew(fmt.Sprintf("w%d_b1", n), rb, "2", q1, "B"),
			ew(fmt.Sprintf("w%d_dar", n), q1, "E", q2, "B"),
			ew(fmt.Sprintf("w%d_c1", n), q1, "C", "p_"+outN, "1"),
			ew(fmt.Sprintf("w%d_c2", n), q2, "C", "p_"+outN, "1"),
			ew(fmt.Sprintf("w%d_e2", n), q2, "E", "p_GND", "1"),
			ew(fmt.Sprintf("w%d_dfa", n), df, "A", "p_"+outN, "1"),
			ew(fmt.Sprintf("w%d_dfk", n), df, "K", "p_COM", "1"),
		)
	}
	ulnPorts = append(ulnPorts, p("GND", "inout", "bottom", 0, 8), p("COM", "inout", "top", 0, 9))
	ulnPins = append(ulnPins, pm(8, "GND", "E/GND", "ground"), pm(9, "COM", "COM", "power"))
	ulnComps = append(addPortsForManifest(ulnPorts), ulnComps...)
	uln2003 := essentialEntry{
		pdfSlug: "uln2003a",
		manifest: &icimport.ICManifest{
			ID: "uln2003a", PartNumber: "ULN2003A", DisplayName: "ULN2003A Darlington Array", Category: "power",
			Description: "DIP-16 7-channel Darlington sink driver (2.7kΩ + 2x NPN + flyback diode to COM pin 9).", Visibility: "public_open",
			Schematic: icimport.SchematicSpec{Shape: "ic_box", Ports: ulnPorts},
			Physical:  icimport.PhysicalSpec{Package: "DIP-16", PinCount: 16, PinMap: ulnPins},
			Limits:    icimport.LimitsSpec{VccMin: 5, VccMax: 50, MaxPinCurrentMa: 500, MaxPowerMw: 2000},
			Internal:  icimport.InternalSpec{Components: ulnComps, Wires: ulnWires},
		},
	}

	// NE555 Precision Timer (DIP-8)
	ne555Ports := []icimport.ManifestPort{
		p("GND", "inout", "bottom", 0, 1), p("TRIG", "in", "left", 0, 2),
		p("OUT", "out", "right", 0, 3), p("RST_n", "in", "top", 0, 4),
		p("CV", "inout", "left", 1, 5), p("THRS", "in", "left", 2, 6),
		p("DISCH", "inout", "right", 1, 7), p("VCC", "in", "top", 1, 8),
	}
	ne555Comps := append(addPortsForManifest(ne555Ports),
		prim("R1", "resistor", 160, 100, map[string]any{"resistance": 5000.0}),
		prim("R2", "resistor", 160, 180, map[string]any{"resistance": 5000.0}),
		prim("R3", "resistor", 160, 260, map[string]any{"resistance": 5000.0}),
		sub("CMP1", "lm741_opamp", 280, 120, map[string]string{"IN+": "THRS", "IN-": "V_2_3", "V+": "VCC", "V-": "GND", "OUT": "N_R"}),
		sub("CMP2", "lm741_opamp", 280, 240, map[string]string{"IN+": "V_1_3", "IN-": "TRIG", "V+": "VCC", "V-": "GND", "OUT": "N_S"}),
		sub("FF1", "sr_latch_nor", 420, 180, map[string]string{"S": "N_S", "R": "N_R", "Q": "N_Q", "Q_bar": "N_QB"}),
		sub("BUF1", "cmos_not", 540, 180, map[string]string{"A": "N_QB", "Y": "OUT"}),
		prim("Q_DIS", "bjt_npn", 540, 280, map[string]any{"active": false}),
	)
	ne555Wires := []map[string]any{
		ew("w_vcc_r1", "p_VCC", "1", "R1", "1"),
		ew("w_r1_r2", "R1", "2", "R2", "1"),
		ew("w_cv", "R1", "2", "p_CV", "1"),
		ew("w_23", "R1", "2", "CMP1", "IN-"),
		ew("w_r2_r3", "R2", "2", "R3", "1"),
		ew("w_13", "R2", "2", "CMP2", "IN+"),
		ew("w_r3_gnd", "R3", "2", "p_GND", "1"),
		ew("w_thrs", "p_THRS", "1", "CMP1", "IN+"),
		ew("w_trig", "p_TRIG", "1", "CMP2", "IN-"),
		ew("w_c1_vp", "p_VCC", "1", "CMP1", "V+"),
		ew("w_c1_vm", "p_GND", "1", "CMP1", "V-"),
		ew("w_c2_vp", "p_VCC", "1", "CMP2", "V+"),
		ew("w_c2_vm", "p_GND", "1", "CMP2", "V-"),
		ew("w_nr", "CMP1", "OUT", "FF1", "R"),
		ew("w_ns", "CMP2", "OUT", "FF1", "S"),
		ew("w_rst", "p_RST_n", "1", "FF1", "R"),
		ew("w_nqb", "FF1", "Q_bar", "BUF1", "A"),
		ew("w_out", "BUF1", "Y", "p_OUT", "1"),
		ew("w_dis_b", "FF1", "Q_bar", "Q_DIS", "B"),
		ew("w_dis_c", "Q_DIS", "C", "p_DISCH", "1"),
		ew("w_dis_e", "Q_DIS", "E", "p_GND", "1"),
	}
	ne555 := essentialEntry{
		pdfSlug: "ne555",
		manifest: &icimport.ICManifest{
			ID: "ne555", PartNumber: "NE555", DisplayName: "NE555 Precision Timer", Category: "analog",
			Description: "DIP-8 NE555 timer (3x 5kΩ divider + 2x LM741 comparators + SR Latch + NPN discharge).", Visibility: "public_open",
			Schematic: icimport.SchematicSpec{
				Shape: "ic_box",
				Ports: ne555Ports,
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
				Components: ne555Comps,
				Wires:      ne555Wires,
			},
		},
	}

	// Sequential & MSI helper for DIP-14 / DIP-16
	makeSeq := func(id, part, name, desc, pkg string, pinCount int, ports []icimport.ManifestPort, pinMap []icimport.PinMapping, comps []map[string]any, wires []map[string]any) essentialEntry {
		return essentialEntry{
			pdfSlug: id,
			manifest: &icimport.ICManifest{
				ID: id, PartNumber: part, DisplayName: name, Category: "sequential", Description: desc, Visibility: "public_open",
				Schematic: icimport.SchematicSpec{Shape: "ic_box", Ports: ports},
				Physical:  icimport.PhysicalSpec{Package: pkg, PinCount: pinCount, PinMap: pinMap},
				Limits:    icimport.LimitsSpec{VccMin: 2, VccMax: 6, MaxPinCurrentMa: 25, MaxPowerMw: 500},
				Internal:  icimport.InternalSpec{Components: comps, Wires: wires},
			},
		}
	}

	hc74Ports := []icimport.ManifestPort{
		p("1CLR_n", "in", "bottom", 0, 1), p("1D", "in", "left", 0, 2), p("1CLK", "in", "left", 1, 3), p("1PRE_n", "in", "top", 0, 4),
		p("1Q", "out", "right", 0, 5), p("1Q_n", "out", "right", 1, 6), p("GND", "inout", "bottom", 1, 7),
		p("2Q_n", "out", "right", 2, 8), p("2Q", "out", "right", 3, 9), p("2PRE_n", "in", "top", 1, 10),
		p("2CLK", "in", "left", 2, 11), p("2D", "in", "left", 3, 12), p("2CLR_n", "in", "bottom", 2, 13), p("VCC", "in", "top", 2, 14),
	}
	sn74hc74 := makeSeq("sn74hc74", "SN74HC74", "SN74HC74 Dual D Flip-Flop", "DIP-14 dual positive-edge D flip-flop built from D Latch subcircuits.", "DIP-14", 14,
		hc74Ports,
		[]icimport.PinMapping{
			pm(1, "1CLR_n", "1CLR_n", "input"), pm(2, "1D", "1D", "input"), pm(3, "1CLK", "1CLK", "input"), pm(4, "1PRE_n", "1PRE_n", "input"),
			pm(5, "1Q", "1Q", "output"), pm(6, "1Q_n", "1Q_n", "output"), pm(7, "GND", "GND", "ground"),
			pm(8, "2Q_n", "2Q_n", "output"), pm(9, "2Q", "2Q", "output"), pm(10, "2PRE_n", "2PRE_n", "input"),
			pm(11, "2CLK", "2CLK", "input"), pm(12, "2D", "2D", "input"), pm(13, "2CLR_n", "2CLR_n", "input"), pm(14, "VCC", "VCC", "power"),
		},
		append(addPortsForManifest(hc74Ports),
			sub("FF1_M", "d_latch", 200, 120, map[string]string{"D": "1D", "EN": "1CLK", "Q": "M1"}),
			sub("FF1_S", "d_latch", 360, 120, map[string]string{"D": "M1", "EN": "1CLK", "Q": "1Q", "Q_bar": "1Q_n"}),
			sub("FF2_M", "d_latch", 200, 260, map[string]string{"D": "2D", "EN": "2CLK", "Q": "M2"}),
			sub("FF2_S", "d_latch", 360, 260, map[string]string{"D": "M2", "EN": "2CLK", "Q": "2Q", "Q_bar": "2Q_n"}),
		),
		[]map[string]any{
			ew("w1_d", "p_1D", "1", "FF1_M", "D"), ew("w1_clk_m", "p_1CLK", "1", "FF1_M", "EN"),
			ew("w1_ms", "FF1_M", "Q", "FF1_S", "D"), ew("w1_clk_s", "p_1CLK", "1", "FF1_S", "EN"),
			ew("w1_q", "FF1_S", "Q", "p_1Q", "1"), ew("w1_qn", "FF1_S", "Q_bar", "p_1Q_n", "1"),
			ew("w2_d", "p_2D", "1", "FF2_M", "D"), ew("w2_clk_m", "p_2CLK", "1", "FF2_M", "EN"),
			ew("w2_ms", "FF2_M", "Q", "FF2_S", "D"), ew("w2_clk_s", "p_2CLK", "1", "FF2_S", "EN"),
			ew("w2_q", "FF2_S", "Q", "p_2Q", "1"), ew("w2_qn", "FF2_S", "Q_bar", "p_2Q_n", "1"),
			ew("w_1clr", "p_1CLR_n", "1", "FF1_S", "EN"), ew("w_1pre", "p_1PRE_n", "1", "FF1_M", "EN"),
			ew("w_2clr", "p_2CLR_n", "1", "FF2_S", "EN"), ew("w_2pre", "p_2PRE_n", "1", "FF2_M", "EN"),
			ew("w_vcc", "p_VCC", "1", "FF1_M", "D"), ew("w_gnd", "p_GND", "1", "FF2_M", "D"),
		},
	)

	sn74hc138 := makeSeq("sn74hc138", "SN74HC138", "SN74HC138 3-to-8 Decoder", "DIP-16 3-to-8 active-low decoder (complex MSI — kept unwired/unverified until full enable logic added).", "DIP-16", 16,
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
		[]map[string]any{},
	)

	sn74hc151 := makeSeq("sn74hc151", "SN74HC151", "SN74HC151 8-to-1 Multiplexer", "DIP-16 8-to-1 multiplexer tree (complex MSI — kept unwired/unverified until strobe logic added).", "DIP-16", 16,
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
		[]map[string]any{},
	)

	sn74hc595 := makeSeq("sn74hc595", "SN74HC595", "SN74HC595 8-Bit Shift Register", "DIP-16 8-bit SIPO shift register (complex MSI — kept unwired/unverified until all 8 stages added).", "DIP-16", 16,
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
		[]map[string]any{},
	)

	cd4017b := makeSeq("cd4017b", "CD4017B", "CD4017B Decade Counter", "DIP-16 Johnson 5-stage decade counter/divider (complex MSI — kept unwired/unverified until decode gates added).", "DIP-16", 16,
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
		[]map[string]any{},
	)

	l293dPorts := []icimport.ManifestPort{
		p("EN12", "in", "left", 0, 1), p("1A", "in", "left", 1, 2), p("1Y", "out", "right", 0, 3), p("GND1", "inout", "bottom", 0, 4),
		p("GND2", "inout", "bottom", 1, 5), p("2Y", "out", "right", 1, 6), p("2A", "in", "left", 2, 7), p("VCC2", "in", "top", 1, 8),
		p("EN34", "in", "left", 3, 9), p("3A", "in", "left", 4, 10), p("3Y", "out", "right", 2, 11), p("GND3", "inout", "bottom", 2, 12),
		p("GND4", "inout", "bottom", 3, 13), p("4Y", "out", "right", 3, 14), p("4A", "in", "left", 5, 15), p("VCC1", "in", "top", 0, 16),
	}
	l293d := makeSeq("l293d", "L293D", "L293D Quadruple Half-H Driver", "DIP-16 dual H-bridge motor driver (complex power IC — kept unwired/unverified until all 4 half-bridges added).", "DIP-16", 16,
		l293dPorts,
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
		[]map[string]any{},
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
