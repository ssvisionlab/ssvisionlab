import { DeviceConfig, ProgrammerConfig, EmbeddedFile } from './types';

export const DEFAULT_DEVICES: DeviceConfig[] = [
  {
    id: 'esp32_wroom',
    name: 'Espressif ESP32-WROOM-32E',
    architecture: 'Xtensa Dual-Core LX6',
    family: 'ESP32',
    flashKb: 4096,
    sramKb: 520,
    operatingVoltage: '3.3V',
    toolchainType: 'XTENSA-ESP32-ELF-GCC (ESP-IDF)',
    supportedBaudRates: [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600],
    defaultProgrammerId: 'esptool'
  },
  {
    id: 'stm32f4_discovery',
    name: 'STMicroelectronics STM32F407G-DISC1',
    architecture: 'ARM Cortex-M4F',
    family: 'STM32',
    flashKb: 1024,
    sramKb: 192,
    operatingVoltage: '3.3V',
    toolchainType: 'ARM-NONE-EABI-GCC',
    supportedBaudRates: [9600, 19200, 38400, 57600, 115200, 230400],
    defaultProgrammerId: 'openocd'
  },
  {
    id: 'avr_atmega328p',
    name: 'Microchip ATmega328P (Arduino Uno)',
    architecture: '8-bit AVR RISC',
    family: 'AVR',
    flashKb: 32,
    sramKb: 2,
    operatingVoltage: '5.0V',
    toolchainType: 'AVR-GCC',
    supportedBaudRates: [1200, 2400, 4800, 9600, 14400, 19200, 38400, 57600, 115200],
    defaultProgrammerId: 'avrdude'
  },
  {
    id: 'rp2040_pico',
    name: 'Raspberry Pi Pico RP2040',
    architecture: 'Dual ARM Cortex-M0+',
    family: 'RP2040',
    flashKb: 2048,
    sramKb: 264,
    operatingVoltage: '3.3V',
    toolchainType: 'ARM-NONE-EABI-GCC (Pico SDK)',
    supportedBaudRates: [9600, 19200, 38400, 57600, 115200],
    defaultProgrammerId: 'stflash'
  },
  {
    id: 'intel_8051',
    name: 'Intel MCS-51 (80C51 / AT89S52)',
    architecture: '8-bit CISC MCS-51',
    family: '8051',
    flashKb: 8,
    sramKb: 1, // 256 Bytes internal, extra external
    operatingVoltage: '5.0V',
    toolchainType: 'SDCC (Small Device C Compiler)',
    supportedBaudRates: [4800, 9600, 19200],
    defaultProgrammerId: 'avrdude' // avrdude or general SPI
  },
  {
    id: 'pic16f877a',
    name: 'Microchip PIC16F877A MCU',
    architecture: '8-bit PIC RISC',
    family: 'PIC',
    flashKb: 14, // 8K Words
    sramKb: 1, // 368 Bytes
    operatingVoltage: '5.0V',
    toolchainType: 'XC8 Compiler (MPLAB X)',
    supportedBaudRates: [2400, 4800, 9600, 19200],
    defaultProgrammerId: 'stflash'
  },
  {
    id: 'msp430g2553',
    name: 'Texas Instruments MSP430G2553 LaunchPad',
    architecture: '16-bit RISC Ultra-Low-Power',
    family: 'MSP430',
    flashKb: 16,
    sramKb: 1, // 512 Bytes
    operatingVoltage: '3.3V',
    toolchainType: 'MSP430-ELF-GCC',
    supportedBaudRates: [9600, 19200, 38400, 57600, 115200],
    defaultProgrammerId: 'openocd'
  }
];

export const DEFAULT_PROGRAMMERS: ProgrammerConfig[] = [
  {
    id: 'esptool',
    name: 'esptool.py flash driver',
    tool: 'esptool.py v4.6',
    commands: {
      build: 'idf.py build {compiler_flags} -O{opt}',
      flash: 'esptool.py --chip esp32 --port {port} --baud {baud} write_flash -z 0x1000 build/app.bin',
      erase: 'esptool.py --port {port} erase_flash',
      reset: 'esptool.py --port {port} run'
    }
  },
  {
    id: 'openocd',
    name: 'OpenOCD GDB JTAG Bridge',
    tool: 'Open On-Chip Debugger v0.12',
    commands: {
      build: 'arm-none-eabi-gcc -c src/main.c -Iinclude {compiler_flags} -O{opt} -o build/main.o',
      flash: 'openocd -f interface/stlink.cfg -f target/stm32f4x.cfg -c "program build/app.elf verify reset exit"',
      erase: 'openocd -f interface/stlink.cfg -f target/stm32f4x.cfg -c "init; halt; stm32f4x mass_erase 0; exit"',
      reset: 'openocd -f interface/stlink.cfg -f target/stm32f4x.cfg -c "init; reset run; exit"'
    }
  },
  {
    id: 'avrdude',
    name: 'avrdude AVR ISP Downloader',
    tool: 'avrdude v7.2',
    commands: {
      build: 'avr-gcc -mmcu=atmega328p -Wall {compiler_flags} -O{opt} src/main.c -o build/app.elf',
      flash: 'avrdude -c arduino -p m328p -P {port} -b {baud} -U flash:w:build/app.hex:i',
      erase: 'avrdude -c arduino -p m328p -P {port} -e',
      reset: 'avrdude -c arduino -p m328p -P {port} -v' // verbose output resets MCU
    }
  },
  {
    id: 'stflash',
    name: 'st-flash (ST-LINK command line)',
    tool: 'st-flash utility',
    commands: {
      build: 'arm-none-eabi-gcc {compiler_flags} -O{opt} src/main.c -o build/app.elf',
      flash: 'st-flash write build/app.bin 0x8000000',
      erase: 'st-flash erase',
      reset: 'st-flash reset'
    }
  }
];

export const INITIAL_EMBEDDED_FILES: Record<string, EmbeddedFile> = {
  'src/main.c': {
    name: 'main.c',
    path: 'src/main.c',
    language: 'c',
    content: `#include "main.h"
#include <stdio.h>

// Core System Entry point
int main(void) {
    // 1. Initialize hardware system clock and peripherals
    sys_clock_init();
    gpio_init();
    serial_init();

    printf("--- SSVisionLab Embedded platform boot complete ---\\n");
    printf("Target Running Loop: Toggle PIN_LED0, Echo UART RX0\\n");

    int toggle_state = 0;
    
    // 2. Continuous super-loop running on device CPU
    while (1) {
        toggle_state = !toggle_state;
        gpio_write(PIN_LED0, toggle_state);
        
        printf("[MCU] PIN_LED0 status: %s\\n", toggle_state ? "HIGH" : "LOW");
        
        // Block for 500ms
        delay_ms(500);
    }

    return 0;
}
`
  },
  'include/main.h': {
    name: 'main.h',
    path: 'include/main.h',
    language: 'h',
    content: `#ifndef __MAIN_H__
#define __MAIN_H__

// Global Board GPIO Mapping Config
#define PIN_LED0   22
#define PIN_SW0    15
#define PIN_TXD0   1
#define PIN_RXD0   3

// Low Level Driver Function Prototypes
void sys_clock_init(void);
void gpio_init(void);
void gpio_write(int pin, int level);
void serial_init(void);
void delay_ms(unsigned int ms);

#endif // __MAIN_H__
`
  },
  'drivers/gpio.c': {
    name: 'gpio.c',
    path: 'drivers/gpio.c',
    language: 'c',
    content: `#include "main.h"

void sys_clock_init(void) {
    // Mock registers mapping system clock configuration
    // Enable core PLL multiplier and divider blocks
}

void gpio_init(void) {
    // Configure PIN_LED0 as generic digital OUTPUT
    // Configure PIN_SW0 as generic digital INPUT with weak pull-up
}

void gpio_write(int pin, int level) {
    // Write physical level state directly to GPIO Out register
}

void delay_ms(unsigned int ms) {
    // Busy loop or hardware timer wait ticks
    for(volatile int i=0; i < ms * 1000; i++) {
        // No-Operation loop cycle
    }
}
`
  },
  'libraries/serial.c': {
    name: 'serial.c',
    path: 'libraries/serial.c',
    language: 'c',
    content: `#include "main.h"
#include <stdio.h>

void serial_init(void) {
    // Configure UART Baud rate registers
    // Bind TXD0 and RXD0 multiplexer pins
}

// Redirect standard C output printf to hardware UART
int _write(int file, char *ptr, int len) {
    for (int i = 0; i < len; i++) {
        // Send byte to UART Data Buffer register
    }
    return len;
}
`
  },
  'build/Makefile': {
    name: 'Makefile',
    path: 'build/Makefile',
    language: 'makefile',
    content: `# SSVisionLab Generic Makefile
CC=arm-none-eabi-gcc
CFLAGS=-Wall -I../include -mcpu=cortex-m4 -mthumb
LDFLAGS=-T linker.ld

all: app.elf app.hex

app.elf: ../src/main.c ../drivers/gpio.c ../libraries/serial.c
\t$(CC) $(CFLAGS) $^ $(LDFLAGS) -o $@

app.hex: app.elf
\tarm-none-eabi-objcopy -O ihex $< $@

clean:
\trm -rf *.o *.elf *.hex *.bin
`
  },
  'settings/config.json': {
    name: 'config.json',
    path: 'settings/config.json',
    language: 'json',
    content: `{
  "projectName": "Embedded Blink Demo",
  "version": "1.0.0",
  "settings": {
    "baud": 115200,
    "port": "/dev/ttyUSB0",
    "opt": "Os",
    "warnings": "all"
  }
}
`
  }
};
