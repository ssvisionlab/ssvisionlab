package parser_test

import (
	"strings"
	"testing"

	"ssvisionlab/engineering-kernel/internal/engineering/parser"
)

func TestContinuousAssignmentsRTL(t *testing.T) {
	code := `
module top (
    input [3:0] sw,
    input a, b,
    output [3:0] led,
    output out_inv, out_and, out_or, out_xor, out_add, out_sub
);
    assign led = sw;
    assign out_inv = ~a;
    assign out_and = a & b;
    assign out_or = a | b;
    assign out_xor = a ^ b;
    assign out_add = a + b;
    assign out_sub = a - b;
endmodule
`

	elabModel, err := parser.ElaborateSource(code, "test_assign.v")
	if err != nil {
		t.Fatalf("elaboration failed: %v", err)
	}

	rtlModel := parser.GenerateBehavioralRTL(elabModel)
	report := parser.GenerateBehavioralRTLReport(rtlModel)
	if len(rtlModel.Modules) != 1 {
		t.Fatalf("expected 1 module, got %d", len(rtlModel.Modules))
	}

	mod := rtlModel.Modules[0]

	// Find the blocks by their types
	var bufferCount, inverterCount, andCount, orCount, xorCount, addCount, subCount int
	for _, block := range mod.Blocks {
		switch block.Type {
		case "Buffer":
			bufferCount++
			if block.Inputs["A"].Signal != "sw" || block.Outputs["Y"].Signal != "led" {
				t.Errorf("Buffer block connections mismatch: %+v", block)
			}
		case "Inverter":
			inverterCount++
			if block.Inputs["A"].Signal != "a" || block.Outputs["Y"].Signal != "out_inv" {
				t.Errorf("Inverter block connections mismatch: %+v", block)
			}
		case "LogicUnit":
			if block.Parameters["operator"] == "AND" {
				andCount++
				if block.Inputs["A"].Signal != "a" || block.Inputs["B"].Signal != "b" || block.Outputs["Y"].Signal != "out_and" {
					t.Errorf("AND block connections mismatch: %+v", block)
				}
			} else if block.Parameters["operator"] == "OR" {
				orCount++
				if block.Inputs["A"].Signal != "a" || block.Inputs["B"].Signal != "b" || block.Outputs["Y"].Signal != "out_or" {
					t.Errorf("OR block connections mismatch: %+v", block)
				}
			} else if block.Parameters["operator"] == "XOR" {
				xorCount++
				if block.Inputs["A"].Signal != "a" || block.Inputs["B"].Signal != "b" || block.Outputs["Y"].Signal != "out_xor" {
					t.Errorf("XOR block connections mismatch: %+v", block)
				}
			}
		case "ArithmeticUnit":
			if block.Parameters["operator"] == "ADD" {
				addCount++
			} else if block.Parameters["operator"] == "SUB" {
				subCount++
			}
		}
	}

	if bufferCount != 1 || inverterCount != 1 || andCount != 1 || orCount != 1 || xorCount != 1 || addCount != 1 || subCount != 1 {
		t.Errorf("expected counts mismatch: buffer=%d, inv=%d, and=%d, or=%d, xor=%d, add=%d, sub=%d",
			bufferCount, inverterCount, andCount, orCount, xorCount, addCount, subCount)
	}

	if !strings.Contains(report, "Arithmetic Units:  2") || !strings.Contains(report, "Logic Units:       4") {
		t.Errorf("report count mismatch:\n%s", report)
	}
}

func TestDecoderGeneration(t *testing.T) {
	code := `
module seg_decoder (
    input [3:0] sw,
    output reg [6:0] seg
);
    always @(*) begin
        case (sw)
            4'd0: seg = 7'b1000000;
            4'd1: seg = 7'b1111001;
            default: seg = 7'b1111111;
        endcase
    end
endmodule
`

	elabModel, err := parser.ElaborateSource(code, "test_dec.v")
	if err != nil {
		t.Fatalf("elaboration failed: %v", err)
	}

	t.Logf("Modules: %+v", elabModel.Modules)
	if len(elabModel.Modules) > 0 {
		t.Logf("AlwaysBlocks: %+v", elabModel.Modules[0].AlwaysBlocks)
		if len(elabModel.Modules[0].AlwaysBlocks) > 0 {
			t.Logf("AlwaysBody: %+v", elabModel.Modules[0].AlwaysBlocks[0].Body)
			if len(elabModel.Modules[0].AlwaysBlocks[0].Body.Statements) > 0 {
				t.Logf("AlwaysStmt0: %+v", elabModel.Modules[0].AlwaysBlocks[0].Body.Statements[0])
			}
		}
	}

	rtlModel := parser.GenerateBehavioralRTL(elabModel)
	report := parser.GenerateBehavioralRTLReport(rtlModel)
	mod := rtlModel.Modules[0]

	var decBlock *parser.RTLBlock
	for i, b := range mod.Blocks {
		if b.Type == "Decoder" {
			decBlock = &mod.Blocks[i]
			break
		}
	}

	if decBlock == nil {
		t.Fatalf("expected Decoder block, not found")
	}

	if decBlock.Inputs["sel"].Signal != "sw" || decBlock.Outputs["Y"].Signal != "seg" {
		t.Errorf("decoder connections mismatch: %+v", decBlock)
	}

	if !strings.Contains(decBlock.Parameters["decoding_table"], "4'd0:7'b1000000") {
		t.Errorf("expected mapping in decoding table, got: %s", decBlock.Parameters["decoding_table"])
	}

	if !strings.Contains(report, "Decoders:          1") {
		t.Errorf("report Decoder count mismatch:\n%s", report)
	}
}

func TestCounterGeneration(t *testing.T) {
	code := `
module binary_counter (
    input clk, rst, en,
    output reg [7:0] count
);
    always @(posedge clk) begin
        if (rst) begin
            count <= 8'd0;
        end else if (en) begin
            count <= count + 1;
        end
    end
endmodule
`

	elabModel, err := parser.ElaborateSource(code, "test_counter.v")
	if err != nil {
		t.Fatalf("elaboration failed: %v", err)
	}

	rtlModel := parser.GenerateBehavioralRTL(elabModel)
	report := parser.GenerateBehavioralRTLReport(rtlModel)
	mod := rtlModel.Modules[0]

	var counterBlock *parser.RTLBlock
	for i, b := range mod.Blocks {
		if b.Type == "Counter" {
			counterBlock = &mod.Blocks[i]
			break
		}
	}

	if counterBlock == nil {
		t.Fatalf("expected Counter block, not found")
	}

	if counterBlock.Inputs["clk"].Signal != "clk" || counterBlock.Inputs["reset"].Signal != "rst" || counterBlock.Inputs["enable"].Signal != "en" {
		t.Errorf("counter input connections mismatch: %+v", counterBlock)
	}
	if counterBlock.Outputs["q"].Signal != "count" || counterBlock.Outputs["q"].Width != 8 {
		t.Errorf("counter output connections mismatch: %+v", counterBlock)
	}
	if counterBlock.Parameters["direction"] != "UP" || counterBlock.Parameters["width"] != "8" {
		t.Errorf("counter parameters mismatch: %+v", counterBlock)
	}

	if !strings.Contains(report, "Counters:          1") {
		t.Errorf("report Counter count mismatch:\n%s", report)
	}
}

func TestFSMGeneration(t *testing.T) {
	code := `
module traffic_light (
    input clk, rst,
    output reg [2:0] lights
);
    reg [1:0] state, next_state;
    always @(posedge clk) begin
        if (rst) begin
            state <= 2'b00;
        end else begin
            state <= next_state;
        end
    end

    always @(*) begin
        case (state)
            2'b00: begin
                next_state = 2'b01;
                lights = 3'b100;
            end
            2'b01: begin
                next_state = 2'b10;
                lights = 3'b010;
            end
            default: begin
                next_state = 2'b00;
                lights = 3'b001;
            end
        endcase
    end
endmodule
`

	elabModel, err := parser.ElaborateSource(code, "test_fsm.v")
	if err != nil {
		t.Fatalf("elaboration failed: %v", err)
	}

	rtlModel := parser.GenerateBehavioralRTL(elabModel)
	report := parser.GenerateBehavioralRTLReport(rtlModel)
	mod := rtlModel.Modules[0]

	var fsmBlock *parser.RTLBlock
	for i, b := range mod.Blocks {
		if b.Type == "FSM" {
			fsmBlock = &mod.Blocks[i]
			break
		}
	}

	if fsmBlock == nil {
		t.Fatalf("expected FSM block, not found")
	}

	if fsmBlock.Inputs["clk"].Signal != "clk" || fsmBlock.Inputs["reset"].Signal != "rst" {
		t.Errorf("FSM inputs mismatch: %+v", fsmBlock)
	}
	if fsmBlock.Outputs["state"].Signal != "state" {
		t.Errorf("FSM state output mismatch: %+v", fsmBlock)
	}
	if !strings.Contains(fsmBlock.Parameters["transitions"], "2'b00 -> 2'b01") {
		t.Errorf("FSM transitions mismatch: %s", fsmBlock.Parameters["transitions"])
	}

	if !strings.Contains(report, "FSMs:              1") {
		t.Errorf("report FSM count mismatch:\n%s", report)
	}
}

func TestSubmoduleInstanceRTL(t *testing.T) {
	code := `
module top (
    input [1:0] in_sw,
    output [1:0] out_led
);
    sub #( .PARAM(5) ) u_sub (
        .a(in_sw),
        .y(out_led)
    );
endmodule

module sub #(parameter PARAM = 1) (
    input [1:0] a,
    output [1:0] y
);
    assign y = a + PARAM;
endmodule
`

	elabModel, err := parser.ElaborateSource(code, "test_sub.v")
	if err != nil {
		t.Fatalf("elaboration failed: %v", err)
	}

	rtlModel := parser.GenerateBehavioralRTL(elabModel)
	report := parser.GenerateBehavioralRTLReport(rtlModel)
	
	if len(rtlModel.Modules) != 2 {
		t.Fatalf("expected 2 modules, got %d", len(rtlModel.Modules))
	}

	topMod := rtlModel.Modules[0]
	var instBlock *parser.RTLBlock
	for i, b := range topMod.Blocks {
		if b.Type == "Instance" {
			instBlock = &topMod.Blocks[i]
			break
		}
	}

	if instBlock == nil {
		t.Fatalf("expected submodule Instance block, not found")
	}

	if instBlock.ID != "u_sub" || instBlock.Parameters["PARAM"] != "5" {
		t.Errorf("Instance block mismatch: %+v", instBlock)
	}

	// Verify port direction classification using submodule lookup
	if instBlock.Inputs["a"].Signal != "in_sw" || instBlock.Outputs["y"].Signal != "out_led" {
		t.Errorf("Instance port direction classification mismatch: %+v", instBlock)
	}

	if !strings.Contains(report, "Instances:         1") {
		t.Errorf("report Instances count mismatch:\n%s", report)
	}
}
