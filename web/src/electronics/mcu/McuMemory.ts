export enum MemoryRegionType {
  FLASH = 'FLASH',
  SRAM = 'SRAM',
  EEPROM = 'EEPROM',
  MMIO = 'MMIO'
}

export interface MemoryRegionConfig {
  name: string;
  startAddress: number;
  size: number;
  type: MemoryRegionType;
}

export class MemoryRegion {
  public readonly name: string;
  public readonly startAddress: number;
  public readonly size: number;
  public readonly type: MemoryRegionType;
  public readonly data: Uint8Array;

  constructor(config: MemoryRegionConfig) {
    this.name = config.name;
    this.startAddress = config.startAddress;
    this.size = config.size;
    this.type = config.type;
    this.data = new Uint8Array(config.size);
  }

  public contains(address: number): boolean {
    return address >= this.startAddress && address < this.startAddress + this.size;
  }

  public read(address: number): number {
    const offset = address - this.startAddress;
    if (offset >= 0 && offset < this.size) {
      return this.data[offset];
    }
    return 0;
  }

  public write(address: number, value: number): void {
    const offset = address - this.startAddress;
    if (offset >= 0 && offset < this.size) {
      this.data[offset] = value & 0xFF;
    }
  }
}

export class McuMemoryMap {
  private regions: MemoryRegion[] = [];

  constructor() {
    this.setupDefaultMemoryMap();
  }

  private setupDefaultMemoryMap(): void {
    // 32 KB Flash for code
    this.addRegion({ name: 'FLASH', startAddress: 0x00000000, size: 32768, type: MemoryRegionType.FLASH });
    // 8 KB SRAM for registers and variables
    this.addRegion({ name: 'SRAM', startAddress: 0x20000000, size: 8192, type: MemoryRegionType.SRAM });
    // 1 KB EEPROM for persistent memory
    this.addRegion({ name: 'EEPROM', startAddress: 0x40000000, size: 1024, type: MemoryRegionType.EEPROM });
    // 512 B MMIO for registers mapping
    this.addRegion({ name: 'MMIO', startAddress: 0x80000000, size: 512, type: MemoryRegionType.MMIO });
  }

  public addRegion(config: MemoryRegionConfig): void {
    this.regions.push(new MemoryRegion(config));
  }

  public getRegionForAddress(address: number): MemoryRegion | undefined {
    return this.regions.find(r => r.contains(address));
  }

  public readByte(address: number): number {
    const region = this.getRegionForAddress(address);
    if (region) {
      return region.read(address);
    }
    return 0;
  }

  public writeByte(address: number, value: number): void {
    const region = this.getRegionForAddress(address);
    if (region) {
      region.write(address, value);
    }
  }

  public readWord16(address: number): number {
    const b0 = this.readByte(address);
    const b1 = this.readByte(address + 1);
    return b0 | (b1 << 8);
  }

  public writeWord16(address: number, value: number): void {
    this.writeByte(address, value & 0xFF);
    this.writeByte(address + 1, (value >> 8) & 0xFF);
  }

  public getMemoryUsage(): Record<string, { used: number; total: number }> {
    const usage: Record<string, { used: number; total: number }> = {};
    for (const r of this.regions) {
      let used = 0;
      for (let i = 0; i < r.size; i++) {
        if (r.data[i] !== 0) used++;
      }
      usage[r.name] = { used, total: r.size };
    }
    return usage;
  }

  public getAllRegions(): MemoryRegion[] {
    return this.regions;
  }

  public reset(): void {
    for (const r of this.regions) {
      if (r.type !== MemoryRegionType.FLASH) {
        r.data.fill(0);
      }
    }
  }
}
