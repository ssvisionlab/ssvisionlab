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