`timescale 1ns/1ps
module decoder_7seg_tb;
  reg [3:0] bcd; wire [6:0] seg;
  decoder_7seg uut(.bcd(bcd), .seg(seg));
  initial begin
    $dumpfile("simulation.vcd"); $dumpvars(0, decoder_7seg_tb);
    bcd=4'd0;#10; bcd=4'd5;#10; bcd=4'd9;#10; $finish;
  end
endmodule