`timescale 1ns/1ps
module traffic_fsm_tb;
  reg clk, rst; wire [1:0] light;
  traffic_fsm uut(.clk(clk), .rst(rst), .light(light));
  initial clk = 0;
  always #5 clk = ~clk;
  initial begin
    $dumpfile("simulation.vcd"); $dumpvars(0, traffic_fsm_tb);
    rst=1;#20; rst=0;#500; $finish;
  end
endmodule