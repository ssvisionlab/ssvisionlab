`timescale 1ns/1ps
module buffer_tb;
  reg a;
  wire y;
  buffer uut(.a(a), .y(y));
  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, buffer_tb);
    a = 0; #10;
    a = 1; #10;
    $finish;
  end
endmodule