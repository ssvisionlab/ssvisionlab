export interface ResourceTreeNode {
  name: string;
  fullName: string;
  luts: number;
  ffs: number;
  dsps: number;
  brams: number;
  percentArea: number;
  subNodes: ResourceTreeNode[];
}

export interface ResourceSummary {
  lutsUsed: number;
  lutsTotal: number;
  ffsUsed: number;
  ffsTotal: number;
  dspsUsed: number;
  dspsTotal: number;
  bramsUsed: number;
  bramsTotal: number;
  iobsUsed: number;
  iobsTotal: number;
  bufgsUsed: number;
  bufgsTotal: number;
  powerEstimateWatts: number;
  tree: ResourceTreeNode;
}

export class ResourceParser {
  public static parse(reportText: string): ResourceSummary {
    const summary: ResourceSummary = {
      lutsUsed: 0,
      lutsTotal: 20800,
      ffsUsed: 0,
      ffsTotal: 41600,
      dspsUsed: 0,
      dspsTotal: 90,
      bramsUsed: 0,
      bramsTotal: 50,
      iobsUsed: 0,
      iobsTotal: 106,
      bufgsUsed: 0,
      bufgsTotal: 32,
      powerEstimateWatts: 0,
      tree: {
        name: 'top',
        fullName: 'top',
        luts: 0,
        ffs: 0,
        dsps: 0,
        brams: 0,
        percentArea: 0,
        subNodes: []
      }
    };

    if (!reportText || reportText.trim().length === 0) {
      return summary;
    }

    const lines = reportText.split('\n');
    for (let line of lines) {
      line = line.trim();
      if (!line) continue;

      // Match Yosys/nextpnr numbers
      const lutMatch = line.match(/(LUT|LUT4)\s*Count:\s*([0-9]+)/i) || line.match(/Number of cells:\s*.*LUT.*\s+([0-9]+)/i);
      if (lutMatch) {
        summary.lutsUsed = parseInt(lutMatch[2] || lutMatch[1], 10);
      }
      const ffMatch = line.match(/(DFF|Flip-flop|FF)\s*Count:\s*([0-9]+)/i) || line.match(/Number of cells:\s*.*FDRE.*\s+([0-9]+)/i);
      if (ffMatch) {
        summary.ffsUsed = parseInt(ffMatch[2] || ffMatch[1], 10);
      }
      const dspMatch = line.match(/(DSP|DSP48)\s*Count:\s*([0-9]+)/i) || line.match(/Number of cells:\s*.*DSP48.*\s+([0-9]+)/i);
      if (dspMatch) {
        summary.dspsUsed = parseInt(dspMatch[2] || dspMatch[1], 10);
      }
      const bramMatch = line.match(/(BRAM|RAMB18|RAMB36)\s*Count:\s*([0-9]+)/i) || line.match(/Number of cells:\s*.*RAMB.*\s+([0-9]+)/i);
      if (bramMatch) {
        summary.bramsUsed = parseInt(bramMatch[2] || bramMatch[1], 10);
      }
    }

    // Recalculate top tree node
    summary.tree.luts = summary.lutsUsed;
    summary.tree.ffs = summary.ffsUsed;
    summary.tree.dsps = summary.dspsUsed;
    summary.tree.brams = summary.bramsUsed;

    return summary;
  }
}
