// top_tb.v - Testbench for 4-bit Binary Counter example design
`timescale 1ns / 1ps

module top_tb;
    reg clk;
    reg reset;
    reg enable;
    wire [3:0] count;

    top uut (
        .clk(clk),
        .reset(reset),
        .enable(enable),
        .count(count)
    );

    always #5 clk = ~clk;

    initial begin
        clk = 0;
        reset = 1;
        enable = 0;
        #20;
        reset = 0;
        enable = 1;
        #100;
        enable = 0;
        #20;
        $finish;
    end

endmodule
