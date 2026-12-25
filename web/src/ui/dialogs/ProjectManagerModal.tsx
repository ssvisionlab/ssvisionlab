import React, { useState, useEffect } from 'react';
import { 
  X, Cpu, FolderPlus, Layers, Search, Folder, 
  Trash2, Copy, Edit3, Check, Loader2, ArrowRight,
  Sparkles, ShieldAlert, CpuIcon, Eye
} from 'lucide-react';
import { EngineeringKernel } from '../../core/kernel/EngineeringKernel';
import { FPGAProject, HDLFile } from '../panels/FPGAPlatform/types';
import { useProjectStore } from '../../core/state/useProjectStore';
import { usePerspectiveStore } from '../../core/state/usePerspectiveStore';
import { googleDriveProjects } from '../../core/services/GoogleDriveProjects';
import { getGoogleDriveAccessToken, onFirebaseUserChanged, signInWithGoogleDrive } from '../../core/services/firebase';

const BOARD_OPTIONS = [
  { id: 'basys3',   name: 'Digilent Basys 3',   device: 'XC7A35T-1CPG236',  vendor: 'Xilinx', family: 'Artix-7' },
  { id: 'arty_a7', name: 'Digilent Arty A7-35T', device: 'XC7A35T-1CSG324', vendor: 'Xilinx', family: 'Artix-7' },
  { id: 'nexys4',  name: 'Digilent Nexys 4 DDR', device: 'XC7A100T-1CSG324', vendor: 'Xilinx', family: 'Artix-7' },
  { id: 'icebreaker', name: 'iCEBreaker (iCE40)', device: 'iCE40UP5K-SG48', vendor: 'Lattice', family: 'iCE40' },
  { id: 'ecp5',    name: 'Lattice ECP5 Evaluation', device: 'LFE5U-85F-6BG381', vendor: 'Lattice', family: 'ECP5' },
];

const DEFAULT_TOP_MODULE = `\`timescale 1ns / 1ps

module top (
    input  wire clk,
    input  wire [15:0] sw,
    output wire [15:0] led
);

  assign led = sw;

endmodule
`;

const DEFAULT_TESTBENCH = `\`timescale 1ns / 1ps

module top_tb;
  reg  clk = 0;
  reg  [15:0] sw = 0;
  wire [15:0] led;

  top uut (
    .clk (clk),
    .sw  (sw),
    .led (led)
  );

  always #5 clk = ~clk;  // 100 MHz

  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, top_tb);
    #10  sw = 16'hABCD;
    #100 sw = 16'h0000;
    #50  $finish;
  end
endmodule
`;

interface DesignTemplate {
  id: string;
  name: string;
  description: string;
  hdl: string;
  tb: string;
  xdc: string;
}

const DESIGN_TEMPLATES: DesignTemplate[] = [
  {
    id: 'led_mirror',
    name: '1. LED Mirror',
    description: 'Directly mirrors the state of 16 switches to 16 LEDs on the board.',
    hdl: `\`timescale 1ns / 1ps
module top (
    input  wire [15:0] sw,
    output wire [15:0] led
);
  assign led = sw;
endmodule
`,
    tb: `\`timescale 1ns / 1ps
module top_tb;
  reg [15:0] sw = 0;
  wire [15:0] led;
  top uut (.sw(sw), .led(led));
  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, top_tb);
    #10 sw = 16'h5555;
    #20 sw = 16'hAAAA;
    #20 sw = 16'h0000;
    #20 $finish;
  end
endmodule
`,
    xdc: `## Switches
set_property -dict { PACKAGE_PIN V17   IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16   IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]
set_property -dict { PACKAGE_PIN W16   IOSTANDARD LVCMOS33 } [get_ports {sw[2]}]
set_property -dict { PACKAGE_PIN W17   IOSTANDARD LVCMOS33 } [get_ports {sw[3]}]
set_property -dict { PACKAGE_PIN W15   IOSTANDARD LVCMOS33 } [get_ports {sw[4]}]
set_property -dict { PACKAGE_PIN V15   IOSTANDARD LVCMOS33 } [get_ports {sw[5]}]
set_property -dict { PACKAGE_PIN W14   IOSTANDARD LVCMOS33 } [get_ports {sw[6]}]
set_property -dict { PACKAGE_PIN W13   IOSTANDARD LVCMOS33 } [get_ports {sw[7]}]
set_property -dict { PACKAGE_PIN V2    IOSTANDARD LVCMOS33 } [get_ports {sw[8]}]
set_property -dict { PACKAGE_PIN T3    IOSTANDARD LVCMOS33 } [get_ports {sw[9]}]
set_property -dict { PACKAGE_PIN T2    IOSTANDARD LVCMOS33 } [get_ports {sw[10]}]
set_property -dict { PACKAGE_PIN R3    IOSTANDARD LVCMOS33 } [get_ports {sw[11]}]
set_property -dict { PACKAGE_PIN W2    IOSTANDARD LVCMOS33 } [get_ports {sw[12]}]
set_property -dict { PACKAGE_PIN U1    IOSTANDARD LVCMOS33 } [get_ports {sw[13]}]
set_property -dict { PACKAGE_PIN T1    IOSTANDARD LVCMOS33 } [get_ports {sw[14]}]
set_property -dict { PACKAGE_PIN R2    IOSTANDARD LVCMOS33 } [get_ports {sw[15]}]

## LEDs
set_property -dict { PACKAGE_PIN U16   IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19   IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19   IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19   IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18   IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15   IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14   IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14   IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
set_property -dict { PACKAGE_PIN V13   IOSTANDARD LVCMOS33 } [get_ports {led[8]}]
set_property -dict { PACKAGE_PIN V3    IOSTANDARD LVCMOS33 } [get_ports {led[9]}]
set_property -dict { PACKAGE_PIN W3    IOSTANDARD LVCMOS33 } [get_ports {led[10]}]
set_property -dict { PACKAGE_PIN U3    IOSTANDARD LVCMOS33 } [get_ports {led[11]}]
set_property -dict { PACKAGE_PIN P3    IOSTANDARD LVCMOS33 } [get_ports {led[12]}]
set_property -dict { PACKAGE_PIN N3    IOSTANDARD LVCMOS33 } [get_ports {led[13]}]
set_property -dict { PACKAGE_PIN P1    IOSTANDARD LVCMOS33 } [get_ports {led[14]}]
set_property -dict { PACKAGE_PIN L1    IOSTANDARD LVCMOS33 } [get_ports {led[15]}]
`
  },
  {
    id: 'inverter',
    name: '2. Inverter',
    description: 'Inverts the state of 16 switches and maps them to the LEDs.',
    hdl: `\`timescale 1ns / 1ps
module top (
    input  wire [15:0] sw,
    output wire [15:0] led
);
  assign led = ~sw;
endmodule
`,
    tb: `\`timescale 1ns / 1ps
module top_tb;
  reg [15:0] sw = 0;
  wire [15:0] led;
  top uut (.sw(sw), .led(led));
  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, top_tb);
    #10 sw = 16'h5555;
    #20 sw = 16'hFFFF;
    #20 $finish;
  end
endmodule
`,
    xdc: `## Switches
set_property -dict { PACKAGE_PIN V17   IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16   IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]
set_property -dict { PACKAGE_PIN W16   IOSTANDARD LVCMOS33 } [get_ports {sw[2]}]
set_property -dict { PACKAGE_PIN W17   IOSTANDARD LVCMOS33 } [get_ports {sw[3]}]
set_property -dict { PACKAGE_PIN W15   IOSTANDARD LVCMOS33 } [get_ports {sw[4]}]
set_property -dict { PACKAGE_PIN V15   IOSTANDARD LVCMOS33 } [get_ports {sw[5]}]
set_property -dict { PACKAGE_PIN W14   IOSTANDARD LVCMOS33 } [get_ports {sw[6]}]
set_property -dict { PACKAGE_PIN W13   IOSTANDARD LVCMOS33 } [get_ports {sw[7]}]
set_property -dict { PACKAGE_PIN V2    IOSTANDARD LVCMOS33 } [get_ports {sw[8]}]
set_property -dict { PACKAGE_PIN T3    IOSTANDARD LVCMOS33 } [get_ports {sw[9]}]
set_property -dict { PACKAGE_PIN T2    IOSTANDARD LVCMOS33 } [get_ports {sw[10]}]
set_property -dict { PACKAGE_PIN R3    IOSTANDARD LVCMOS33 } [get_ports {sw[11]}]
set_property -dict { PACKAGE_PIN W2    IOSTANDARD LVCMOS33 } [get_ports {sw[12]}]
set_property -dict { PACKAGE_PIN U1    IOSTANDARD LVCMOS33 } [get_ports {sw[13]}]
set_property -dict { PACKAGE_PIN T1    IOSTANDARD LVCMOS33 } [get_ports {sw[14]}]
set_property -dict { PACKAGE_PIN R2    IOSTANDARD LVCMOS33 } [get_ports {sw[15]}]

## LEDs
set_property -dict { PACKAGE_PIN U16   IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19   IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19   IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19   IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18   IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15   IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14   IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14   IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
set_property -dict { PACKAGE_PIN V13   IOSTANDARD LVCMOS33 } [get_ports {led[8]}]
set_property -dict { PACKAGE_PIN V3    IOSTANDARD LVCMOS33 } [get_ports {led[9]}]
set_property -dict { PACKAGE_PIN W3    IOSTANDARD LVCMOS33 } [get_ports {led[10]}]
set_property -dict { PACKAGE_PIN U3    IOSTANDARD LVCMOS33 } [get_ports {led[11]}]
set_property -dict { PACKAGE_PIN P3    IOSTANDARD LVCMOS33 } [get_ports {led[12]}]
set_property -dict { PACKAGE_PIN N3    IOSTANDARD LVCMOS33 } [get_ports {led[13]}]
set_property -dict { PACKAGE_PIN P1    IOSTANDARD LVCMOS33 } [get_ports {led[14]}]
set_property -dict { PACKAGE_PIN L1    IOSTANDARD LVCMOS33 } [get_ports {led[15]}]
`
  },
  {
    id: 'and_gate',
    name: '3. AND Gate',
    description: 'Implements a standard 2-input AND gate logic utilizing switches 0 and 1.',
    hdl: `\`timescale 1ns / 1ps
module top (
    input  wire [15:0] sw,
    output wire [15:0] led
);
  assign led[0] = sw[0] & sw[1];
  assign led[15:1] = 15'b0;
endmodule
`,
    tb: `\`timescale 1ns / 1ps
module top_tb;
  reg [15:0] sw = 0;
  wire [15:0] led;
  top uut (.sw(sw), .led(led));
  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, top_tb);
    #10 sw = 16'h0001;
    #10 sw = 16'h0003;
    #20 $finish;
  end
endmodule
`,
    xdc: `## Switches
set_property -dict { PACKAGE_PIN V17   IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16   IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]

## LEDs
set_property -dict { PACKAGE_PIN U16   IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
`
  },
  {
    id: 'adder_4bit',
    name: '4. 4-bit Adder',
    description: 'Adds sw_a and sw_b (4-bit operands) and maps the 5-bit result to LEDs.',
    hdl: `\`timescale 1ns / 1ps
module top (
    input  wire [3:0] sw_a,
    input  wire [3:0] sw_b,
    output wire [4:0] led
);
  assign led = sw_a + sw_b;
endmodule
`,
    tb: `\`timescale 1ns / 1ps
module top_tb;
  reg [3:0] sw_a = 0, sw_b = 0;
  wire [4:0] led;
  top uut (.sw_a(sw_a), .sw_b(sw_b), .led(led));
  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, top_tb);
    #10 sw_a = 4'd5; sw_b = 4'd7;
    #15 sw_a = 4'd12; sw_b = 4'd4;
    #20 $finish;
  end
endmodule
`,
    xdc: `## Switches (sw_a = sw[3:0], sw_b = sw[7:4])
set_property -dict { PACKAGE_PIN V17   IOSTANDARD LVCMOS33 } [get_ports {sw_a[0]}]
set_property -dict { PACKAGE_PIN V16   IOSTANDARD LVCMOS33 } [get_ports {sw_a[1]}]
set_property -dict { PACKAGE_PIN W16   IOSTANDARD LVCMOS33 } [get_ports {sw_a[2]}]
set_property -dict { PACKAGE_PIN W17   IOSTANDARD LVCMOS33 } [get_ports {sw_a[3]}]
set_property -dict { PACKAGE_PIN W15   IOSTANDARD LVCMOS33 } [get_ports {sw_b[0]}]
set_property -dict { PACKAGE_PIN V15   IOSTANDARD LVCMOS33 } [get_ports {sw_b[1]}]
set_property -dict { PACKAGE_PIN W14   IOSTANDARD LVCMOS33 } [get_ports {sw_b[2]}]
set_property -dict { PACKAGE_PIN W13   IOSTANDARD LVCMOS33 } [get_ports {sw_b[3]}]

## LEDs
set_property -dict { PACKAGE_PIN U16   IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19   IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19   IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19   IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18   IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
`
  },
  {
    id: 'counter',
    name: '5. Counter',
    description: 'An 8-bit synchronous binary counter driven by clock with synch reset.',
    hdl: `\`timescale 1ns / 1ps
module top (
    input  wire clk,
    input  wire rst,
    output reg  [7:0] count
);
  always @(posedge clk) begin
    if (rst)
      count <= 8'b0;
    else
      count <= count + 1'b1;
  end
endmodule
`,
    tb: `\`timescale 1ns / 1ps
module top_tb;
  reg clk = 0, rst = 0;
  wire [7:0] count;
  top uut (.clk(clk), .rst(rst), .count(count));
  always #5 clk = ~clk;
  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, top_tb);
    rst = 1; #15 rst = 0;
    #100 $finish;
  end
endmodule
`,
    xdc: `## Clock signal
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Reset switch [0]
set_property -dict { PACKAGE_PIN V17   IOSTANDARD LVCMOS33 } [get_ports rst]

## LEDs for count output
set_property -dict { PACKAGE_PIN U16   IOSTANDARD LVCMOS33 } [get_ports {count[0]}]
set_property -dict { PACKAGE_PIN E19   IOSTANDARD LVCMOS33 } [get_ports {count[1]}]
set_property -dict { PACKAGE_PIN U19   IOSTANDARD LVCMOS33 } [get_ports {count[2]}]
set_property -dict { PACKAGE_PIN V19   IOSTANDARD LVCMOS33 } [get_ports {count[3]}]
set_property -dict { PACKAGE_PIN W18   IOSTANDARD LVCMOS33 } [get_ports {count[4]}]
set_property -dict { PACKAGE_PIN U15   IOSTANDARD LVCMOS33 } [get_ports {count[5]}]
set_property -dict { PACKAGE_PIN U14   IOSTANDARD LVCMOS33 } [get_ports {count[6]}]
set_property -dict { PACKAGE_PIN V14   IOSTANDARD LVCMOS33 } [get_ports {count[7]}]
`
  },
  {
    id: 'traffic_fsm',
    name: '6. Traffic Light FSM',
    description: 'Finite State Machine sequencing lights: Red -> Green -> Yellow.',
    hdl: `\`timescale 1ns / 1ps
module top (
    input  wire clk,
    input  wire rst,
    output reg  [2:0] lights
);
  reg [1:0] state;
  always @(posedge clk) begin
    if (rst) begin
      state <= 2'b00;
      lights <= 3'b100; // Red
    end else begin
      case (state)
        2'b00: begin
          state <= 2'b01;
          lights <= 3'b001; // Green
        end
        2'b01: begin
          state <= 2'b10;
          lights <= 3'b010; // Yellow
        end
        2'b10: begin
          state <= 2'b00;
          lights <= 3'b100; // Red
        end
        default: begin
          state <= 2'b00;
        end
      endcase
    end
  end
endmodule
`,
    tb: `\`timescale 1ns / 1ps
module top_tb;
  reg clk = 0, rst = 0;
  wire [2:0] lights;
  top uut (.clk(clk), .rst(rst), .lights(lights));
  always #5 clk = ~clk;
  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, top_tb);
    rst = 1; #15 rst = 0;
    #100 $finish;
  end
endmodule
`,
    xdc: `## Clock signal
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Reset switch [0]
set_property -dict { PACKAGE_PIN V17   IOSTANDARD LVCMOS33 } [get_ports rst]

## LEDs for lights [2:0]
set_property -dict { PACKAGE_PIN U16   IOSTANDARD LVCMOS33 } [get_ports {lights[0]}]
set_property -dict { PACKAGE_PIN E19   IOSTANDARD LVCMOS33 } [get_ports {lights[1]}]
set_property -dict { PACKAGE_PIN U19   IOSTANDARD LVCMOS33 } [get_ports {lights[2]}]
`
  },
  {
    id: 'seven_seg',
    name: '7. Seven Segment Decoder',
    description: 'Decodes a 4-bit binary switch input into segment patterns for 7-segment displays.',
    hdl: `\`timescale 1ns / 1ps
module top (
    input  wire [3:0] sw,
    output reg  [6:0] seg
);
  always @(*) begin
    case (sw)
      4'h0: seg = 7'b1000000;
      4'h1: seg = 7'b1111001;
      4'h2: seg = 7'b0100100;
      4'h3: seg = 7'b0110000;
      4'h4: seg = 7'b0011001;
      4'h5: seg = 7'b0010010;
      4'h6: seg = 7'b0000010;
      4'h7: seg = 7'b1111000;
      4'h8: seg = 7'b0000000;
      4'h9: seg = 7'b0010000;
      default: seg = 7'b1111111;
    endcase
  end
endmodule
`,
    tb: `\`timescale 1ns / 1ps
module top_tb;
  reg [3:0] sw = 0;
  wire [6:0] seg;
  top uut (.sw(sw), .seg(seg));
  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, top_tb);
    #10 sw = 4'h0;
    #10 sw = 4'h1;
    #10 sw = 4'h5;
    #20 $finish;
  end
endmodule
`,
    xdc: `## Switches
set_property -dict { PACKAGE_PIN V17   IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16   IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]
set_property -dict { PACKAGE_PIN W16   IOSTANDARD LVCMOS33 } [get_ports {sw[2]}]
set_property -dict { PACKAGE_PIN W17   IOSTANDARD LVCMOS33 } [get_ports {sw[3]}]

## Seven Segment Pins
set_property -dict { PACKAGE_PIN W7    IOSTANDARD LVCMOS33 } [get_ports {seg[0]}]
set_property -dict { PACKAGE_PIN W6    IOSTANDARD LVCMOS33 } [get_ports {seg[1]}]
set_property -dict { PACKAGE_PIN U8    IOSTANDARD LVCMOS33 } [get_ports {seg[2]}]
set_property -dict { PACKAGE_PIN V8    IOSTANDARD LVCMOS33 } [get_ports {seg[3]}]
set_property -dict { PACKAGE_PIN U5    IOSTANDARD LVCMOS33 } [get_ports {seg[4]}]
set_property -dict { PACKAGE_PIN V5    IOSTANDARD LVCMOS33 } [get_ports {seg[5]}]
set_property -dict { PACKAGE_PIN U7    IOSTANDARD LVCMOS33 } [get_ports {seg[6]}]
`
  },
  {
    id: 'uart',
    name: '8. UART',
    description: 'Synthesizable UART interface replicating incoming physical RX bits directly to TX output net.',
    hdl: `\`timescale 1ns / 1ps
module top (
    input  wire clk,
    input  wire rx,
    output reg  tx
);
  always @(posedge clk) begin
    tx <= rx;
  end
endmodule
`,
    tb: `\`timescale 1ns / 1ps
module top_tb;
  reg clk = 0, rx = 0;
  wire tx;
  top uut (.clk(clk), .rx(rx), .tx(tx));
  always #5 clk = ~clk;
  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, top_tb);
    #10 rx = 1;
    #20 rx = 0;
    #50 $finish;
  end
endmodule
`,
    xdc: `## Clock signal
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## USB-RS232 Interface
set_property -dict { PACKAGE_PIN B18   IOSTANDARD LVCMOS33 } [get_ports rx]
set_property -dict { PACKAGE_PIN A18   IOSTANDARD LVCMOS33 } [get_ports tx]
`
  },
  {
    id: 'reg_file',
    name: '9. Register File',
    description: 'A 4x4-bit register file supporting synchronous writes and combinatorial reads.',
    hdl: `\`timescale 1ns / 1ps
module top (
    input  wire clk,
    input  wire we,
    input  wire [1:0] waddr,
    input  wire [3:0] wdata,
    input  wire [1:0] raddr,
    output reg  [3:0] rdata
);
  reg [3:0] rf [3:0];
  always @(posedge clk) begin
    if (we)
      rf[waddr] <= wdata;
  end
  always @(*) begin
    rdata = rf[raddr];
  end
endmodule
`,
    tb: `\`timescale 1ns / 1ps
module top_tb;
  reg clk = 0, we = 0;
  reg [1:0] waddr = 0, raddr = 0;
  reg [3:0] wdata = 0;
  wire [3:0] rdata;
  top uut (.clk(clk), .we(we), .waddr(waddr), .wdata(wdata), .raddr(raddr), .rdata(rdata));
  always #5 clk = ~clk;
  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, top_tb);
    #10 we = 1; waddr = 2'd2; wdata = 4'hA;
    #10 we = 0; raddr = 2'd2;
    #20 $finish;
  end
endmodule
`,
    xdc: `## Clock signal
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Control & Address Switch mappings
set_property -dict { PACKAGE_PIN V17   IOSTANDARD LVCMOS33 } [get_ports we]
set_property -dict { PACKAGE_PIN V16   IOSTANDARD LVCMOS33 } [get_ports {waddr[0]}]
set_property -dict { PACKAGE_PIN W16   IOSTANDARD LVCMOS33 } [get_ports {waddr[1]}]

## Outputs
set_property -dict { PACKAGE_PIN U16   IOSTANDARD LVCMOS33 } [get_ports {rdata[0]}]
set_property -dict { PACKAGE_PIN E19   IOSTANDARD LVCMOS33 } [get_ports {rdata[1]}]
set_property -dict { PACKAGE_PIN U19   IOSTANDARD LVCMOS33 } [get_ports {rdata[2]}]
set_property -dict { PACKAGE_PIN V19   IOSTANDARD LVCMOS33 } [get_ports {rdata[3]}]
`
  }
];

interface ProjectManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentProject: FPGAProject | null;
  onProjectLoaded: (project: FPGAProject) => void;
}

export const ProjectManagerModal: React.FC<ProjectManagerModalProps> = ({
  isOpen,
  onClose,
  currentProject,
  onProjectLoaded
}) => {
  const [projects, setProjects] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [driveConnected, setDriveConnected] = useState(Boolean(getGoogleDriveAccessToken()));
  const [googleUser, setGoogleUser] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  
  // Modes: 'details' | 'create' | 'rename' | 'clone'
  const [mode, setMode] = useState<'details' | 'create'>('details');
  
  // Create / Clone / Rename Form States
  const [newProjName, setNewProjName] = useState('new_fpga_project');
  const [newProjBoard, setNewProjBoard] = useState('basys3');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('custom');
  const [editingName, setEditingName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [cloningId, setCloningId] = useState<string | null>(null);
  const [cloneName, setCloneName] = useState('');

  const setProjectNameStore = useProjectStore(state => state.setProjectName);
  const { setActivePerspective } = usePerspectiveStore();

  const kernel = EngineeringKernel.getInstance();

  useEffect(() => {
    return onFirebaseUserChanged(user => setGoogleUser(user?.email ?? null));
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadProjects();
    }
  }, [isOpen, driveConnected]);

  const loadProjects = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const list = driveConnected
        ? await googleDriveProjects.list()
        : await kernel.projectService.listProjects();
      setProjects(list || []);
      if (list && list.length > 0) {
        // Default select current project if it exists in the list, otherwise select first
        if (currentProject && list.some(p => p.id === currentProject.id)) {
          setSelectedProjectId(currentProject.id);
        } else {
          setSelectedProjectId(list[0].id);
        }
      }
    } catch (e) {
      console.error('[ProjectManager] Failed to fetch projects list', e);
      setErrorMessage(e instanceof Error ? e.message : 'Failed to load projects.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const handleConnectDrive = async () => {
    setErrorMessage(null);
    try {
      await signInWithGoogleDrive();
      setDriveConnected(true);
    } catch (e) {
      console.error('[ProjectManager] Google Drive connection failed', e);
      setErrorMessage(e instanceof Error ? e.message : 'Failed to connect Google Drive.');
    }
  };

  const handleCreateProject = async () => {
    if (!newProjName.trim()) return;
    setErrorMessage(null);
    try {
      const name = newProjName.trim();
      let example: string | undefined;
      if (selectedTemplateId === 'counter') {
        example = 'counter';
      } else if (selectedTemplateId === 'seven_seg') {
        example = 'decoder';
      }

      const res = await kernel.projectService.createProject(name, example);
      const board = BOARD_OPTIONS.find(b => b.id === newProjBoard) ?? BOARD_OPTIONS[0];
      const files: Record<string, HDLFile> = {};
      let topModule = res.topModule;

      if (example) {
        // Load the files generated/copied by the backend for this example
        const openRes = await kernel.projectService.loadProject({ projectId: res.id });
        topModule = openRes.topModule || openRes.project?.topModule || topModule;
        const filesArray = Array.isArray(openRes.files) 
          ? openRes.files 
          : (openRes.files ? Object.values(openRes.files) : []);
        
        filesArray.forEach((f: any) => {
          const ext = f.path.split('.').pop() || 'v';
          files[f.path] = {
            name: f.path.split('/').pop() || f.path,
            path: f.path,
            content: f.content,
            language: ext as any,
            isTestbench: f.isTestbench ?? (f.path.includes('tb') || f.path.includes('testbench')),
            isDirty: false
          };
        });
      } else if (selectedTemplateId !== 'custom') {
        // Local templates fallback
        const template = DESIGN_TEMPLATES.find(t => t.id === selectedTemplateId);
        if (template) {
          files['hdl/top.v'] = {
            name: 'top.v',
            path: 'hdl/top.v',
            content: template.hdl,
            language: 'verilog',
            isDirty: false
          };
          files['hdl/top_tb.v'] = {
            name: 'top_tb.v',
            path: 'hdl/top_tb.v',
            content: template.tb,
            language: 'verilog',
            isTestbench: true,
            isDirty: false
          };
          if (template.xdc) {
            files['constraints/basys3.xdc'] = {
              name: 'basys3.xdc',
              path: 'constraints/basys3.xdc',
              content: template.xdc,
              language: 'xdc',
              isDirty: false
            };
          }
        }
      }

      const initialProject: FPGAProject = {
        id: res.id,
        name: res.name || name,
        boardId: board.id,
        componentId: '',
        files,
        activeFilePath: Object.keys(files)[0] || null,
        openFilePaths: Object.keys(files),
        topModule,
        settings: {
          optimization: 'balanced',
          timescale: '1ns/1ps',
          maxDurationNs: 1000,
          frequencyHz: 100_000_000,
        },
      };

      // Keep the backend workspace for builds, while Drive remains the durable project store.
      await kernel.projectService.saveProject({ project: initialProject });
      if (driveConnected) {
        const driveProject = await googleDriveProjects.create(initialProject);
        kernel.api.registerProjectId(driveProject.id, res.id);
        initialProject.id = driveProject.id;
        await kernel.projectService.saveProject({ project: initialProject });
      }
      
      // Load and switch
      setProjectNameStore(initialProject.name);
      onProjectLoaded(initialProject);
      onClose();
    } catch (e) {
      console.error('[ProjectManager] Error creating project', e);
      setErrorMessage(e instanceof Error ? e.message : 'Failed to create project.');
    }
  };

  const handleOpenProject = async (projectId: string) => {
    setErrorMessage(null);
    try {
      let res: any;
      if (driveConnected) {
        const driveProject = await googleDriveProjects.load(projectId);
        const backendProject = await kernel.projectService.createProject(driveProject.name);
        kernel.api.registerProjectId(projectId, backendProject.id);
        await kernel.projectService.saveProject({ project: driveProject });
        res = {
          ...driveProject,
          id: projectId,
          files: Object.values(driveProject.files),
        };
      } else {
        res = await kernel.projectService.loadProject({ projectId });
      }
      
      // Reconstruct file structure nicely
      const loadedFiles: Record<string, HDLFile> = {};
      const filesArray = Array.isArray(res.files) 
        ? res.files 
        : (res.files ? Object.values(res.files) : []);
      
      const decodeBase64 = (b64: string): string => {
        try {
          const binString = atob(b64);
          const bytes = Uint8Array.from(binString, (m) => m.codePointAt(0)!);
          return new TextDecoder().decode(bytes);
        } catch {
          try {
            return atob(b64);
          } catch {
            return b64;
          }
        }
      };

      filesArray.forEach((f: any) => {
        const ext = f.path.split('.').pop() || 'v';
        loadedFiles[f.path] = {
          name: f.path.split('/').pop() || f.path,
          path: f.path,
          content: driveConnected ? f.content : decodeBase64(f.content),
          language: ext as any,
          isTestbench: f.isTestbench ?? f.path.includes('tb')
        };
      });

      const loadedProject: FPGAProject = {
        id: res.id || res.project?.id,
        name: res.name || res.project?.name || 'Project',
        boardId: res.boardId || res.project?.boardId || 'basys3',
        componentId: res.componentId || res.project?.componentId || '',
        files: loadedFiles,
        activeFilePath: Object.keys(loadedFiles)[0] || null,
        openFilePaths: Object.keys(loadedFiles),
        topModule: res.topModule || res.project?.topModule,
        settings: res.settings || res.project?.settings || {
          optimization: 'balanced',
          timescale: '1ns/1ps',
          maxDurationNs: 1000,
          frequencyHz: 100_000_000,
        }
      };

      setProjectNameStore(loadedProject.name);
      onProjectLoaded(loadedProject);
      setActivePerspective('hdl');
      onClose();
    } catch (e) {
      console.error('[ProjectManager] Error loading project', e);
      setErrorMessage(e instanceof Error ? e.message : 'Failed to load project.');
    }
  };

  const handleRenameProject = async (projectId: string) => {
    if (!editingName.trim()) return;
    try {
      if (driveConnected) {
        await googleDriveProjects.rename(projectId, editingName.trim());
      } else {
        await kernel.projectService.renameProject(projectId, editingName.trim());
      }
      setRenamingId(null);
      setEditingName('');
      loadProjects();
    } catch (e) {
      console.error('[ProjectManager] Error renaming project', e);
      setErrorMessage(e instanceof Error ? e.message : 'Failed to rename project.');
    }
  };

  const handleCloneProject = async (projectId: string) => {
    if (!cloneName.trim()) return;
    try {
      if (driveConnected) {
        const source = await googleDriveProjects.load(projectId);
        const backendProject = await kernel.projectService.createProject(cloneName.trim());
        const clone = { ...source, id: backendProject.id, name: cloneName.trim() };
        await kernel.projectService.saveProject({ project: clone });
        const driveClone = await googleDriveProjects.create(clone);
        kernel.api.registerProjectId(driveClone.id, backendProject.id);
        await kernel.projectService.saveProject({ project: { ...clone, id: driveClone.id } });
      } else {
        await kernel.projectService.cloneProject(projectId, cloneName.trim());
      }
      setCloningId(null);
      setCloneName('');
      loadProjects();
    } catch (e) {
      console.error('[ProjectManager] Error cloning project', e);
      setErrorMessage(e instanceof Error ? e.message : 'Failed to clone project.');
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    if (confirm('Are you absolutely sure you want to delete this project? This action is irreversible.')) {
      try {
        if (driveConnected) {
          await googleDriveProjects.delete(projectId);
        } else {
          await kernel.projectService.deleteProject(projectId);
        }
        if (selectedProjectId === projectId) {
          setSelectedProjectId(null);
        }
        loadProjects();
      } catch (e) {
        console.error('[ProjectManager] Error deleting project', e);
        setErrorMessage(e instanceof Error ? e.message : 'Failed to delete project.');
      }
    }
  };

  const filteredProjects = projects.filter(p => 
    p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const selectedProjDetail = projects.find(p => p.id === selectedProjectId);

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 backdrop-blur-md transition-opacity">
      <div className="bg-[#0b0f19] border border-slate-800/80 rounded-xl shadow-2xl w-[860px] max-w-[95vw] h-[580px] overflow-hidden flex flex-col font-sans">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800/60 bg-[#060910]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center">
              <Layers size={18} className="text-sky-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">Virtual FPGA Workbench Project Hub</h2>
              <p className="text-[10px] text-slate-500 font-mono mt-0.5">Manage and scale hardware simulations & digital twin cores</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-slate-300 transition-colors cursor-pointer rounded-lg p-1.5 hover:bg-slate-800/40"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Main Split Panels */}
        <div className="flex-1 flex overflow-hidden min-h-0">
          
          {/* LEFT SIDEBAR: Projects List */}
          <div className="w-80 border-r border-slate-800/60 bg-[#060910]/40 flex flex-col">
            
            {/* Search and Create Buttons */}
            <div className="p-4 border-b border-slate-800/40 space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                <span className="truncate text-slate-500">
                  {driveConnected ? `Drive: ${googleUser ?? 'Connected'}` : 'Guest projects: temporary backend storage'}
                </span>
                {!driveConnected && (
                  <button onClick={handleConnectDrive} className="shrink-0 text-sky-400 hover:text-sky-300">
                    Connect Google Drive
                  </button>
                )}
              </div>
              <div className="relative">
                <Search size={13} className="absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="text"
                  placeholder="Search virtual systems..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-950/80 border border-slate-800 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-sky-500/50 placeholder-slate-600"
                />
              </div>

              <button
                onClick={() => setMode('create')}
                className="w-full bg-sky-600/10 hover:bg-sky-600/20 text-sky-400 border border-sky-500/20 rounded-lg py-1.5 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <FolderPlus size={14} />
                <span>Create New System</span>
              </button>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1 scrollbar-thin">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-12 text-slate-500 gap-2">
                  <Loader2 size={20} className="animate-spin text-sky-400" />
                  <span className="text-[10px] font-mono">Syncing digital twin registries...</span>
                </div>
              ) : filteredProjects.length === 0 ? (
                <div className="text-center py-12 text-slate-600 italic text-[11px] font-mono">
                  No projects found.
                </div>
              ) : (
                filteredProjects.map(proj => {
                  const isSelected = proj.id === selectedProjectId;
                  const isCurrent = currentProject && proj.id === currentProject.id;
                  const filesCount = proj.files ? Object.keys(proj.files).length : 0;
                  
                  return (
                    <div
                      key={proj.id}
                      onClick={() => {
                        setSelectedProjectId(proj.id);
                        setMode('details');
                      }}
                      className={`group p-3 rounded-lg flex flex-col gap-1 transition-all cursor-pointer border relative ${
                        isSelected 
                          ? 'bg-[#121927] border-sky-500/40 text-white' 
                          : 'bg-slate-950/30 border-transparent hover:bg-slate-950/60 text-slate-300'
                      }`}
                    >
                      {/* Active indicator */}
                      {isCurrent && (
                        <span className="absolute top-2 right-2 bg-emerald-500/10 text-emerald-400 text-[8px] font-bold uppercase font-mono px-1.5 py-0.5 rounded border border-emerald-500/20 shadow-sm">
                          Active Core
                        </span>
                      )}

                      <div className="flex items-center gap-2 pr-12">
                        <Folder size={14} className={isSelected ? 'text-sky-400' : 'text-slate-500'} />
                        <span className="font-semibold text-xs truncate max-w-[160px]">{proj.name}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[9px] text-slate-500 font-mono mt-1">
                        <span>ID: {proj.id.replace('p_', '')}</span>
                        <span>•</span>
                        <span>{filesCount} Files</span>
                      </div>

                      {/* Project item quick control buttons */}
                      <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={(e) => { e.stopPropagation(); handleOpenProject(proj.id); }}
                          title="Open system"
                          className="p-1 rounded bg-[#0b0f19] text-sky-400 hover:text-sky-300 border border-slate-800"
                        >
                          <Eye size={11} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setCloningId(proj.id); setCloneName(`${proj.name}_clone`); }}
                          title="Clone system"
                          className="p-1 rounded bg-[#0b0f19] text-amber-400 hover:text-amber-300 border border-slate-800"
                        >
                          <Copy size={11} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setRenamingId(proj.id); setEditingName(proj.name); }}
                          title="Rename system"
                          className="p-1 rounded bg-[#0b0f19] text-indigo-400 hover:text-indigo-300 border border-slate-800"
                        >
                          <Edit3 size={11} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDeleteProject(proj.id); }}
                          title="Delete system"
                          className="p-1 rounded bg-[#0b0f19] text-rose-500 hover:text-rose-400 border border-slate-800"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            {errorMessage && (
              <div role="alert" className="border-t border-rose-500/20 bg-rose-500/5 px-3 py-2 text-[10px] text-rose-300">
                {errorMessage}
              </div>
            )}
          </div>

          {/* RIGHT SIDE: Action details pane */}
          <div className="flex-1 bg-[#04060b]/40 overflow-y-auto p-6 scrollbar-thin">
            
            {/* 1. CREATION MODE */}
            {mode === 'create' && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <FolderPlus size={16} className="text-sky-400" />
                    <span>Spin Up Virtual System Core</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono mt-1">Configure parameters for your next system mapping.</p>
                </div>

                <div className="space-y-4 max-w-md">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                      System Name
                    </label>
                    <input
                      type="text"
                      value={newProjName}
                      onChange={e => setNewProjName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-sky-500/60"
                      placeholder="e.g. counter_module"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                      Design Template / Real Project Preset
                    </label>
                    <select
                      value={selectedTemplateId}
                      onChange={e => {
                        setSelectedTemplateId(e.target.value);
                        const t = DESIGN_TEMPLATES.find(temp => temp.id === e.target.value);
                        if (t) {
                          setNewProjName(t.name.split('. ').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '_') || '');
                        } else {
                          setNewProjName('new_fpga_project');
                        }
                      }}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-sky-500/60"
                    >
                      <option value="custom">Blank Canvas (Default Assign led = sw)</option>
                      {DESIGN_TEMPLATES.map(t => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                    {selectedTemplateId !== 'custom' && (
                      <p className="text-[10px] text-slate-500 font-mono mt-1.5 leading-relaxed bg-[#121927]/30 border border-slate-800/40 rounded p-2">
                        {DESIGN_TEMPLATES.find(t => t.id === selectedTemplateId)?.description}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                      Target FPGA Board Twin
                    </label>
                    <div className="grid grid-cols-1 gap-2.5">
                      {BOARD_OPTIONS.map(b => (
                        <div
                          key={b.id}
                          onClick={() => setNewProjBoard(b.id)}
                          className={`p-3 rounded-lg border cursor-pointer flex justify-between items-center transition-all ${
                            newProjBoard === b.id
                              ? 'bg-sky-500/5 border-sky-500/55'
                              : 'bg-slate-950/40 border-slate-900 hover:border-slate-800'
                          }`}
                        >
                          <div className="flex flex-col gap-0.5">
                            <span className="text-xs font-semibold text-white">{b.name}</span>
                            <span className="text-[9px] text-slate-500 font-mono">{b.device} ({b.family})</span>
                          </div>
                          <CpuIcon size={14} className={newProjBoard === b.id ? 'text-sky-400' : 'text-slate-600'} />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 flex gap-3">
                    <button
                      onClick={handleCreateProject}
                      className="flex-1 bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs py-2 px-4 rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-all"
                    >
                      <span>Bootstrap system</span>
                      <ArrowRight size={14} />
                    </button>
                    <button
                      onClick={() => setMode('details')}
                      className="px-4 py-2 bg-slate-900 border border-slate-800 rounded-lg text-slate-400 text-xs hover:text-white transition-all cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 2. DETAILS MODE */}
            {mode === 'details' && selectedProjDetail && (
              <div className="space-y-6">
                
                {/* Upper banner */}
                <div className="border-b border-slate-800/40 pb-5">
                  <div className="flex justify-between items-start gap-4">
                    <div>
                      <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                        <Cpu size={15} className="text-sky-400" />
                        <span>{selectedProjDetail.name}</span>
                      </h3>
                      <p className="text-[10px] text-slate-500 font-mono mt-1">Virtual environment UUID: {selectedProjDetail.id}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleOpenProject(selectedProjDetail.id)}
                        className="bg-sky-500 hover:bg-sky-400 text-[#070b13] font-bold text-[11px] py-1.5 px-3.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
                      >
                        <span>Activate Twin Core</span>
                        <ArrowRight size={12} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Main Specs Table */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-slate-950/40 border border-slate-800/50 p-4 rounded-xl space-y-3">
                    <h4 className="text-[10px] font-bold text-sky-400 uppercase tracking-widest font-mono">Twin Architecture Specification</h4>
                    
                    <div className="space-y-2.5 text-[11px] font-mono">
                      <div className="flex justify-between border-b border-slate-900 pb-2">
                        <span className="text-slate-500">Target FPGA Devboard</span>
                        <span className="text-slate-350 font-bold">Basys 3 (Artix-7)</span>
                      </div>
                      <div className="flex justify-between border-b border-slate-900 pb-2">
                        <span className="text-slate-500">Fabric Target ID</span>
                        <span className="text-slate-350 font-bold">XC7A35T-1CPG236</span>
                      </div>
                      <div className="flex justify-between border-b border-slate-900 pb-2">
                        <span className="text-slate-500">Core Clock Frequency</span>
                        <span className="text-slate-350 font-bold">100 MHz</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">ROM Size Limits</span>
                        <span className="text-emerald-500 font-bold">35K Logic Cells</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-slate-950/40 border border-slate-800/50 p-4 rounded-xl space-y-3">
                    <h4 className="text-[10px] font-bold text-sky-400 uppercase tracking-widest font-mono">RTL Files in Memory Map</h4>
                    
                    <div className="overflow-y-auto max-h-[120px] pr-2 space-y-1.5">
                      {selectedProjDetail.files && Object.keys(selectedProjDetail.files).map(filePath => {
                        const file = selectedProjDetail.files[filePath];
                        return (
                          <div key={filePath} className="flex justify-between items-center text-[10px] font-mono bg-slate-950/60 border border-slate-900 rounded px-2.5 py-1">
                            <span className="text-slate-400 truncate max-w-[150px]">{file.name ?? filePath.split('/').pop()}</span>
                            <span className="text-[9px] text-slate-600 bg-slate-950 px-1 py-0.2 rounded uppercase">{file.language || 'verilog'}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Additional controls like Rename/Clone/Delete inside view */}
                <div className="bg-slate-950/20 border border-slate-800/40 p-4 rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <ShieldAlert size={15} className="text-slate-500" />
                    <div>
                      <h4 className="text-xs font-semibold text-slate-300">System Core Administration</h4>
                      <p className="text-[10px] text-slate-500 mt-0.5">Rename, clone, or completely purge this configuration core from memory.</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => { setCloningId(selectedProjDetail.id); setCloneName(`${selectedProjDetail.name}_clone`); }}
                      className="px-3 py-1.5 bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-lg text-slate-400 hover:text-white transition-all cursor-pointer text-xs flex items-center gap-1.5"
                    >
                      <Copy size={12} />
                      <span>Clone</span>
                    </button>
                    <button
                      onClick={() => { setRenamingId(selectedProjDetail.id); setEditingName(selectedProjDetail.name); }}
                      className="px-3 py-1.5 bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-lg text-slate-400 hover:text-white transition-all cursor-pointer text-xs flex items-center gap-1.5"
                    >
                      <Edit3 size={12} />
                      <span>Rename</span>
                    </button>
                    <button
                      onClick={() => handleDeleteProject(selectedProjDetail.id)}
                      className="px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/20 rounded-lg text-rose-400 hover:text-rose-300 transition-all cursor-pointer text-xs flex items-center gap-1.5"
                    >
                      <Trash2 size={12} />
                      <span>Purge</span>
                    </button>
                  </div>
                </div>

              </div>
            )}

            {/* 3. Empty/Fallback selected state details */}
            {mode === 'details' && !selectedProjDetail && (
              <div className="flex flex-col items-center justify-center py-20 text-slate-500 gap-3 text-center">
                <Sparkles size={24} className="text-slate-600 animate-pulse" />
                <span className="text-xs font-mono">No project selected.<br />Select a system from the left panel or register a new one.</span>
              </div>
            )}

          </div>

        </div>

      </div>

      {/* RENAME DIALOG MODAL SUB-POPUP */}
      {renamingId && (
        <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0b0f19] border border-slate-800 rounded-xl p-5 shadow-2xl w-96 space-y-4">
            <div>
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">Rename system configuration</h3>
              <p className="text-[10px] text-slate-500 font-mono">Apply new identity descriptor to virtual core ID.</p>
            </div>
            <input
              type="text"
              value={editingName}
              onChange={e => setEditingName(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
            />
            <div className="flex justify-end gap-2.5 pt-1.5">
              <button
                onClick={() => handleRenameProject(renamingId)}
                className="px-4 py-1.5 bg-indigo-500 hover:bg-indigo-400 text-slate-950 text-xs font-bold rounded-lg transition-colors cursor-pointer"
              >
                Confirm
              </button>
              <button
                onClick={() => setRenamingId(null)}
                className="px-4 py-1.5 bg-slate-900 border border-slate-800 text-slate-400 hover:text-white text-xs rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CLONE DIALOG MODAL SUB-POPUP */}
      {cloningId && (
        <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0b0f19] border border-slate-800 rounded-xl p-5 shadow-2xl w-96 space-y-4">
            <div>
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">Clone System core map</h3>
              <p className="text-[10px] text-slate-500 font-mono">Duplicate current bitstream configuration and constraints map.</p>
            </div>
            <input
              type="text"
              value={cloneName}
              onChange={e => setCloneName(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
            />
            <div className="flex justify-end gap-2.5 pt-1.5">
              <button
                onClick={() => handleCloneProject(cloningId)}
                className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg transition-colors cursor-pointer"
              >
                Clone Core
              </button>
              <button
                onClick={() => setCloningId(null)}
                className="px-4 py-1.5 bg-slate-900 border border-slate-800 text-slate-400 hover:text-white text-xs rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
