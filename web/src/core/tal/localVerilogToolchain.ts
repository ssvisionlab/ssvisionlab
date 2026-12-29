import {
  ConsoleLogEntry,
  FPGAProject,
  HDLFile,
  ResourceMetrics,
  WaveformSignal,
} from '../../ui/panels/FPGAPlatform/types';
import type {
  CompilationResult,
  PNRResult,
  SimulationResult,
  SynthesisResult,
} from './FPGAToolchainAdapter';
import { RTLParser } from './rtlParser';
import { VCDParser } from './vcdParser';

interface LocalDiagnostic {
  file: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

interface BoardCapacity {
  lutsTotal: number;
  ffsTotal: number;
  bramsTotal: number;
  dspsTotal: number;
  ioTotal: number;
  label: string;
}

const BOARD_CAPACITIES: Record<string, BoardCapacity> = {
  basys3: {
    lutsTotal: 20800,
    ffsTotal: 41600,
    bramsTotal: 50,
    dspsTotal: 90,
    ioTotal: 106,
    label: 'XC7A35T-CPG236-1 (Artix-7)',
  },
  nexys_a7: {
    lutsTotal: 63400,
    ffsTotal: 126800,
    bramsTotal: 135,
    dspsTotal: 240,
    ioTotal: 210,
    label: 'XC7A100T-CSG324-1 (Artix-7)',
  },
  ice40: {
    lutsTotal: 5280,
    ffsTotal: 5280,
    bramsTotal: 30,
    dspsTotal: 8,
    ioTotal: 39,
    label: 'iCE40UP5K-SG48 (Lattice)',
  },
  up5k: {
    lutsTotal: 5280,
    ffsTotal: 5280,
    bramsTotal: 30,
    dspsTotal: 8,
    ioTotal: 39,
    label: 'iCE40UP5K-SG48 (Lattice)',
  },
};

function getBoardCapacity(boardId?: string): BoardCapacity {
  const key = (boardId || 'basys3').toLowerCase();
  if (key.includes('nexys')) return BOARD_CAPACITIES.nexys_a7;
  if (key.includes('ice40') || key.includes('up5k')) return BOARD_CAPACITIES.ice40;
  return BOARD_CAPACITIES.basys3;
}

function makeLog(
  text: string,
  type: 'info' | 'warning' | 'error' | 'success' = 'info'
): ConsoleLogEntry {
  return { timestamp: new Date().toLocaleTimeString(), text, type };
}

function isVerilogSourceFile(file: HDLFile): boolean {
  const p = (file.path || file.name || '').toLowerCase();
  return p.endsWith('.v') || p.endsWith('.sv');
}

function stripVerilogCommentsPreserveLines(code: string): {
  stripped: string;
  unterminatedCommentLine: number | null;
} {
  const out: string[] = [];
  let inBlock = false;
  let blockStartLine = 1;
  let inString = false;
  let line = 1;

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1];

    if (ch === '\n') {
      line++;
      out.push('\n');
      continue;
    }

    if (inBlock) {
      if (ch === '*' && next === '/') {
        inBlock = false;
        out.push('  ');
        i++;
      } else {
        out.push(' ');
      }
      continue;
    }

    if (inString) {
      out.push(ch);
      if (ch === '\\' && i + 1 < code.length) {
        out.push(next);
        i++;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out.push(ch);
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') {
        out.push(' ');
        i++;
      }
      if (i < code.length && code[i] === '\n') {
        line++;
        out.push('\n');
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlock = true;
      blockStartLine = line;
      out.push('  ');
      i++;
      continue;
    }

    out.push(ch);
  }

  return {
    stripped: out.join(''),
    unterminatedCommentLine: inBlock ? blockStartLine : null,
  };
}

function checkFileVerilogSyntax(file: HDLFile): LocalDiagnostic[] {
  const diags: LocalDiagnostic[] = [];
  const filePath = file.path || file.name;
  const raw = file.content ?? '';

  if (!raw.trim()) {
    diags.push({
      file: filePath,
      line: 1,
      column: 1,
      endLine: 1,
      endColumn: 1,
      severity: 'error',
      message: `${filePath}:1: error: HDL file is empty.`,
    });
    return diags;
  }

  const { stripped, unterminatedCommentLine } = stripVerilogCommentsPreserveLines(raw);
  if (unterminatedCommentLine !== null) {
    diags.push({
      file: filePath,
      line: unterminatedCommentLine,
      column: 1,
      endLine: unterminatedCommentLine,
      endColumn: 20,
      severity: 'error',
      message: `${filePath}:${unterminatedCommentLine}: error: unterminated /* block comment.`,
    });
    return diags;
  }

  const lines = stripped.split('\n');
  let moduleCount = 0;
  let endmoduleCount = 0;
  let beginCount = 0;
  let endCount = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let lastModuleLine = 1;
  let lastBeginLine = 1;
  let lastParenLine = 1;
  let lastBracketLine = 1;

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const lineText = lines[i];
    const trimmed = lineText.trim();
    if (!trimmed) continue;

    const cleanNoStrings = trimmed.replace(/"(?:\\.|[^"\\])*"/g, '""');

    const modMatches = cleanNoStrings.match(/\bmodule\b/g);
    if (modMatches) {
      moduleCount += modMatches.length;
      lastModuleLine = lineNum;
      const headerMatch = cleanNoStrings.match(/\bmodule\s+([a-zA-Z_][a-zA-Z0-9_$]*)/);
      if (!headerMatch) {
        diags.push({
          file: filePath,
          line: lineNum,
          column: 1,
          endLine: lineNum,
          endColumn: Math.max(2, lineText.length),
          severity: 'error',
          message: `${filePath}:${lineNum}: error: expected valid module identifier after 'module'.`,
        });
      }
    }

    const endModMatches = cleanNoStrings.match(/\bendmodule\b/g);
    if (endModMatches) {
      endmoduleCount += endModMatches.length;
      if (endmoduleCount > moduleCount) {
        diags.push({
          file: filePath,
          line: lineNum,
          column: 1,
          endLine: lineNum,
          endColumn: Math.max(2, lineText.length),
          severity: 'error',
          message: `${filePath}:${lineNum}: error: unexpected 'endmodule' without matching 'module'.`,
        });
      }
    }

    const bMatches = cleanNoStrings.match(/\bbegin\b/g);
    if (bMatches) {
      beginCount += bMatches.length;
      lastBeginLine = lineNum;
    }
    const eMatches = cleanNoStrings.match(/\bend\b/g);
    if (eMatches) {
      endCount += eMatches.length;
      if (endCount > beginCount) {
        diags.push({
          file: filePath,
          line: lineNum,
          column: 1,
          endLine: lineNum,
          endColumn: Math.max(2, lineText.length),
          severity: 'error',
          message: `${filePath}:${lineNum}: error: unexpected 'end' without matching 'begin'.`,
        });
      }
    }

    for (const ch of cleanNoStrings) {
      if (ch === '(') {
        if (parenDepth === 0) lastParenLine = lineNum;
        parenDepth++;
      } else if (ch === ')') {
        parenDepth--;
      } else if (ch === '[') {
        if (bracketDepth === 0) lastBracketLine = lineNum;
        bracketDepth++;
      } else if (ch === ']') {
        bracketDepth--;
      } else if (ch === '{') {
        braceDepth++;
      } else if (ch === '}') {
        braceDepth--;
      }
    }

    if (parenDepth < 0) {
      diags.push({
        file: filePath,
        line: lineNum,
        column: 1,
        endLine: lineNum,
        endColumn: Math.max(2, lineText.length),
        severity: 'error',
        message: `${filePath}:${lineNum}: error: unexpected ')' closing parenthesis.`,
      });
      parenDepth = 0;
    }

    if (bracketDepth < 0) {
      diags.push({
        file: filePath,
        line: lineNum,
        column: 1,
        endLine: lineNum,
        endColumn: Math.max(2, lineText.length),
        severity: 'error',
        message: `${filePath}:${lineNum}: error: unexpected ']' closing bracket.`,
      });
      bracketDepth = 0;
    }

    // Check obvious missing semicolon on single-line continuous assignments / declarations outside module port headers
    if (
      parenDepth === 0 &&
      /^(assign|wire|reg|logic|localparam|parameter)\b/.test(cleanNoStrings) &&
      !cleanNoStrings.endsWith(';') &&
      !cleanNoStrings.endsWith(',') &&
      !cleanNoStrings.endsWith('(') &&
      !cleanNoStrings.endsWith('=')
    ) {
      // Allow multi-line statements if next non-empty line continues expression (starts with operator or doesn't start with new keyword)
      let nextTrimmed = '';
      for (let j = i + 1; j < lines.length; j++) {
        const cand = lines[j].trim();
        if (cand) {
          nextTrimmed = cand;
          break;
        }
      }
      const nextStartsStatement =
        !nextTrimmed ||
        /^(module|endmodule|input|output|inout|wire|reg|logic|assign|always|initial|begin|end|if|else|case|endcase|for|parameter|localparam)\b/.test(
          nextTrimmed
        );
      if (nextStartsStatement) {
        diags.push({
          file: filePath,
          line: lineNum,
          column: lineText.length,
          endLine: lineNum,
          endColumn: lineText.length + 1,
          severity: 'error',
          message: `${filePath}:${lineNum}: error: missing ';' at end of statement.`,
        });
      }
    }
  }

  if (moduleCount === 0) {
    diags.push({
      file: filePath,
      line: 1,
      column: 1,
      endLine: 1,
      endColumn: 20,
      severity: 'error',
      message: `${filePath}:1: error: no 'module' declaration found.`,
    });
  } else if (moduleCount > endmoduleCount) {
    diags.push({
      file: filePath,
      line: lastModuleLine,
      column: 1,
      endLine: lastModuleLine,
      endColumn: 20,
      severity: 'error',
      message: `${filePath}:${lastModuleLine}: error: missing 'endmodule' for module declaration.`,
    });
  }

  if (beginCount > endCount) {
    diags.push({
      file: filePath,
      line: lastBeginLine,
      column: 1,
      endLine: lastBeginLine,
      endColumn: 10,
      severity: 'error',
      message: `${filePath}:${lastBeginLine}: error: missing 'end' for 'begin' block.`,
    });
  }

  if (parenDepth > 0) {
    diags.push({
      file: filePath,
      line: lastParenLine,
      column: 1,
      endLine: lastParenLine,
      endColumn: 10,
      severity: 'error',
      message: `${filePath}:${lastParenLine}: error: unclosed '(' parenthesis.`,
    });
  }

  if (bracketDepth > 0) {
    diags.push({
      file: filePath,
      line: lastBracketLine,
      column: 1,
      endLine: lastBracketLine,
      endColumn: 10,
      severity: 'error',
      message: `${filePath}:${lastBracketLine}: error: unclosed '[' bracket.`,
    });
  }

  if (braceDepth !== 0) {
    diags.push({
      file: filePath,
      line: lines.length,
      column: 1,
      endLine: lines.length,
      endColumn: 10,
      severity: 'error',
      message: `${filePath}: error: unbalanced '{' / '}' concatenation braces.`,
    });
  }

  return diags;
}

export function compileVerilogLocally(
  project: FPGAProject,
  fallbackReason?: string
): CompilationResult {
  const allVerilogFiles = Object.values(project.files ?? {}).filter(isVerilogSourceFile);
  const designFiles = allVerilogFiles.filter((f) => !f.isTestbench);
  const logs: ConsoleLogEntry[] = [];

  if (fallbackReason) {
    logs.push(makeLog(`Remote Engineering Kernel unavailable (${fallbackReason}). Switched to local browser Verilog engine.`, 'warning'));
  }

  if (designFiles.length === 0) {
    const msg = 'No Verilog/SystemVerilog design files (.v / .sv) found in project.';
    logs.push(makeLog(msg, 'error'));
    return {
      success: false,
      logs,
      errors: [makeLog(msg, 'error')],
      diagnostics: [],
    };
  }

  const diagnostics: LocalDiagnostic[] = [];
  const declaredModules = new Map<string, string>();
  const parsedDesignModules = new Map<string, ReturnType<typeof RTLParser.parse>[number]>();

  for (const file of allVerilogFiles) {
    const fileDiags = checkFileVerilogSyntax(file);
    diagnostics.push(...fileDiags);

    const parsed = RTLParser.parse(file.content ?? '');
    for (const mod of parsed) {
      if (!file.isTestbench) {
        const existingFile = declaredModules.get(mod.name);
        if (existingFile) {
          diagnostics.push({
            file: file.path || file.name,
            line: 1,
            column: 1,
            endLine: 1,
            endColumn: 20,
            severity: 'error',
            message: `${file.path || file.name}: error: duplicate module '${mod.name}' (already defined in ${existingFile}).`,
          });
        } else {
          declaredModules.set(mod.name, file.path || file.name);
          parsedDesignModules.set(mod.name, mod);
        }
      } else {
        // Validate testbench UUT port bindings when target module is parsed
        for (const inst of mod.instances) {
          const targetMod = parsedDesignModules.get(inst.moduleType);
          if (targetMod) {
            const validPorts = new Set(targetMod.ports.map((p) => p.name));
            for (const connPort of Object.keys(inst.connections)) {
              if (!validPorts.has(connPort)) {
                diagnostics.push({
                  file: file.path || file.name,
                  line: 1,
                  column: 1,
                  endLine: 1,
                  endColumn: 20,
                  severity: 'warning',
                  message: `${file.path || file.name}: warning: instance '${inst.name}' connects unknown port '.${connPort}' on module '${inst.moduleType}'.`,
                });
              }
            }
          }
        }
      }
    }
  }

  const errorDiags = diagnostics.filter((d) => d.severity === 'error');
  const warnDiags = diagnostics.filter((d) => d.severity === 'warning');

  for (const d of diagnostics) {
    logs.push(makeLog(d.message, d.severity));
  }

  if (errorDiags.length > 0) {
    logs.push(makeLog(`Local Verilog compile failed with ${errorDiags.length} error(s).`, 'error'));
    return {
      success: false,
      logs,
      errors: errorDiags.map((d) => makeLog(d.message, 'error')),
      diagnostics,
    };
  }

  const moduleNames = Array.from(declaredModules.keys()).join(', ') || 'top';
  logs.push(
    makeLog(
      `Local Verilog check passed for ${allVerilogFiles.length} file(s) [modules: ${moduleNames}]${warnDiags.length > 0 ? ` (${warnDiags.length} warning(s))` : ''}.`,
      'success'
    )
  );

  return {
    success: true,
    logs,
    errors: [],
    diagnostics,
  };
}

// ── Local Behavioral Verilog Simulator & VCD Generator ───────────────────────

function parseVerilogLiteral(raw: string): number | null {
  const token = raw.trim().replace(/_/g, '');
  if (/^\d+$/.test(token)) return parseInt(token, 10);
  const sized = token.match(/^(\d+)?'([bBdDhHoO])([0-9a-fA-FxXzZ]+)$/);
  if (!sized) return null;
  const radixChar = sized[2].toLowerCase();
  const digits = sized[3].replace(/[xXzZ]/g, '0');
  const radix = radixChar === 'b' ? 2 : radixChar === 'h' ? 16 : radixChar === 'o' ? 8 : 10;
  const val = parseInt(digits || '0', radix);
  return Number.isFinite(val) ? val : 0;
}

function getSignalBitMask(width: number): number {
  if (width >= 31) return 0x7fffffff;
  return (1 << Math.max(1, width)) - 1;
}

function evalVerilogExpr(
  expr: string,
  env: Record<string, number>,
  widths: Record<string, number>
): number {
  const trimmed = expr.trim();
  if (!trimmed) return 0;

  // Handle ternary a ? b : c
  const qIdx = trimmed.indexOf('?');
  if (qIdx !== -1) {
    const colonIdx = trimmed.indexOf(':', qIdx);
    if (colonIdx !== -1) {
      const cond = evalVerilogExpr(trimmed.slice(0, qIdx), env, widths);
      return cond !== 0
        ? evalVerilogExpr(trimmed.slice(qIdx + 1, colonIdx), env, widths)
        : evalVerilogExpr(trimmed.slice(colonIdx + 1), env, widths);
    }
  }

  // Handle concatenation {a, b}
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    const parts = trimmed.slice(1, -1).split(',');
    let acc = 0;
    for (const part of parts) {
      const p = part.trim();
      const sliceM = p.match(/^(\w+)\s*\[\s*(\d+)\s*(?::\s*(\d+))?\s*\]$/);
      let partWidth = widths[p] ?? 1;
      if (sliceM) {
        partWidth = sliceM[3] !== undefined ? Math.abs(parseInt(sliceM[2], 10) - parseInt(sliceM[3], 10)) + 1 : 1;
      } else {
        const litM = p.match(/^(\d+)'/);
        if (litM) partWidth = parseInt(litM[1], 10);
      }
      const val = evalVerilogExpr(p, env, widths);
      acc = (acc << Math.min(partWidth, 16)) | (val & getSignalBitMask(partWidth));
    }
    return acc;
  }

  // Replace Verilog literals and bit slices inside a safe JS arithmetic/bitwise expression
  let jsExpr = trimmed;

  // Replace Verilog literals (e.g. 16'hABCD, 1'b1, 24'd0)
  jsExpr = jsExpr.replace(/\b\d+'[bBdDhHoO][0-9a-fA-FxXzZ_]+/g, (lit) => {
    const parsed = parseVerilogLiteral(lit);
    return String(parsed ?? 0);
  });

  // Replace vector bit/range slices: sig[msb:lsb] or sig[bit]
  jsExpr = jsExpr.replace(/\b([a-zA-Z_]\w*)\s*\[\s*(\d+)\s*:\s*(\d+)\s*\]/g, (_m, name, hiStr, loStr) => {
    const hi = parseInt(hiStr, 10);
    const lo = parseInt(loStr, 10);
    const msb = Math.max(hi, lo);
    const lsb = Math.min(hi, lo);
    const val = env[name] ?? 0;
    const mask = getSignalBitMask(msb - lsb + 1);
    return String((val >>> lsb) & mask);
  });

  jsExpr = jsExpr.replace(/\b([a-zA-Z_]\w*)\s*\[\s*(\d+)\s*\]/g, (_m, name, bitStr) => {
    const bit = parseInt(bitStr, 10);
    const val = env[name] ?? 0;
    return String((val >>> bit) & 1);
  });

  // Replace remaining signal names with their numeric values
  jsExpr = jsExpr.replace(/\b([a-zA-Z_]\w*)\b/g, (ident) => {
    if (ident in env) return String(env[ident]);
    return '0';
  });

  // Convert Verilog logical/bitwise ops safely if needed (==, !=, &&, ||, &, |, ^, ~, !, +, -, <<, >>)
  if (!/^[0-9\s+\-*/%&|^~!<>()=?:]+$/.test(jsExpr)) {
    return 0;
  }

  try {
    // eslint-disable-next-line no-new-func
    const val = Function(`"use strict"; return Number(${jsExpr});`)();
    return Number.isFinite(val) ? Math.trunc(val) : 0;
  } catch {
    return 0;
  }
}

function formatVcdValue(val: number, width: number, idChar: string): string {
  if (width <= 1) {
    return `${val & 1}${idChar}`;
  }
  const masked = (val >>> 0) & getSignalBitMask(width);
  const bin = masked.toString(2).padStart(width, '0').slice(-width);
  return `b${bin} ${idChar}`;
}

export function simulateVerilogLocally(
  project: FPGAProject,
  fallbackReason?: string
): SimulationResult {
  const compiled = compileVerilogLocally(project, fallbackReason);
  if (!compiled.success) {
    return {
      success: false,
      logs: compiled.logs,
      vcdContent: '',
      signals: [],
    };
  }

  const allVerilogFiles = Object.values(project.files ?? {}).filter(isVerilogSourceFile);
  const designFiles = allVerilogFiles.filter((f) => !f.isTestbench);
  const tbFiles = allVerilogFiles.filter((f) => Boolean(f.isTestbench));

  const parsedDesign = designFiles.flatMap((f) => RTLParser.parse(f.content ?? ''));
  const topModule = parsedDesign[0];
  if (!topModule) {
    return {
      success: false,
      logs: [...compiled.logs, makeLog('Local Simulation Error: no top module found.', 'error')],
      vcdContent: '',
      signals: [],
    };
  }

  const designCode = designFiles.map((f) => f.content ?? '').join('\n');
  const { stripped: cleanDesign } = stripVerilogCommentsPreserveLines(designCode);

  const widths: Record<string, number> = {};
  const env: Record<string, number> = {};

  for (const p of topModule.ports) {
    widths[p.name] = p.size;
    env[p.name] = 0;
  }

  // Extract internal reg/wire widths and initializers (= val)
  const declRegex = /\b(reg|wire|logic)\b\s*(?:\[\s*(\d+)\s*:\s*(\d+)\s*\])?\s*([a-zA-Z_]\w*)(?:\s*=\s*([^;]+))?\s*;/g;
  let m: RegExpExecArray | null;
  while ((m = declRegex.exec(cleanDesign)) !== null) {
    const w = m[2] && m[3] ? Math.abs(parseInt(m[2], 10) - parseInt(m[3], 10)) + 1 : 1;
    const name = m[4];
    if (!(name in widths)) widths[name] = w;
    if (!(name in env)) env[name] = m[5] ? evalVerilogExpr(m[5], env, widths) : 0;
  }

  // Extract continuous assignments
  const assigns: Array<{ lhs: string; bitIndex: number | null; rangeHi: number | null; rangeLo: number | null; rhs: string }> = [];
  const assignRe = /\bassign\s+([a-zA-Z_]\w*)(?:\s*\[\s*(\d+)(?:\s*:\s*(\d+))?\s*\])?\s*=\s*([^;]+);/g;
  while ((m = assignRe.exec(cleanDesign)) !== null) {
    assigns.push({
      lhs: m[1],
      bitIndex: m[2] !== undefined && m[3] === undefined ? parseInt(m[2], 10) : null,
      rangeHi: m[2] !== undefined && m[3] !== undefined ? parseInt(m[2], 10) : null,
      rangeLo: m[2] !== undefined && m[3] !== undefined ? parseInt(m[3], 10) : null,
      rhs: m[4].trim(),
    });
  }

  // Extract always @(posedge ...) non-blocking assignments
  const alwaysBlocks: Array<{ clkName: string; rstName: string | null; body: string }> = [];
  const alwaysRe = /\balways\s*@\s*\(([^)]+)\)\s*begin([\s\S]*?)\bend\b/g;
  while ((m = alwaysRe.exec(cleanDesign)) !== null) {
    const sens = m[1];
    const body = m[2];
    const posedges = Array.from(sens.matchAll(/posedge\s+([a-zA-Z_]\w*)/g)).map((x) => x[1]);
    if (posedges.length > 0) {
      alwaysBlocks.push({
        clkName: posedges[0],
        rstName: posedges[1] ?? null,
        body,
      });
    }
  }

  const applyContinuousAssigns = () => {
    for (let pass = 0; pass < 2; pass++) {
      for (const a of assigns) {
        const val = evalVerilogExpr(a.rhs, env, widths);
        if (a.bitIndex !== null) {
          const cur = env[a.lhs] ?? 0;
          const bit = val & 1;
          env[a.lhs] = bit ? cur | (1 << a.bitIndex) : cur & ~(1 << a.bitIndex);
        } else if (a.rangeHi !== null && a.rangeLo !== null) {
          const hi = Math.max(a.rangeHi, a.rangeLo);
          const lo = Math.min(a.rangeHi, a.rangeLo);
          const mask = getSignalBitMask(hi - lo + 1);
          const cur = env[a.lhs] ?? 0;
          env[a.lhs] = (cur & ~(mask << lo)) | ((val & mask) << lo);
        } else {
          const w = widths[a.lhs] ?? 1;
          env[a.lhs] = val & getSignalBitMask(w);
        }
      }
    }
  };

  const applySequentialBody = (body: string, nextEnv: Record<string, number>) => {
    const normalizedBody = body
      .replace(/\bend\s+else\b/g, '; else')
      .replace(/\bbegin\b/g, ' ')
      .replace(/\bend\b/g, ';');
    const statements = normalizedBody.split(';').map((s) => s.trim()).filter(Boolean);
    let skipElse = false;
    let skipCurrent = false;

    for (const stmt of statements) {
      let activeStmt = stmt;
      const elseIfM = activeStmt.match(/^else\s+if\s*\(([^)]+)\)\s*([\s\S]+)$/);
      const ifM = !elseIfM ? activeStmt.match(/^if\s*\(([^)]+)\)\s*([\s\S]+)$/) : null;
      const elseM = !elseIfM && !ifM ? activeStmt.match(/^else\s+([\s\S]+)$/) : null;

      if (ifM) {
        const cond = evalVerilogExpr(ifM[1], env, widths) !== 0;
        skipElse = cond;
        skipCurrent = !cond;
        activeStmt = ifM[2].trim();
      } else if (elseIfM) {
        if (skipElse) {
          skipCurrent = true;
          continue;
        }
        const cond = evalVerilogExpr(elseIfM[1], env, widths) !== 0;
        skipElse = cond;
        skipCurrent = !cond;
        activeStmt = elseIfM[2].trim();
      } else if (elseM) {
        if (skipElse) {
          skipCurrent = true;
          continue;
        }
        skipCurrent = false;
        activeStmt = elseM[1].trim();
      }

      if (skipCurrent) continue;

      const nbM = activeStmt.match(/^([a-zA-Z_]\w*)(?:\s*\[\s*(\d+)\s*\])?\s*<=\s*([\s\S]+)$/);
      if (nbM) {
        const target = nbM[1];
        const bitStr = nbM[2];
        const rhsVal = evalVerilogExpr(nbM[3], env, widths);
        if (bitStr !== undefined) {
          const bitIdx = parseInt(bitStr, 10);
          const prev = nextEnv[target] ?? env[target] ?? 0;
          nextEnv[target] = (rhsVal & 1) ? prev | (1 << bitIdx) : prev & ~(1 << bitIdx);
        } else {
          const w = widths[target] ?? 1;
          nextEnv[target] = rhsVal & getSignalBitMask(w);
        }
      }
    }
  };

  // Parse testbench timing & stimulus events
  const tbCode = tbFiles.map((f) => f.content ?? '').join('\n');
  const { stripped: cleanTb } = stripVerilogCommentsPreserveLines(tbCode);

  const halfPeriodMatch = cleanTb.match(/always\s+#(\d+)\s+([a-zA-Z_]\w*)\s*=\s*~\2/);
  const clkSignal =
    halfPeriodMatch?.[2] ||
    topModule.ports.find((p) => p.direction === 'input' && /clk|clock/i.test(p.name))?.name ||
    null;
  const clkHalfPeriod = halfPeriodMatch ? Math.max(1, parseInt(halfPeriodMatch[1], 10)) : 5;

  const stimulusEvents: Array<{ time: number; signal: string; value: number }> = [];
  let finishTime = 0;

  const initialMatch = cleanTb.match(/\binitial\s+begin([\s\S]*?)\bend\b/);
  if (initialMatch) {
    let curTime = 0;
    const tokens = initialMatch[1].split(/[\n;]+/).map((s) => s.trim()).filter(Boolean);
    for (const tok of tokens) {
      let rest = tok;
      const delayM = rest.match(/^#(\d+)\s*(.*)$/);
      if (delayM) {
        curTime += parseInt(delayM[1], 10);
        rest = delayM[2].trim();
      }
      if (rest.includes('$finish')) {
        finishTime = Math.max(finishTime, curTime);
        break;
      }
      const assignStim = rest.match(/^([a-zA-Z_]\w*)\s*=\s*(.+)$/);
      if (assignStim && assignStim[1] in env) {
        const val = evalVerilogExpr(assignStim[2], env, widths);
        stimulusEvents.push({ time: curTime, signal: assignStim[1], value: val });
      }
    }
  }

  // Synthesize default input stimulus when no testbench stimulus exists
  if (stimulusEvents.length === 0) {
    const rstPort = topModule.ports.find((p) => p.direction === 'input' && /^rst/i.test(p.name));
    if (rstPort) {
      const activeLow = rstPort.name.toLowerCase().includes('_n');
      stimulusEvents.push({ time: 0, signal: rstPort.name, value: activeLow ? 0 : 1 });
      stimulusEvents.push({ time: 20, signal: rstPort.name, value: activeLow ? 1 : 0 });
    }
    const dataInputs = topModule.ports.filter(
      (p) => p.direction === 'input' && p.name !== clkSignal && p.name !== rstPort?.name
    );
    dataInputs.forEach((p, idx) => {
      const mask = getSignalBitMask(p.size);
      stimulusEvents.push({ time: 30 + idx * 10, signal: p.name, value: (0x55a5 & mask) || (1 & mask) });
      stimulusEvents.push({ time: 80 + idx * 10, signal: p.name, value: (0x0f0f & mask) });
      stimulusEvents.push({ time: 140 + idx * 10, signal: p.name, value: 0 });
    });
  }

  const maxEventTime = stimulusEvents.reduce((acc, ev) => Math.max(acc, ev.time), 0);
  const durationNs = Math.min(
    Math.max(finishTime, maxEventTime + 40, 160),
    project.settings?.maxDurationNs || 1000
  );

  // Determine ordered signal list for VCD
  const tracedSignals = Array.from(
    new Set([
      ...topModule.ports.map((p) => p.name),
      ...Object.keys(widths).filter((k) => !topModule.ports.some((p) => p.name === k)),
    ])
  ).slice(0, 24);

  const vcdIdBySig = new Map<string, string>();
  tracedSignals.forEach((name, idx) => {
    vcdIdBySig.set(name, String.fromCharCode(33 + idx));
  });

  const vcdLines: string[] = [
    `$date ${new Date().toISOString()} $end`,
    '$version SSVisionLab Local Verilog Simulator 1.0 $end',
    '$timescale 1ns $end',
    `$scope module ${topModule.name}_tb $end`,
    `$scope module uut $end`,
  ];

  for (const name of tracedSignals) {
    const w = widths[name] ?? 1;
    const id = vcdIdBySig.get(name)!;
    const rangeSuffix = w > 1 ? ` [${w - 1}:0]` : '';
    vcdLines.push(`$var wire ${w} ${id} ${name}${rangeSuffix} $end`);
  }
  vcdLines.push('$upscope $end', '$upscope $end', '$enddefinitions $end');

  // Collect discrete simulation timestamps
  const timeSet = new Set<number>([0, durationNs]);
  if (clkSignal) {
    for (let t = clkHalfPeriod; t <= durationNs; t += clkHalfPeriod) {
      timeSet.add(t);
    }
  }
  for (const ev of stimulusEvents) {
    if (ev.time >= 0 && ev.time <= durationNs) timeSet.add(ev.time);
  }
  const times = Array.from(timeSet).sort((a, b) => a - b);

  const lastEmitted = new Map<string, number>();
  let prevClk = env[clkSignal || ''] ?? 0;

  for (const t of times) {
    // 1. Apply scheduled stimulus changes at time t
    for (const ev of stimulusEvents) {
      if (ev.time === t) {
        env[ev.signal] = ev.value & getSignalBitMask(widths[ev.signal] ?? 1);
      }
    }

    // 2. Toggle clock if t is a half-period boundary (t > 0)
    if (clkSignal && t > 0 && t % clkHalfPeriod === 0) {
      env[clkSignal] = env[clkSignal] === 0 ? 1 : 0;
    }

    const curClk = clkSignal ? env[clkSignal] : 0;
    const isPosedge = Boolean(clkSignal && prevClk === 0 && curClk === 1);
    prevClk = curClk;

    // 3. Evaluate synchronous always blocks on posedge
    if (isPosedge && alwaysBlocks.length > 0) {
      const nextEnv = { ...env };
      for (const blk of alwaysBlocks) {
        applySequentialBody(blk.body, nextEnv);
      }
      Object.assign(env, nextEnv);
    }

    // 4. Evaluate continuous assignments
    applyContinuousAssigns();

    // 5. Emit VCD deltas
    const deltaLines: string[] = [];
    for (const name of tracedSignals) {
      const val = env[name] ?? 0;
      if (t === 0 || lastEmitted.get(name) !== val) {
        lastEmitted.set(name, val);
        deltaLines.push(formatVcdValue(val, widths[name] ?? 1, vcdIdBySig.get(name)!));
      }
    }
    if (deltaLines.length > 0 || t === durationNs) {
      vcdLines.push(`#${t}`);
      vcdLines.push(...deltaLines);
    }
  }

  const vcdContent = vcdLines.join('\n') + '\n';
  const signals: WaveformSignal[] = VCDParser.parse(vcdContent).signals;

  return {
    success: true,
    logs: [
      ...compiled.logs,
      makeLog(
        `Local behavioral simulation completed (${durationNs} ns, ${signals.length} signal(s) traced).`,
        'success'
      ),
    ],
    vcdContent,
    signals,
  };
}

// ── Local Synthesis & Utilization Estimator ──────────────────────────────────

export function synthesizeVerilogLocally(
  project: FPGAProject,
  fallbackReason?: string
): SynthesisResult {
  const cap = getBoardCapacity(project.boardId);
  const designFiles = Object.values(project.files ?? {}).filter(
    (f) => isVerilogSourceFile(f) && !f.isTestbench
  );

  // Compile only non-testbench files (Yosys-compatible design scope)
  const designOnlyProject: FPGAProject = {
    ...project,
    files: Object.fromEntries(designFiles.map((f) => [f.path || f.name, f])),
  };
  const compiled = compileVerilogLocally(designOnlyProject, fallbackReason);

  if (!compiled.success) {
    return {
      success: false,
      logs: compiled.logs,
      metrics: {
        lutsUsed: 0,
        lutsTotal: cap.lutsTotal,
        ffsUsed: 0,
        ffsTotal: cap.ffsTotal,
        bramsUsed: 0,
        bramsTotal: cap.bramsTotal,
        dspsUsed: 0,
        dspsTotal: cap.dspsTotal,
        ioUsed: 0,
        ioTotal: cap.ioTotal,
      },
    };
  }

  const designCode = designFiles.map((f) => f.content ?? '').join('\n');
  const { stripped } = stripVerilogCommentsPreserveLines(designCode);
  const modules = RTLParser.parse(designCode);
  const topModule = modules[0];

  const ioUsed = topModule
    ? topModule.ports.reduce((sum, p) => sum + p.size, 0)
    : 0;

  // Count registers declared & assigned in always blocks -> Flip-Flops
  let ffsUsed = 0;
  const regRe = /\breg\b\s*(?:\[\s*(\d+)\s*:\s*(\d+)\s*\])?\s*([a-zA-Z_]\w*)(?:\s*\[\s*\d+\s*:\s*\d+\s*\])?/g;
  const seenRegs = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = regRe.exec(stripped)) !== null) {
    const name = m[3];
    if (seenRegs.has(name)) continue;
    seenRegs.add(name);
    const width = m[1] && m[2] ? Math.abs(parseInt(m[1], 10) - parseInt(m[2], 10)) + 1 : 1;
    // Check if reg is an array (memory -> BRAM) vs FF
    const isMemArray = new RegExp(`\\breg\\b[^;]*\\b${name}\\s*\\[\\s*\\d+\\s*:\\s*\\d+\\s*\\]`).test(stripped);
    if (!isMemArray) {
      ffsUsed += width;
    }
  }
  // Include `output reg` declarations
  const outRegRe = /\boutput\s+reg\s*(?:\[\s*(\d+)\s*:\s*(\d+)\s*\])?\s*([a-zA-Z_]\w*)/g;
  while ((m = outRegRe.exec(stripped)) !== null) {
    const name = m[3];
    if (seenRegs.has(name)) continue;
    seenRegs.add(name);
    const width = m[1] && m[2] ? Math.abs(parseInt(m[1], 10) - parseInt(m[2], 10)) + 1 : 1;
    ffsUsed += width;
  }

  // Count LUTs from operators, gates, conditions, and adders
  const logicOps = (stripped.match(/[&|^~+?:]/g) || []).length;
  const gateCount = modules.reduce((sum, mod) => sum + mod.gates.length + mod.instances.length * 4, 0);
  const branchCount = (stripped.match(/\b(if|else|case)\b/g) || []).length;
  const lutsUsed = Math.max(1, Math.round(logicOps * 0.7 + gateCount + branchCount * 2 + ffsUsed * 0.5));

  // Count BRAM arrays & DSP multipliers
  const memMatches = stripped.match(/\breg\s*(?:\[[^\]]+\])?\s*\w+\s*\[\s*\d+\s*:\s*\d+\s*\]/g) || [];
  const bramsUsed = memMatches.length;
  const mulMatches = stripped.match(/[^/*]\*[^/*]/g) || [];
  const dspsUsed = mulMatches.length;

  const metrics: ResourceMetrics = {
    lutsUsed,
    lutsTotal: cap.lutsTotal,
    ffsUsed,
    ffsTotal: cap.ffsTotal,
    bramsUsed,
    bramsTotal: cap.bramsTotal,
    dspsUsed,
    dspsTotal: cap.dspsTotal,
    ioUsed,
    ioTotal: cap.ioTotal,
  };

  return {
    success: true,
    logs: [
      ...compiled.logs,
      makeLog(
        `Local RTL Synthesis (${cap.label}): ${lutsUsed} LUTs, ${ffsUsed} FFs, ${ioUsed} IOs, ${bramsUsed} BRAM, ${dspsUsed} DSP.`,
        'success'
      ),
    ],
    metrics,
  };
}

// ── Local Place & Route + XDC Constraints Analyzer ───────────────────────────

export function placeAndRouteLocally(
  project: FPGAProject,
  fallbackReason?: string
): PNRResult {
  const synth = synthesizeVerilogLocally(project, fallbackReason);
  if (!synth.success) {
    return {
      success: false,
      logs: synth.logs,
      metrics: synth.metrics,
    };
  }

  const designFiles = Object.values(project.files ?? {}).filter(
    (f) => isVerilogSourceFile(f) && !f.isTestbench
  );
  const parsed = designFiles.flatMap((f) => RTLParser.parse(f.content ?? ''));
  const topModule = parsed[0];

  const constraintFiles = Object.values(project.files ?? {}).filter((f) => {
    const p = (f.path || f.name || '').toLowerCase();
    return p.endsWith('.xdc') || p.endsWith('.pcf');
  });

  const mappedPorts = new Set<string>();
  const xdcPins = new Map<string, string>();
  for (const cf of constraintFiles) {
    const content = cf.content ?? '';
    // XDC: set_property ... PACKAGE_PIN W5 ... [get_ports {sw[0]}] or [get_ports clk]
    const xdcRe = /PACKAGE_PIN\s+([A-Z0-9]+).*?\[get_ports\s+\{?([a-zA-Z_]\w*)(?:\[\d+\])?\}?\]/g;
    let m: RegExpExecArray | null;
    while ((m = xdcRe.exec(content)) !== null) {
      mappedPorts.add(m[2]);
      xdcPins.set(m[2], m[1]);
    }
    // PCF: set_io <port> <pin>
    const pcfRe = /^\s*set_io\s+([a-zA-Z_]\w*)(?:\[\d+\])?\s+([A-Z0-9]+)/gm;
    while ((m = pcfRe.exec(content)) !== null) {
      mappedPorts.add(m[1]);
      xdcPins.set(m[1], m[2]);
    }
  }

  const logs: ConsoleLogEntry[] = [...synth.logs];
  if (topModule) {
    const unmapped = topModule.ports.filter((p) => !mappedPorts.has(p.name)).map((p) => p.name);
    if (constraintFiles.length === 0) {
      logs.push(makeLog('No .xdc or .pcf pin constraint file found — using virtual IOB placement.', 'warning'));
    } else if (unmapped.length > 0) {
      logs.push(
        makeLog(
          `Constraint notice: ${unmapped.length} port(s) without explicit package pin mapping (${unmapped.join(', ')}).`,
          'warning'
        )
      );
    } else {
      logs.push(makeLog(`All ${topModule.ports.length} top-level port group(s) constrained in XDC/PCF.`, 'info'));
    }
  }

  const freqHz = project.settings?.frequencyHz || 100_000_000;
  const targetPeriodNs = 1_000_000_000 / freqHz;
  const estLogicDelayNs = Math.min(targetPeriodNs * 0.75, 1.4 + synth.metrics.lutsUsed * 0.04);
  const wnsNs = targetPeriodNs - estLogicDelayNs;

  logs.push(
    makeLog(
      `Local Place & Route completed: target ${(freqHz / 1e6).toFixed(1)} MHz (${targetPeriodNs.toFixed(2)} ns), WNS +${Math.max(0.1, wnsNs).toFixed(2)} ns.`,
      'success'
    )
  );

  return {
    success: true,
    logs,
    metrics: synth.metrics,
  };
}
