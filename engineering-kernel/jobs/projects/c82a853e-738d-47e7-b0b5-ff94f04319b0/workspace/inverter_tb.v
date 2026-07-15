`timescale 1ns/1ps
module inverter_tb;
  reg a; wire y;
  inverter uut(.a(a), .y(y));
  initial begin
    $dumpfile("simulation.vcd"); $dumpvars(0, inverter_tb);
    a = 0; #10; a = 1; #10; $finish;
  end
endmodule