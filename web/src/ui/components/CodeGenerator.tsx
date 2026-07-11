import { useState, useEffect } from 'react';
import { FileText, Copy, Check, Settings, Server } from 'lucide-react';

export const PLAYGROUND_PROJECTS = [
  { 
    id: 'blinky_f103', 
    family: 'stm32',
    name: 'GPIO Register Blinky', 
    target: 'STM32F103 (Blue Pill)', 
    core: 'Cortex-M3', 
    flash: '64K', 
    ram: '20K', 
    led: 'GPIOC Pin 13', 
    desc: 'Configure GPIO base registers on the Blue Pill to toggle Pin PC13 from scratch.' 
  },
  { 
    id: 'usart_f401', 
    family: 'stm32',
    name: 'USART Serial Echo', 
    target: 'STM32F401 (Nucleo)', 
    core: 'Cortex-M4', 
    flash: '512K', 
    ram: '96K', 
    led: 'GPIOA Pin 5', 
    desc: 'Set up serial peripheral clocks and pin alternate functions on the F401 Nucleo to echo back characters.' 
  },
  { 
    id: 'timer_f446', 
    family: 'stm32',
    name: 'TIM2 Delay Interrupt', 
    target: 'STM32F446RE (Nucleo)', 
    core: 'Cortex-M4', 
    flash: '512K', 
    ram: '128K', 
    led: 'GPIOA Pin 5', 
    desc: 'Configure hardware Timer 2 interrupts at a precise 1Hz rate on your target F446RE board.' 
  },
  { 
    id: 'blinky_esp32', 
    family: 'esp32',
    name: 'GPIO Led Toggle', 
    target: 'ESP32 (DevKit v4)', 
    core: 'Xtensa Dual-Core LX6', 
    flash: '4M', 
    ram: '520K', 
    led: 'GPIO Pin 2 (Blue)', 
    desc: 'Configure register-level ESP32 GPIO Matrix registers to toggle the onboard blue LED.' 
  },
  { 
    id: 'wifi_esp32', 
    family: 'esp32',
    name: 'Wi-Fi AP Initializer', 
    target: 'ESP32 (DevKit v4)', 
    core: 'Xtensa Dual-Core LX6', 
    flash: '4M', 
    ram: '520K', 
    led: 'GPIO Pin 2 (Blue)', 
    desc: 'Set up WiFi baseband hardware to initialize a local secure Access Point.' 
  },
  { 
    id: 'blinky_uno', 
    family: 'avr',
    name: 'GPIO PB5 Register Blinky', 
    target: 'ATmega328P (Arduino Uno)', 
    core: 'AVR 8-Bit', 
    flash: '32K', 
    ram: '2K', 
    led: 'PORTB Pin 5 (D13)', 
    desc: 'Manipulate 8-bit DDRB and PORTB registers directly to blink the built-in yellow D13 LED.' 
  },
  {
    id: 'gate_basys3',
    family: 'fpga',
    name: 'Combinational Logic Gates',
    target: 'Digilent Basys 3 (Artix-7)',
    core: 'Artix-7 XC7A35T',
    flash: '32M (Quad-SPI)',
    ram: '1.8M (Block RAM)',
    led: 'LD0, LD1, LD2 (Green)',
    desc: 'Write Verilog to route fundamental gates (AND, OR, XOR) between switches and LEDs on Basys 3.'
  },
  {
    id: 'counter_basys3',
    family: 'fpga',
    name: '4-Bit Clock Counter',
    target: 'Digilent Basys 3 (Artix-7)',
    core: 'Artix-7 XC7A35T',
    flash: '32M (Quad-SPI)',
    ram: '1.8M (Block RAM)',
    led: '7-Segment & LD0-LD3',
    desc: 'Implement a sequential 4-bit binary up-counter triggered by pushbutton clock edges.'
  },
  {
    id: 'decoder_basys3',
    family: 'fpga',
    name: '7-Segment Hex Decoder',
    target: 'Digilent Basys 3 (Artix-7)',
    core: 'Artix-7 XC7A35T',
    flash: '32M (Quad-SPI)',
    ram: '1.8M (Block RAM)',
    led: '7-Segment Display',
    desc: 'Decode 4-bit switch selections into segment lines to display hex values (0-F) on the display.'
  }
];

const CODE_DATABASE = {
  // Blank Custom Templates
  custom_uno: {
    main: `// Custom Arduino Uno sketch
void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}`,
    startup: `// startup.S (Optional ASM setup)
.section .init9
call main
jmp exit`,
    linker: `// Memory Layout info for ATmega328P`
  },
  custom_stm32: {
    main: `// Custom STM32 Blue Pill (Bare-Metal C)
#include <stdint.h>
#define RCC_APB2ENR   *(volatile uint32_t*)(0x40021018)
#define GPIOC_CRH     *(volatile uint32_t*)(0x40011004)
#define GPIOC_ODR     *(volatile uint32_t*)(0x4001100c)

int main(void) {
    RCC_APB2ENR |= (1 << 4); // Enable Port C clock
    GPIOC_CRH &= ~(0xF << 20);
    GPIOC_CRH |= (0x2 << 20); // Pin 13 2MHz output
    
    while(1) {
        GPIOC_ODR ^= (1 << 13);
        for(volatile int i=0; i<300000; i++);
    }
}`,
    startup: `// startup.c`,
    linker: `// Linker sections`
  },
  custom_esp32: {
    main: `// Custom ESP32 ESP-IDF template
#include <stdio.h>

void app_main(void) {
    printf("Initializing Custom ESP32 Workspace...\\n");
    // Write ESP-IDF code here
}`,
    startup: `// Bootloader startup`,
    linker: `// dynamic partitions`
  },
  custom_basys3: {
    main: `// Custom FPGA design module
module custom_design (
    input  wire [15:0] sw,
    output wire [15:0] led
);
    
    // Wire custom logic assignments here
    assign led[0] = sw[0] ^ sw[1];

endmodule`,
    startup: `## pins.xdc constraints`,
    linker: `// design_tb.v Verilog Testbench`
  },

  // Fixed Projects templates
  blinky_f103: {
    linker: `/* Linker Script for STM32F103 (Blue Pill) */
ENTRY(Reset_Handler)
MEMORY {
  FLASH (rx)      : ORIGIN = 0x08000000, LENGTH = 64K
  SRAM (rwx)      : ORIGIN = 0x20000000, LENGTH = 20K
}
SECTIONS {
  .text : {
    KEEP(*(.isr_vector))
    *(.text) *(.rodata)
    _etext = .;
  } > FLASH
  _sidata = LOADADDR(.data);
  .data : { _sdata = .; *(.data); _edata = .; } > SRAM AT > FLASH
  .bss : { _sbss = .; *(.bss) *(COMMON); _ebss = .; } > SRAM
  ._user_stack : { . = . + 0x800; _estack = .; } > SRAM
}`,
    startup: `/* Startup file for STM32F103 */
#include <stdint.h>
extern uint32_t _estack, _etext, _sdata, _edata, _sidata, _sbss, _ebss;

void Reset_Handler(void) {
    uint32_t* src = &_sidata;
    uint32_t* dest = &_sdata;
    while(dest < &_edata) *dest++ = *src++;
    dest = &_sbss;
    while(dest < &_ebss) *dest++ = 0;
    main();
    while(1);
}`,
    main: `/* main.c - Register Blinky for STM32F103 (GPIOC 13) */
#include <stdint.h>
#define RCC_APB2ENR   *(volatile uint32_t*)(0x40021018)
#define GPIOC_CRH     *(volatile uint32_t*)(0x40011004)
#define GPIOC_ODR     *(volatile uint32_t*)(0x4001100c)

int main(void) {
    RCC_APB2ENR |= (1 << 4);    // Enable GPIOC Clock
    GPIOC_CRH &= ~(0xF << 20);   // Clear Pin 13 Mode
    GPIOC_CRH |= (0x2 << 20);    // Output 2MHz
    
    while(1) {
        GPIOC_ODR ^= (1 << 13);  // Toggle PC13
        for(volatile int i=0; i<300000; i++);
    }
}`
  },
  usart_f401: {
    linker: `/* Linker Script for STM32F401 */
ENTRY(Reset_Handler)
MEMORY {
  FLASH (rx)      : ORIGIN = 0x08000000, LENGTH = 512K
  SRAM (rwx)      : ORIGIN = 0x20000000, LENGTH = 96K
}
SECTIONS {
  .text : { KEEP(*(.isr_vector)) *(.text) } > FLASH
  .data : { *(.data) } > SRAM AT > FLASH
}`,
    startup: `void Reset_Handler(void) { main(); }`,
    main: `/* main.c - USART2 Echo for STM32F401 (PA2=TX, PA3=RX) */
#include <stdint.h>
#define RCC_AHB1ENR   *(volatile uint32_t*)(0x40023830)
#define RCC_APB1ENR   *(volatile uint32_t*)(0x40023840)
#define GPIOA_MODER   *(volatile uint32_t*)(0x40020000)
#define GPIOA_AFRL    *(volatile uint32_t*)(0x40020020)
#define USART2_SR     *(volatile uint32_t*)(0x40004400)
#define USART2_DR     *(volatile uint32_t*)(0x40004404)
#define USART2_BRR    *(volatile uint32_t*)(0x40004408)
#define USART2_CR1    *(volatile uint32_t*)(0x4000440c)

void uart_init(void) {
    RCC_AHB1ENR |= 1;           // GPIOA clock
    RCC_APB1ENR |= (1 << 17);    // USART2 clock
    GPIOA_MODER |= (2 << 4) | (2 << 6);
    GPIOA_AFRL |= (7 << 8) | (7 << 12);
    USART2_BRR = 0x8B;           // 115200 Baud @ 16MHz
    USART2_CR1 |= (1 << 3) | (1 << 2) | (1 << 13);
}

int main(void) {
    uart_init();
    while(1) {
        while (!(USART2_SR & (1 << 5)));
        char c = USART2_DR;
        while (!(USART2_SR & (1 << 7)));
        USART2_DR = c;
    }
}`
  },
  timer_f446: {
    linker: `/* Linker Script for STM32F446RE */
ENTRY(Reset_Handler)
MEMORY {
  FLASH (rx)      : ORIGIN = 0x08000000, LENGTH = 512K
  SRAM (rwx)      : ORIGIN = 0x20000000, LENGTH = 128K
}
SECTIONS {
  .text : { KEEP(*(.isr_vector)) *(.text) } > FLASH
  .data : { _sdata = .; *(.data); _edata = .; } > SRAM AT > FLASH
}`,
    startup: `/* Vector Table containing TIM2 handler */
void Reset_Handler(void);
void TIM2_IRQHandler(void);
__attribute__((section(".isr_vector")))
uint32_t* isr_vector[] = { (uint32_t*)0x20020000, (uint32_t*)&Reset_Handler, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, (uint32_t*)&TIM2_IRQHandler };
void Reset_Handler(void) { main(); }`,
    main: `/* main.c - TIM2 1Hz Interrupt Delay Blinky for STM32F446RE */
#include <stdint.h>
#define RCC_AHB1ENR   *(volatile uint32_t*)(0x40023830)
#define RCC_APB1ENR   *(volatile uint32_t*)(0x40023840)
#define GPIOA_MODER   *(volatile uint32_t*)(0x40020000)
#define GPIOA_ODR     *(volatile uint32_t*)(0x40020014)
#define TIM2_CR1      *(volatile uint32_t*)(0x40000000)
#define TIM2_DIER     *(volatile uint32_t*)(0x4000000c)
#define TIM2_SR       *(volatile uint32_t*)(0x40000010)
#define TIM2_PSC      *(volatile uint32_t*)(0x40000028)
#define TIM2_ARR      *(volatile uint32_t*)(0x4000002C)
#define NVIC_ISER0    *(volatile uint32_t*)(0xE000E100)

void tim2_init(void) {
    RCC_AHB1ENR |= 1; RCC_APB1ENR |= 1;
    GPIOA_MODER |= (1 << 10);
    TIM2_PSC = 16000 - 1;
    TIM2_ARR = 1000 - 1;
    TIM2_DIER |= 1;
    NVIC_ISER0 |= (1 << 28);
    TIM2_CR1 |= 1;
}
void TIM2_IRQHandler(void) {
    if (TIM2_SR & 1) {
        TIM2_SR &= ~1;
        GPIOA_ODR ^= (1 << 5);
    }
}
int main(void) { tim2_init(); while(1) { __asm("wfi"); } }`
  },
  blinky_esp32: {
    linker: `/* ESP32 Partition segments */
MEMORY {
  IRAM (rx) : ORIGIN = 0x40080000, LENGTH = 128K
  DRAM (rw) : ORIGIN = 0x3FFB0000, LENGTH = 176K
}`,
    startup: `void call_start_cpu0(void) { app_main(); }`,
    main: `/* main.c - ESP32 Register GPIO Blinky */
#include <stdint.h>
#define DR_REG_GPIO_BASE        0x3FF44000
#define GPIO_ENABLE_REG        *(volatile uint32_t*)(DR_REG_GPIO_BASE + 0x20)
#define GPIO_OUT_REG           *(volatile uint32_t*)(DR_REG_GPIO_BASE + 0x04)

void delay_ms(uint32_t ms) {
    for (volatile int i = 0; i < ms * 4000; i++) __asm__("nop");
}
void app_main(void) {
    GPIO_ENABLE_REG |= (1 << 2);
    while(1) {
        GPIO_OUT_REG ^= (1 << 2);
        delay_ms(500);
    }
}`
  },
  wifi_esp32: {
    linker: `MEMORY { IRAM (rx) : ORIGIN = 0x40080000, LENGTH = 128K }`,
    startup: `void call_start_cpu0(void) { app_main(); }`,
    main: `/* main.c - ESP32 Wi-Fi AP Initializer */
#include "esp_wifi.h"
#include "esp_event.h"
#include "nvs_flash.h"

void app_main(void) {
    nvs_flash_init();
    esp_netif_init();
    esp_event_loop_create_default();
    esp_netif_create_default_wifi_ap();
    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
    esp_wifi_init(&cfg);
    wifi_config_t wifi_config = {
        .ap = {
            .ssid = "SS_Vision_Lab_AP",
            .ssid_len = 17,
            .password = "12345678",
            .max_connection = 4,
            .authmode = WIFI_AUTH_WPA2_PSK
        },
    };
    esp_wifi_set_mode(WIFI_MODE_AP);
    esp_wifi_set_config(WIFI_IF_AP, &wifi_config);
    esp_wifi_start();
}`
  },
  blinky_uno: {
    linker: `/* AVR ATmega328P Memory Mapping */
/* Flash size: 32KB starting at 0x0000 */
/* SRAM size: 2KB starting at 0x0100 */`,
    startup: `/* AVR startup execution points to main */
.section .init9
call main
jmp exit`,
    main: `/* main.c - ATmega328P Register Blinky */
#include <avr/io.h>
#include <util/delay.h>

int main(void) {
    DDRB |= (1 << PB5); // Pin 13 Output
    while(1) {
        PORTB ^= (1 << PB5);
        _delay_ms(500);
    }
    return 0;
}`
  },
  gate_basys3: {
    linker: `// design_tb.v - Verilog Testbench for logic gates verification
module logic_gates_tb;
    reg [3:0] sw;
    wire [2:0] led;

    // Instantiate Unit Under Test
    logic_gates uut (
        .sw(sw),
        .led(led)
    );

    initial begin
        $monitor("At time %t, SW=%b, LED=%b", $time, sw, led);
        
        sw = 4'b0000; #10;
        sw = 4'b0011; #10; // sw[0] and sw[1] high -> led[0] high
        sw = 4'b1100; #10; // sw[2] or sw[3] high -> led[1] high
        sw = 4'b0101; #10; // sw[0] xor sw[2] high -> led[2] high
        
        $finish;
    end
endmodule`,
    startup: `## pins.xdc - Xilinx Physical Constraints mapping pins
set_property PACKAGE_PIN V17 [get_ports {sw[0]}]
set_property IOSTANDARD LVCMOS33 [get_ports {sw[0]}]
set_property PACKAGE_PIN V16 [get_ports {sw[1]}]
set_property IOSTANDARD LVCMOS33 [get_ports {sw[1]}]
set_property PACKAGE_PIN W16 [get_ports {sw[2]}]
set_property IOSTANDARD LVCMOS33 [get_ports {sw[2]}]
set_property PACKAGE_PIN W17 [get_ports {sw[3]}]
set_property IOSTANDARD LVCMOS33 [get_ports {sw[3]}]

set_property PACKAGE_PIN U16 [get_ports {led[0]}]
set_property IOSTANDARD LVCMOS33 [get_ports {led[0]}]
set_property PACKAGE_PIN E19 [get_ports {led[1]}]
set_property IOSTANDARD LVCMOS33 [get_ports {led[1]}]
set_property PACKAGE_PIN U19 [get_ports {led[2]}]
set_property IOSTANDARD LVCMOS33 [get_ports {led[2]}]`,
    main: `// design.v - Combinational Logic Gates module for Basys 3
module logic_gates (
    input  wire [3:0] sw,  // 4 switches
    output wire [2:0] led  // 3 LEDs
);

    // Wire fundamental gates from switch inputs to LED outputs
    assign led[0] = sw[0] & sw[1]; // LED0 turns ON if SW0 AND SW1 are ON
    assign led[1] = sw[2] | sw[3]; // LED1 turns ON if SW2 OR SW3 is ON
    assign led[2] = sw[0] ^ sw[2]; // LED2 turns ON if SW0 XOR SW2 is active

endmodule`
  },
  counter_basys3: {
    linker: `// design_tb.v - Verilog Testbench for 4-bit Counter
module binary_counter_tb;
    reg btnC;
    reg btnU;
    wire [3:0] led;

    binary_counter uut (
        .btnC(btnC),
        .btnU(btnU),
        .led(led)
    );

    // Generate simulated clock trigger pulses
    always #5 btnC = ~btnC;

    initial begin
        btnC = 0;
        btnU = 1; #15; // Assert synchronous Reset
        btnU = 0; #80; // Let counter run for multiple cycles
        
        $finish;
    end
endmodule`,
    startup: `## pins.xdc - Constraint maps clock button and LED outputs
set_property PACKAGE_PIN U18 [get_ports btnC]
set_property IOSTANDARD LVCMOS33 [get_ports btnC]
set_property PACKAGE_PIN T18 [get_ports btnU]
set_property IOSTANDARD LVCMOS33 [get_ports btnU]

set_property PACKAGE_PIN U16 [get_ports {led[0]}]
set_property IOSTANDARD LVCMOS33 [get_ports {led[0]}]
set_property PACKAGE_PIN E19 [get_ports {led[1]}]
set_property IOSTANDARD LVCMOS33 [get_ports {led[1]}]
set_property PACKAGE_PIN U19 [get_ports {led[2]}]
set_property IOSTANDARD LVCMOS33 [get_ports {led[2]}]
set_property PACKAGE_PIN V19 [get_ports {led[3]}]
set_property IOSTANDARD LVCMOS33 [get_ports {led[3]}]`,
    main: `// design.v - Sequential 4-Bit Binary Counter for Basys 3
module binary_counter (
    input  wire btnC,       // Center button (clock source)
    input  wire btnU,       // Up button (active-high synchronous reset)
    output reg  [3:0] led   // 4-bit output LEDs
);

    // Triggered on positive edge of the button clock pulse
    always @(posedge btnC) begin
        if (btnU) begin
            led <= 4'b0000;  // Reset counter to zero
        end else begin
            led <= led + 1'b1; // Increment counter
        end
    end

endmodule`
  },
  decoder_basys3: {
    linker: `// design_tb.v - Verilog Testbench for 7-Segment Decoder
module hex_decoder_tb;
    reg [3:0] sw;
    wire [6:0] seg;

    hex_decoder uut (
        .sw(sw),
        .seg(seg)
    );

    initial begin
        $monitor("Input binary=%b -> 7-Seg outputs=%b", sw, seg);
        sw = 4'h0; #10;
        sw = 4'h5; #10;
        sw = 4'hA; #10;
        sw = 4'hF; #10;
        $finish;
    end
endmodule`,
    startup: `## pins.xdc - Mapping switches to 7-segment segment pins
set_property PACKAGE_PIN V17 [get_ports {sw[0]}]
set_property IOSTANDARD LVCMOS33 [get_ports {sw[0]}]
set_property PACKAGE_PIN V16 [get_ports {sw[1]}]
set_property IOSTANDARD LVCMOS33 [get_ports {sw[1]}]
set_property PACKAGE_PIN W16 [get_ports {sw[2]}]
set_property IOSTANDARD LVCMOS33 [get_ports {sw[2]}]
set_property PACKAGE_PIN W17 [get_ports {sw[3]}]
set_property IOSTANDARD LVCMOS33 [get_ports {sw[3]}]

set_property PACKAGE_PIN W7 [get_ports {seg[0]}]
set_property IOSTANDARD LVCMOS33 [get_ports {seg[0]}]
set_property PACKAGE_PIN W6 [get_ports {seg[1]}]
set_property IOSTANDARD LVCMOS33 [get_ports {seg[1]}]
set_property PACKAGE_PIN U8 [get_ports {seg[2]}]
set_property IOSTANDARD LVCMOS33 [get_ports {seg[2]}]
set_property PACKAGE_PIN V8 [get_ports {seg[3]}]
set_property IOSTANDARD LVCMOS33 [get_ports {seg[3]}]
set_property PACKAGE_PIN U5 [get_ports {seg[4]}]
set_property IOSTANDARD LVCMOS33 [get_ports {seg[4]}]
set_property PACKAGE_PIN V5 [get_ports {seg[5]}]
set_property IOSTANDARD LVCMOS33 [get_ports {seg[5]}]
set_property PACKAGE_PIN U7 [get_ports {seg[6]}]
set_property IOSTANDARD LVCMOS33 [get_ports {seg[6]}]`,
    main: `// design.v - Combinational 7-Segment Hex Decoder for Basys 3
module hex_decoder (
    input  wire [3:0] sw,   // 4 switches representing a 4-bit binary nibble (0-15)
    output reg  [6:0] seg   // 7-segment lines driven active-low (cathode)
);

    // Map 4-bit nibble value to active-low 7-segment representations
    always @(*) begin
        case (sw)
            4'h0: seg = 7'b1000000; // Display "0"
            4'h1: seg = 7'b1111001; // Display "1"
            4'h2: seg = 7'b0100100; // Display "2"
            4'h3: seg = 7'b0110000; // Display "3"
            4'h4: seg = 7'b0011001; // Display "4"
            4'h5: seg = 7'b0010010; // Display "5"
            4'h6: seg = 7'b0000010; // Display "6"
            4'h7: seg = 7'b1111000; // Display "7"
            4'h8: seg = 7'b0000000; // Display "8"
            4'h9: seg = 7'b0010000; // Display "9"
            4'hA: seg = 7'b0001000; // Display "A"
            4'hB: seg = 7'b0000011; // Display "b"
            4'hC: seg = 7'b1000110; // Display "C"
            4'hD: seg = 7'b0100001; // Display "d"
            4'hE: seg = 7'b0000110; // Display "E"
            4'hF: seg = 7'b0001110; // Display "F"
            default: seg = 7'b1111111; // Off
        endcase
    end

endmodule`
  }
};

interface CodeGeneratorProps {
  activeProjectId: string;
  onCodeChange?: (code: string, files?: Record<string, string>) => void;
}

export default function CodeGenerator({ activeProjectId, onCodeChange }: CodeGeneratorProps) {
  const [activeTab, setActiveTab] = useState<string>('main');
  const [copied, setCopied] = useState<boolean>(false);
  const [editorCodes, setEditorCodes] = useState<Record<string, string>>({});
  const [compilerUrl, setCompilerUrl] = useState<string>(() => {
    try {
      if (typeof window !== 'undefined') {
        return localStorage.getItem('ss_compiler_url') || 'https://ssvisionlab.onrender.com';
      }
    } catch (e) {
      console.warn('Storage read blocked (likely running in a sandboxed iframe):', e);
    }
    return 'https://ssvisionlab.onrender.com';
  });
  const [showSettings, setShowSettings] = useState<boolean>(false);

  useEffect(() => {
    const projectCode = (CODE_DATABASE as any)[activeProjectId] || (CODE_DATABASE as any)['blinky_f103'];
    setEditorCodes({
      main: projectCode.main || '',
      startup: projectCode.startup || '',
      linker: projectCode.linker || ''
    });
    if (onCodeChange) {
      onCodeChange(projectCode.main || '', {
        main: projectCode.main || '',
        startup: projectCode.startup || '',
        linker: projectCode.linker || ''
      });
    }
  }, [activeProjectId]);

  const codeContent = editorCodes[activeTab] || '';

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setEditorCodes(prev => ({
      ...prev,
      [activeTab]: val
    }));
    if (activeTab === 'main' && onCodeChange) {
      onCodeChange(val, {
        ...editorCodes,
        [activeTab]: val
      });
    } else if (onCodeChange) {
      onCodeChange(editorCodes.main || '', {
        ...editorCodes,
        [activeTab]: val
      });
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(codeContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const activeProjectObj = PLAYGROUND_PROJECTS.find(p => p.id === activeProjectId) || { family: activeProjectId?.includes('basys3') ? 'fpga' : 'stm32', core: 'XC7A35T', flash: '32M', ram: '1.8M', led: 'LD0-LD15' };

  const getTabLabel = (tab: string) => {
    if (activeProjectObj.family === 'fpga' || activeProjectId?.includes('basys3')) {
      if (tab === 'main') return 'design.v';
      if (tab === 'startup') return 'pins.xdc';
      return 'design_tb.v';
    } else {
      if (tab === 'main') return 'main.c';
      if (tab === 'startup') return activeProjectObj.family === 'avr' || activeProjectId?.includes('uno') ? 'vector.S' : 'startup.c';
      return activeProjectObj.family === 'avr' || activeProjectId?.includes('uno') ? 'memory.txt' : 'linker.ld';
    }
  };

  const lineCount = codeContent.split('\n').length;
  const lineNumbers = Array.from({ length: Math.max(lineCount, 1) }, (_, i) => i + 1).join('\n');

  return (
    <div className="flex flex-col h-full bg-[#080d1a] overflow-hidden shadow-lg">
      
      {/* Tabs Header bar */}
      <div className="flex items-center justify-between bg-[#0b1220] border-b border-slate-800/80 px-3 py-2 shrink-0">
        <div className="flex gap-1 rounded-lg border border-slate-800 bg-slate-950/70 p-1">
          {['main', 'startup', 'linker'].map((tab) => {
            const active = activeTab === tab;
            return (
              <button 
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer bg-transparent border-none ${active ? 'text-white bg-sky-600 shadow-sm shadow-sky-600/10' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'}`}
              >
                {getTabLabel(tab)}
              </button>
            );
          })}
        </div>
        <button 
          onClick={() => setShowSettings(!showSettings)} 
          className={`p-2 rounded-md transition-all cursor-pointer border-none bg-transparent ${showSettings ? 'text-sky-200 bg-sky-500/10' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'}`}
          title="Compiler endpoint config"
        >
          <Settings size={14} />
        </button>
      </div>

      {showSettings && (
        <div className="m-3 p-3 bg-slate-900/80 border border-slate-700 rounded-lg flex flex-col gap-2 shrink-0 shadow-inner">
          <span className="text-[10px] font-bold text-sky-400 flex items-center gap-1.5 uppercase tracking-wider">
            <Server size={12} /> External Compiler Endpoint
          </span>
          <input
            type="text"
            placeholder="https://my-compiler-server.onrender.com/compile"
            value={compilerUrl}
            onChange={(e) => {
              setCompilerUrl(e.target.value);
              try {
                if (typeof window !== 'undefined') {
                  localStorage.setItem('ss_compiler_url', e.target.value);
                }
              } catch (err) {
                console.warn('Storage write blocked (likely running in a sandboxed iframe):', err);
              }
            }}
            className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-sky-500 transition-all"
          />
          <span className="text-[9px] text-slate-500 leading-normal">Query compilation payloads will POST parameters to this URL endpoint.</span>
        </div>
      )}

      {/* Editor Body */}
      <div className="flex-1 flex flex-col min-h-0 bg-[#070b15]">
        <div className="h-10 border-b border-slate-800/70 flex items-center justify-between px-4 bg-slate-950/50 shrink-0">
          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
            <FileText size={12} className="text-slate-600" />
            <span>
              {activeProjectObj.family === 'fpga' || activeProjectId?.includes('basys3') ? (
                activeTab === 'linker' ? 'Verilog Testbench (.tb)' : activeTab === 'startup' ? 'Physical Constraint Map (.xdc)' : 'Verilog RTL Module (.v)'
              ) : (
                activeTab === 'linker' ? 'Memory Layout Info' : activeTab === 'startup' ? 'Startup Initialization Code' : 'Application Entry (main.c)'
              )}
            </span>
          </div>
          <button 
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-900 cursor-pointer bg-transparent border-none" 
            onClick={handleCopy}
          >
            {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
          </button>
        </div>

        <div className="flex-1 flex min-h-0 bg-[#070b15]">
          <pre className="m-0 py-4 px-3 text-right text-slate-600 bg-slate-950/30 text-[12px] leading-6 font-mono select-none border-r border-slate-800/70 w-12 shrink-0 overflow-hidden">
            {lineNumbers}
          </pre>
          <textarea
            value={codeContent}
            onChange={handleTextChange}
            spellCheck="false"
            className="flex-1 border-none bg-transparent text-slate-200 font-mono text-[13px] leading-6 p-4 focus:outline-none resize-none overflow-y-auto"
          />
        </div>
      </div>
    </div>
  );
}
