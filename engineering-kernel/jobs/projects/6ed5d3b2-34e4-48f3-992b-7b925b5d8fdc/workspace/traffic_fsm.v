module traffic_fsm(
  input wire clk,
  input wire rst,
  output reg [1:0] light
);
  localparam RED = 2'b00, YELLOW = 2'b01, GREEN = 2'b10;
  reg [1:0] state;
  reg [3:0] timer;
  always @(posedge clk or posedge rst) begin
    if (rst) begin
      state <= RED; timer <= 0; light <= RED;
    end else begin
      timer <= timer + 1;
      case(state)
        RED: begin light <= RED; if (timer == 4'd10) begin state <= GREEN; timer <= 0; end end
        GREEN: begin light <= GREEN; if (timer == 4'd8) begin state <= YELLOW; timer <= 0; end end
        YELLOW: begin light <= YELLOW; if (timer == 4'd3) begin state <= RED; timer <= 0; end end
        default: begin state <= RED; timer <= 0; end
      endcase
    end
  end
endmodule