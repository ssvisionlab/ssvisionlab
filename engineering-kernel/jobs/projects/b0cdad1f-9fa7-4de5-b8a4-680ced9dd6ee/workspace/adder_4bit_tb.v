`timescale 1ns/1ps
module adder_4bit_tb;
  reg [3:0] a, b; wire [4:0] sum;
  adder_4bit uut(.a(a), .b(b), .sum(sum));
  initial begin
    $dumpfile("simulation.vcd"); $dumpvars(0, adder_4bit_tb);
    a=4'd3;b=4'd5;#10; a=4'd15;b=4'd1;#10; a=4'd0;b=4'd0;#10; $finish;
  end
endmodule