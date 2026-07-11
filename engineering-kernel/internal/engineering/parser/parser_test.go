package parser_test

import (
	"testing"

	"ssvisionlab/engineering-kernel/internal/engineering/parser"
)

func TestParseCompilerDiagnostics(t *testing.T) {
	logs := `hdl/top.v:12: error: syntax error
hdl/top.v:15:3: warning: implicit definition of wire
other_file.v:5: info: note message`

	diagnostics := parser.ParseCompilerDiagnostics(logs)

	if len(diagnostics) != 3 {
		t.Fatalf("expected 3 diagnostics, got %d", len(diagnostics))
	}

	// First match
	if diagnostics[0].Line != 12 || diagnostics[0].Severity != "error" || diagnostics[0].Message != "syntax error" {
		t.Errorf("diagnostic 0 mismatch: %+v", diagnostics[0])
	}

	// Second match
	if diagnostics[1].Line != 15 || diagnostics[1].Column != 3 || diagnostics[1].Severity != "warning" || diagnostics[1].Message != "implicit definition of wire" {
		t.Errorf("diagnostic 1 mismatch: %+v", diagnostics[1])
	}

	// Third match
	if diagnostics[2].Line != 5 || diagnostics[2].Column != 1 || diagnostics[2].Severity != "info" || diagnostics[2].Message != "note message" {
		t.Errorf("diagnostic 2 mismatch: %+v", diagnostics[2])
	}
}

func TestParseVcdHeader(t *testing.T) {
	vcd := `$date
  Sat Jul 11 13:00:00 2026
$end
$version
  Icarus Verilog
$end
$timescale
  1s
$end
$scope module top $end
$var wire 1 ! clk $end
$var reg 8 " count $end
$upscope $end
$enddefinitions $end`

	meta := parser.ParseVcdHeader(vcd)

	if meta.Version != "Icarus Verilog" {
		t.Errorf("expected version 'Icarus Verilog', got '%s'", meta.Version)
	}

	if meta.Timescale != "1s" {
		t.Errorf("expected timescale '1s', got '%s'", meta.Timescale)
	}

	if len(meta.Signals) != 2 {
		t.Fatalf("expected 2 signals, got %d", len(meta.Signals))
	}

	if meta.Signals[0].Name != "clk" || meta.Signals[0].Type != "wire" || meta.Signals[0].Size != 1 || meta.Signals[0].Code != "!" {
		t.Errorf("signal 0 mismatch: %+v", meta.Signals[0])
	}

	if meta.Signals[1].Name != "count" || meta.Signals[1].Type != "reg" || meta.Signals[1].Size != 8 || meta.Signals[1].Code != "\"" {
		t.Errorf("signal 1 mismatch: %+v", meta.Signals[1])
	}
}
