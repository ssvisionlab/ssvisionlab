export interface ParsedConstraint {
  portName: string;
  packagePin: string;
  ioStandard: string;
  isClock: boolean;
  clockPeriod?: number;
}

export class ConstraintParser {
  public static parse(xdcText: string): ParsedConstraint[] {
    const lines = xdcText.split('\n');
    const constraintsMap = new Map<string, ParsedConstraint>();

    const getOrCreate = (port: string): ParsedConstraint => {
      if (!constraintsMap.has(port)) {
        constraintsMap.set(port, {
          portName: port,
          packagePin: '',
          ioStandard: 'LVCMOS33', // Default standard
          isClock: false
        });
      }
      return constraintsMap.get(port)!;
    };

    for (let line of lines) {
      try {
        line = line.trim();
        if (!line || line.startsWith('#')) continue;

        // 1. Match standard set_property PACKAGE_PIN
        // e.g. set_property PACKAGE_PIN V17 [get_ports {sw[0]}] or set_property PACKAGE_PIN P22 [get_ports clk]
        const pinMatch = line.match(/set_property\s+PACKAGE_PIN\s+([A-Z0-9_]+)\s+\[get_ports\s+\{?([a-zA-Z0-9_[\]:-]+)\}?\]/i);
        if (pinMatch) {
          const pin = pinMatch[1].toUpperCase();
          const port = pinMatch[2];
          const constr = getOrCreate(port);
          constr.packagePin = pin;
          continue;
        }

        // 2. Match standard set_property IOSTANDARD
        // e.g. set_property IOSTANDARD LVCMOS33 [get_ports {sw[0]}]
        const ioMatch = line.match(/set_property\s+IOSTANDARD\s+([A-Z0-9_]+)\s+\[get_ports\s+\{?([a-zA-Z0-9_[\]:-]+)\}?\]/i);
        if (ioMatch) {
          const standard = ioMatch[1];
          const port = ioMatch[2];
          const constr = getOrCreate(port);
          constr.ioStandard = standard;
          continue;
        }

        // 3. Match create_clock
        // e.g. create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]
        const clockMatch = line.match(/create_clock\s+.*-period\s+([0-9.]+)\s+.*\[get_ports\s+\{?([a-zA-Z0-9_[\]:-]+)\}?\]/i);
        if (clockMatch) {
          const period = parseFloat(clockMatch[1]);
          const port = clockMatch[2];
          const constr = getOrCreate(port);
          constr.isClock = true;
          constr.clockPeriod = period;
          continue;
        }

        // 4. Match dict format set_property -dict
        // e.g. set_property -dict { PACKAGE_PIN P22 IOSTANDARD LVCMOS33 } [get_ports clk]
        const dictMatch = line.match(/set_property\s+-dict\s+\{\s*PACKAGE_PIN\s+([A-Z0-9_]+)\s+IOSTANDARD\s+([A-Z0-9_]+)\s*\}\s+\[get_ports\s+\{?([a-zA-Z0-9_[\]:-]+)\}?\]/i);
        if (dictMatch) {
          const pin = dictMatch[1].toUpperCase();
          const standard = dictMatch[2];
          const port = dictMatch[3];
          const constr = getOrCreate(port);
          constr.packagePin = pin;
          constr.ioStandard = standard;
          continue;
        }
      } catch (err) {
        console.warn('Malformed line in XDC file:', line, err);
      }
    }

    return Array.from(constraintsMap.values());
  }

  public static generateXDC(constraints: ParsedConstraint[]): string {
    let xdc = "# Generated SSVisionLab Constraints File\n# Target Board: Basys3 / Artix-7\n\n";
    
    constraints.forEach(c => {
      if (c.packagePin) {
        xdc += `set_property PACKAGE_PIN ${c.packagePin} [get_ports {${c.portName}}]\n`;
      }
      if (c.ioStandard) {
        xdc += `set_property IOSTANDARD ${c.ioStandard} [get_ports {${c.portName}}]\n`;
      }
      if (c.isClock && c.clockPeriod) {
        xdc += `create_clock -add -name ${c.portName}_clk -period ${c.clockPeriod.toFixed(2)} -waveform {0 ${(c.clockPeriod/2).toFixed(2)}} [get_ports {${c.portName}}]\n`;
      }
      xdc += "\n";
    });
    
    return xdc;
  }
}
