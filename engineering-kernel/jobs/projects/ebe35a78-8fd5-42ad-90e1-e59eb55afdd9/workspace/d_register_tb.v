`timescale 1ns/1ps
module d_register_tb;
  reg clk, rst; reg [7:0] d; wire [7:0] q;
  d_register uut(.clk(clk), .rst(rst), .d(d), .q(q));
  initial clk = 0;
  always #5 clk = ~clk;
  initial begin
    $dumpfile("simulation.vcd"); $dumpvars(0, d_register_tb);
    rst=1;d=8'h00;#20; rst=0;d=8'hAA;#20; d=8'h55;#20; $finish;
  end
endmodule