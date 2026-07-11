export class HardwareEvaluator {
  /**
   * Parses an .xdc constraint file into a physical pin -> logical port name mapping.
   * Example: "V17" -> "sw[0]"
   */
  public static parseXDC(xdcContent: string): Record<string, string> {
    const pinToPort: Record<string, string> = {};
    if (!xdcContent) return pinToPort;

    const lines = xdcContent.split('\n');
    for (let line of lines) {
      line = line.trim();
      if (!line || line.startsWith('#')) continue;

      // Match Xilinx -dict format: set_property -dict { PACKAGE_PIN V17 ... } [get_ports {sw[0]}]
      const dictMatch = line.match(/set_property\s+-dict\s*\{([^}]+)\}\s*\[get_ports\s*\{?([^}\]]+)\}?\]/i);
      if (dictMatch) {
        const dictContent = dictMatch[1];
        const portName = dictMatch[2].trim().replace(/\s+/g, '');
        const pinMatch = dictContent.match(/PACKAGE_PIN\s+(\w+)/i);
        if (pinMatch) {
          pinToPort[pinMatch[1].toUpperCase()] = portName;
        }
        continue;
      }

      // Match separate format: set_property PACKAGE_PIN W5 [get_ports clk]
      const separateMatch = line.match(/set_property\s+PACKAGE_PIN\s+(\w+)\s*\[get_ports\s*\{?([^}\]]+)\}?\]/i);
      if (separateMatch) {
        const pin = separateMatch[1].trim().toUpperCase();
        const portName = separateMatch[2].trim().replace(/\s+/g, '');
        pinToPort[pin] = portName;
      }
    }
    return pinToPort;
  }
}
