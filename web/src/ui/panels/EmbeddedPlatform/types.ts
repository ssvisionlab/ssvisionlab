export interface EmbeddedFile {
  name: string;
  path: string;
  content: string;
  language: 'c' | 'h' | 'cpp' | 'json' | 'ini' | 'log' | 'makefile' | 'plaintext';
  isDirty?: boolean;
}

export interface EmbeddedProject {
  id: string;
  name: string;
  deviceId: string; // e.g., 'esp32', 'stm32', etc.
  componentId: string; // Links to schematic component ID
  files: Record<string, EmbeddedFile>; // Path -> EmbeddedFile
  activeFilePath: string | null;
  openFilePaths: string[];
  settings: {
    baudRate: number;
    compilerFlags: string;
    optimization: 'O0' | 'O1' | 'O2' | 'O3' | 'Os';
    port: string;
    programmerId: string;
  };
}

export interface DeviceConfig {
  id: string;
  name: string;
  architecture: string;
  family: string; // e.g., 'ESP32', 'STM32', 'AVR', 'RP2040', '8051', 'PIC', 'MSP430'
  flashKb: number;
  sramKb: number;
  operatingVoltage: string;
  toolchainType: string; // 'esp-idf', 'arm-none-eabi-gcc', 'avr-gcc', 'sdcc' etc.
  supportedBaudRates: number[];
  defaultProgrammerId: string;
}

export interface ProgrammerConfig {
  id: string;
  name: string;
  tool: string; // esptool.py, avrdude, openocd, st-flash, etc.
  commands: {
    build: string;
    flash: string;
    erase: string;
    reset: string;
  };
}

export interface EmbeddedConsoleLogEntry {
  timestamp: string;
  text: string;
  type: 'info' | 'warning' | 'error' | 'success' | 'serial_in' | 'serial_out';
}

export interface SerialSettings {
  baudRate: number;
  port: string;
  hexMode: boolean;
  timestamps: boolean;
  autoScroll: boolean;
}
