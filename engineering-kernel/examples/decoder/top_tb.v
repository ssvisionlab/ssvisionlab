// top_tb.v - Testbench for 7-Segment Hex Decoder example design
`timescale 1ns / 1ps

module top_tb;
    reg  [3:0] sw;
    wire [6:0] seg;

    top uut (
        .sw(sw),
        .seg(seg)
    );

    initial begin
        sw = 4'h0; #10;
        sw = 4'h5; #10;
        sw = 4'hA; #10;
        sw = 4'hF; #10;
        $finish;
    end

endmodule
