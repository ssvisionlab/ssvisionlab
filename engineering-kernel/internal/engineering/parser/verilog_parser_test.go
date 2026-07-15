package parser_test

import (
	"strings"
	"testing"

	"ssvisionlab/engineering-kernel/internal/engineering/parser"
)

func TestVerilogParserAndElaborator(t *testing.T) {
	code := `
module top #(parameter MY_PARAM = 8) (
    input clk,
    input [3:0] sw,
    output reg [3:0] led
);
    localparam MY_LOCAL = 4;
    wire [3:0] inner_wire = sw;

    sub_module #( .PARAM_VAL(12) ) inst (
        .in_val(sw[1:0]),
        .out_val(led[1:0])
    );

    always @(posedge clk) begin
        if (sw[0]) begin
            led[3] <= 1'b1;
        end else begin
            case (sw[2:1])
                2'b00: led[3] <= 1'b0;
                2'b01: led[3] <= sw[3];
                default: led[3] <= 1'b1;
            endcase
        end
    end
endmodule

module sub_module #(parameter PARAM_VAL = 1) (
    input [1:0] in_val,
    output reg [1:0] out_val
);
    always @* begin
        out_val = in_val + PARAM_VAL;
    end
endmodule
`

	model, err := parser.ElaborateSource(code, "test.v")
	if err != nil {
		t.Fatalf("elaboration failed: %v", err)
	}

	if len(model.Modules) != 2 {
		t.Fatalf("expected 2 modules, got %d", len(model.Modules))
	}

	// 1. Verify 'top' module
	top := model.Modules[0]
	if top.Name != "top" {
		t.Errorf("expected module name 'top', got '%s'", top.Name)
	}

	// Verify ports
	if len(top.Ports) != 3 {
		t.Errorf("expected 3 ports in top, got %d", len(top.Ports))
	}

	// Verify signals
	var ledSig *parser.Signal
	for i, sig := range top.Signals {
		if sig.Name == "led" {
			ledSig = &top.Signals[i]
		}
	}
	if ledSig == nil {
		t.Fatalf("led signal not found in top")
	}
	if ledSig.Width != 4 || ledSig.MSB != "3" || ledSig.LSB != "0" {
		t.Errorf("led signal width/MSB/LSB mismatch: width=%d, MSB=%s, LSB=%s", ledSig.Width, ledSig.MSB, ledSig.LSB)
	}
	if len(ledSig.BitMetadata) != 4 || ledSig.BitMetadata[0] != "[3]" || ledSig.BitMetadata[3] != "[0]" {
		t.Errorf("led bit metadata mismatch: %+v", ledSig.BitMetadata)
	}

	// Verify parameters and localparams
	if len(top.Parameters) != 1 || top.Parameters[0].Name != "MY_PARAM" || top.Parameters[0].Value != "8" {
		t.Errorf("top parameters mismatch: %+v", top.Parameters)
	}
	if len(top.LocalParams) != 1 || top.LocalParams[0].Name != "MY_LOCAL" || top.LocalParams[0].Value != "4" {
		t.Errorf("top localparams mismatch: %+v", top.LocalParams)
	}

	// Verify assignments
	if len(top.Assignments) != 1 || top.Assignments[0].LHS.Name != "inner_wire" || top.Assignments[0].RHS != "sw" {
		t.Errorf("top assignments mismatch: %+v", top.Assignments)
	}

	// Verify module instances
	if len(top.Instances) != 1 {
		t.Fatalf("expected 1 instance in top, got %d", len(top.Instances))
	}
	inst := top.Instances[0]
	if inst.ModuleName != "sub_module" || inst.InstanceName != "inst" {
		t.Errorf("instance name mismatch: expected sub_module inst, got %s %s", inst.ModuleName, inst.InstanceName)
	}
	if inst.Parameters["PARAM_VAL"] != "12" {
		t.Errorf("instance parameter mismatch: expected 12, got %s", inst.Parameters["PARAM_VAL"])
	}
	if inst.PortConnections["in_val"] != "sw [ 1 : 0 ]" {
		t.Errorf("instance port connection mismatch: expected sw [ 1 : 0 ], got '%s'", inst.PortConnections["in_val"])
	}

	// Verify always blocks & nested statements
	if len(top.AlwaysBlocks) != 1 {
		t.Fatalf("expected 1 always block in top, got %d", len(top.AlwaysBlocks))
	}
	block := top.AlwaysBlocks[0]
	if block.Sensitivity != "posedge clk" {
		t.Errorf("always block sensitivity mismatch: expected 'posedge clk', got '%s'", block.Sensitivity)
	}

	// Verify the body structure (begin-end block, if-else, case)
	if block.Body.Type != parser.StmtBlock || block.Body.BlockType != "begin" {
		t.Fatalf("expected begin-end block body, got %s", block.Body.Type)
	}
	if len(block.Body.Statements) != 1 || block.Body.Statements[0].Type != parser.StmtIf {
		t.Fatalf("expected if statement inside block body, got %+v", block.Body.Statements)
	}
	ifStmt := block.Body.Statements[0]
	if ifStmt.Condition != "sw [ 0 ]" {
		t.Errorf("if condition mismatch: expected sw [ 0 ], got '%s'", ifStmt.Condition)
	}
	trueBranch := ifStmt.TrueBranch
	if trueBranch == nil {
		t.Fatalf("if true branch is nil")
	}
	if trueBranch.Type == parser.StmtBlock {
		if len(trueBranch.Statements) != 1 {
			t.Fatalf("expected 1 statement in block true branch, got %d", len(trueBranch.Statements))
		}
		trueBranch = &trueBranch.Statements[0]
	}
	if trueBranch.Type != parser.StmtAssign {
		t.Errorf("if true branch mismatch: expected procedural assignment, got %s", trueBranch.Type)
	}

	falseBranch := ifStmt.FalseBranch
	if falseBranch == nil {
		t.Fatalf("if false branch is nil")
	}
	if falseBranch.Type == parser.StmtBlock {
		if len(falseBranch.Statements) != 1 {
			t.Fatalf("expected 1 statement in block false branch, got %d", len(falseBranch.Statements))
		}
		falseBranch = &falseBranch.Statements[0]
	}
	if falseBranch.Type != parser.StmtCase {
		t.Fatalf("expected case statement in if false branch, got %s", falseBranch.Type)
	}
	caseStmt := falseBranch
	if caseStmt.Selector != "sw [ 2 : 1 ]" {
		t.Errorf("case selector mismatch: expected sw [ 2 : 1 ], got '%s'", caseStmt.Selector)
	}
	if len(caseStmt.CaseItems) != 2 {
		t.Errorf("expected 2 case items, got %d", len(caseStmt.CaseItems))
	}
	if caseStmt.DefaultBranch == nil || caseStmt.DefaultBranch.Type != parser.StmtAssign {
		t.Errorf("expected default branch procedural assignment, got %+v", caseStmt.DefaultBranch)
	}

	// Generate verification report and check contents
	report := parser.GenerateVerificationReport(model)
	if !strings.Contains(report, "Always Blocks Preserved:   2") {
		t.Errorf("expected always block count 2 in report, got:\n%s", report)
	}
	if !strings.Contains(report, "Case Statements Preserved: 1") {
		t.Errorf("expected case statement count 1 in report, got:\n%s", report)
	}
	if !strings.Contains(report, "If Statements Preserved:   1") {
		t.Errorf("expected if statement count 1 in report, got:\n%s", report)
	}
}

func TestForLoopPreservation(t *testing.T) {
	code := `
module top (
    input clk,
    input [3:0] sw,
    output reg [3:0] led
);
    integer i;
    always @(posedge clk) begin
        for (i = 0; i < 4; i = i + 1) begin
            led[i] <= sw[i];
        end
    end
endmodule
`

	model, err := parser.ElaborateSource(code, "test_for.v")
	if err != nil {
		t.Fatalf("elaboration failed: %v", err)
	}

	top := model.Modules[0]
	if len(top.AlwaysBlocks) != 1 {
		t.Fatalf("expected 1 always block, got %d", len(top.AlwaysBlocks))
	}
	block := top.AlwaysBlocks[0]
	if block.Body.Type != parser.StmtBlock || len(block.Body.Statements) != 1 {
		t.Fatalf("expected 1 statement inside always, got %+v", block.Body.Statements)
	}
	forStmt := block.Body.Statements[0]
	if forStmt.Type != parser.StmtFor {
		t.Fatalf("expected FOR statement, got %s", forStmt.Type)
	}
	if forStmt.Initializer != "i = 0" {
		t.Errorf("expected initializer 'i = 0', got '%s'", forStmt.Initializer)
	}
	if forStmt.Condition != "i < 4" {
		t.Errorf("expected condition 'i < 4', got '%s'", forStmt.Condition)
	}
	if forStmt.Increment != "i = i + 1" {
		t.Errorf("expected increment 'i = i + 1', got '%s'", forStmt.Increment)
	}
	if forStmt.TrueBranch == nil || forStmt.TrueBranch.Type != parser.StmtBlock {
		t.Errorf("expected block body for loop, got %+v", forStmt.TrueBranch)
	}
}
