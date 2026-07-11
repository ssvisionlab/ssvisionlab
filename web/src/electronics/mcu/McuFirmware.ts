import { McuMemoryMap } from './McuMemory';

export interface FirmwareSection {
  address: number;
  data: Uint8Array;
}

export class FirmwareImage {
  public name: string;
  public sections: FirmwareSection[] = [];
  public resetVector: number = 0x00000000;
  public symbols: Map<string, number> = new Map();

  constructor(name: string) {
    this.name = name;
  }
}

export class HexLoader {
  /**
   * Parses an Intel HEX format string and loads it into a FirmwareImage
   */
  public static loadHex(hexString: string): FirmwareImage {
    const fw = new FirmwareImage('Intel HEX Firmware');
    const lines = hexString.split(/\r?\n/);
    
    let baseAddress = 0;
    const activeData: { address: number; val: number }[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line.startsWith(':')) continue;

      const byteCount = parseInt(line.substring(1, 3), 16);
      const addressOffset = parseInt(line.substring(3, 7), 16);
      const recordType = parseInt(line.substring(7, 9), 16);
      const targetAddress = baseAddress + addressOffset;

      if (recordType === 0) { // Data Record
        for (let b = 0; b < byteCount; b++) {
          const byteVal = parseInt(line.substring(9 + b * 2, 11 + b * 2), 16);
          activeData.push({ address: targetAddress + b, val: byteVal });
        }
      } else if (recordType === 1) { // End of File
        break;
      } else if (recordType === 2) { // Extended Segment Address
        const segment = parseInt(line.substring(9, 13), 16);
        baseAddress = segment << 4;
      } else if (recordType === 4) { // Extended Linear Address
        const highAddress = parseInt(line.substring(9, 13), 16);
        baseAddress = highAddress << 16;
      }
    }

    if (activeData.length > 0) {
      activeData.sort((a, b) => a.address - b.address);
      let sectionStart = activeData[0].address;
      let sectionBytes: number[] = [activeData[0].val];

      for (let i = 1; i < activeData.length; i++) {
        if (activeData[i].address === activeData[i - 1].address + 1) {
          sectionBytes.push(activeData[i].val);
        } else {
          fw.sections.push({
            address: sectionStart,
            data: new Uint8Array(sectionBytes)
          });
          sectionStart = activeData[i].address;
          sectionBytes = [activeData[i].val];
        }
      }

      fw.sections.push({
        address: sectionStart,
        data: new Uint8Array(sectionBytes)
          });
    }

    fw.resetVector = fw.sections.length > 0 ? fw.sections[0].address : 0;
    return fw;
  }
}

export class ElfLoader {
  /**
   * Abstraction for ELF binary format parsing
   */
  public static loadElfMock(name: string, binarySize: number = 2048): FirmwareImage {
    const fw = new FirmwareImage(name);
    
    const textData = new Uint8Array(binarySize);
    textData.fill(0x01); // 0x01 = NOP
    textData[0] = 0x02;  // JUMP
    textData[1] = 0x00;
    textData[2] = 0x10;  // Target address 0x0100

    fw.sections.push({
      address: 0x00000000,
      data: textData
    });

    const rodata = new Uint8Array([72, 101, 108, 108, 111, 44, 32, 69, 109, 98, 101, 100, 100, 101, 100, 33, 0]);
    fw.sections.push({
      address: 0x00002000,
      data: rodata
    });

    fw.symbols.set('reset_handler', 0x00000000);
    fw.symbols.set('main', 0x00000100);
    fw.symbols.set('delay_ms', 0x00000340);
    fw.symbols.set('Timer0_ISR', 0x00000500);
    fw.symbols.set('Uart_Rx_ISR', 0x00000620);
    fw.symbols.set('g_sysTicks', 0x20000000);
    fw.symbols.set('g_rxBuffer', 0x20000004);

    fw.resetVector = 0x00000000;
    return fw;
  }
}

export class ProgramMemoryLoader {
  public static flashImage(memoryMap: McuMemoryMap, image: FirmwareImage): void {
    const flashRegion = memoryMap.getAllRegions().find(r => r.name === 'FLASH');
    if (flashRegion) {
      flashRegion.data.fill(0);
    }

    for (const section of image.sections) {
      const region = memoryMap.getRegionForAddress(section.address);
      if (region) {
        for (let i = 0; i < section.data.length; i++) {
          region.write(section.address + i, section.data[i]);
        }
      }
    }
  }
}
