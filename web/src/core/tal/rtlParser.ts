export interface RTLPort {
  name: string;
  direction: 'input' | 'output' | 'inout';
  size: number;
}

export interface RTLInstance {
  name: string;
  moduleType: string;
  connections: Record<string, string>; // port -> signal
}

export interface RTLGate {
  id: string;
  type: 'AND' | 'OR' | 'XOR' | 'NOT' | 'BUF' | 'MUX' | 'DFF' | 'ADD' | 'SUB' | 'CMP' | 'CONST' | 'LOGIC';
  inputs: string[];
  output: string;
}

export interface RTLModule {
  name: string;
  ports: RTLPort[];
  instances: RTLInstance[];
  gates: RTLGate[];
  wires: string[];
}

const VERILOG_KEYWORDS = new Set([
  'module', 'endmodule', 'input', 'output', 'inout', 'wire', 'reg', 'logic',
  'assign', 'always', 'always_ff', 'always_comb', 'always_latch', 'initial',
  'generate', 'endgenerate', 'genvar', 'begin', 'end', 'if', 'else', 'case',
  'casex', 'casez', 'endcase', 'default', 'for', 'while', 'repeat', 'function',
  'endfunction', 'task', 'endtask', 'parameter', 'localparam', 'posedge', 'negedge',
  'or', 'and', 'xor', 'not', 'nand', 'nor', 'xnor', 'buf', 'integer', 'signed',
]);

function stripComments(src: string): string {
  return src
    .replace(/\/\/[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
}

function isConstLiteral(expr: string): boolean {
  const s = expr.trim();
  return /^\d+$/.test(s) || /^\d*'[sS]?[bBhHdDoO][0-9a-fA-F_xXzZ?]+$/.test(s);
}

function cleanSignalName(raw: string): string {
  let s = raw.trim();
  while (s.startsWith('(') && s.endsWith(')') && isWrappedByOuterParens(s)) {
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/\[[^\]]*\]/g, '').trim();
  const idMatch = s.match(/^([a-zA-Z_][a-zA-Z0-9_]*)$/);
  return idMatch ? idMatch[1] : s;
}

function isWrappedByOuterParens(s: string): boolean {
  if (!s.startsWith('(') || !s.endsWith(')')) return false;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (depth === 0 && i < s.length - 1) return false;
  }
  return depth === 0;
}

function splitTopLevel(expr: string, op: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') depth = Math.max(0, depth - 1);
    else if (depth === 0 && expr.startsWith(op, i)) {
      parts.push(expr.slice(start, i).trim());
      i += op.length - 1;
      start = i + 1;
    }
  }
  parts.push(expr.slice(start).trim());
  return parts;
}

function findTopLevelChar(expr: string, target: string): number {
  let depth = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') depth = Math.max(0, depth - 1);
    else if (depth === 0 && ch === target) return i;
  }
  return -1;
}

function extractIdentifiers(expr: string): string[] {
  const cleaned = expr
    .replace(/\d*'[sS]?[bBhHdDoO][0-9a-fA-F_xXzZ?]+/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ');
  const matches = cleaned.match(/\b[a-zA-Z_][a-zA-Z0-9_]*\b/g) || [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of matches) {
    if (VERILOG_KEYWORDS.has(m) || seen.has(m)) continue;
    seen.add(m);
    out.push(m);
  }
  return out;
}

function findMatchingParen(src: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function extractBalancedBlock(src: string, startIdx: number): { body: string; endIdx: number } {
  const rest = src.slice(startIdx);
  const beginMatch = rest.match(/^\s*begin\b/);
  if (beginMatch) {
    const tokenRe = /\b(begin|end)\b/g;
    tokenRe.lastIndex = startIdx + beginMatch[0].length;
    let depth = 1;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(src)) !== null) {
      if (m[1] === 'begin') depth++;
      else {
        depth--;
        if (depth === 0) {
          return {
            body: src.slice(startIdx + beginMatch[0].length, m.index),
            endIdx: m.index + m[0].length,
          };
        }
      }
    }
    return { body: src.slice(startIdx), endIdx: src.length };
  }
  const semiIdx = src.indexOf(';', startIdx);
  if (semiIdx === -1) return { body: src.slice(startIdx), endIdx: src.length };
  return { body: src.slice(startIdx, semiIdx + 1), endIdx: semiIdx + 1 };
}

export class RTLParser {
  public static parse(verilogText: string): RTLModule[] {
    const modules: RTLModule[] = [];
    const cleanCode = stripComments(verilogText);
    const moduleBlocks = cleanCode.split(/\bmodule\b/);

    for (let i = 1; i < moduleBlocks.length; i++) {
      const block = moduleBlocks[i];
      const endModuleIdx = block.search(/\bendmodule\b/);
      if (endModuleIdx === -1) continue;

      const moduleContent = block.substring(0, endModuleIdx).trim();
      const parsed = this.parseModule(moduleContent);
      if (parsed) {
        modules.push(parsed);
      }
    }

    return modules;
  }

  private static parseModule(content: string): RTLModule | null {
    const nameMatch = content.match(/^([a-zA-Z_][a-zA-Z0-9_]*)/);
    if (!nameMatch) return null;
    const name = nameMatch[1];

    const ports: RTLPort[] = [];
    const portMap = new Map<string, RTLPort>();
    const instances: RTLInstance[] = [];
    const gates: RTLGate[] = [];
    const wiresSet = new Set<string>();
    let gateCounter = 0;

    const addPort = (portName: string, direction: RTLPort['direction'], size: number) => {
      if (!portName || VERILOG_KEYWORDS.has(portName)) return;
      const existing = portMap.get(portName);
      if (existing) {
        existing.direction = direction;
        existing.size = size;
        return;
      }
      const p: RTLPort = { name: portName, direction, size };
      portMap.set(portName, p);
      ports.push(p);
      wiresSet.add(portName);
    };

    const parseRangeSize = (range?: string): number => {
      if (!range) return 1;
      const m = range.match(/\[\s*(\d+)\s*:\s*(\d+)\s*\]/);
      if (!m) return 1;
      return Math.abs(parseInt(m[1], 10) - parseInt(m[2], 10)) + 1;
    };

    // 1. Parse module header (supports ANSI port lists with multiple/comma-separated ports)
    let bodyStartIdx = nameMatch[0].length;
    const afterName = content.slice(bodyStartIdx);
    const paramHashMatch = afterName.match(/^\s*#\s*\(/);
    if (paramHashMatch) {
      const openIdx = bodyStartIdx + paramHashMatch[0].length - 1;
      const closeIdx = findMatchingParen(content, openIdx);
      if (closeIdx !== -1) bodyStartIdx = closeIdx + 1;
    }
    const headerParenMatch = content.slice(bodyStartIdx).match(/^\s*\(/);
    let headerPortSection = '';
    if (headerParenMatch) {
      const openIdx = bodyStartIdx + headerParenMatch[0].length - 1;
      const closeIdx = findMatchingParen(content, openIdx);
      if (closeIdx !== -1) {
        headerPortSection = content.slice(openIdx + 1, closeIdx);
        bodyStartIdx = closeIdx + 1;
      }
    }

    const parsePortDecls = (chunk: string) => {
      const declItems = chunk.split(/[;,]/);
      let currentDir: RTLPort['direction'] | null = null;
      let currentSize = 1;
      for (const rawItem of declItems) {
        const item = rawItem.trim();
        if (!item) continue;
        const m = item.match(/^(?:(input|output|inout)\s+)?(?:(?:wire|reg|logic|signed)\s+)*(\[\s*\d+\s*:\s*\d+\s*\])?\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:=.*)?$/);
        if (m) {
          if (m[1]) {
            currentDir = m[1] as RTLPort['direction'];
            currentSize = parseRangeSize(m[2]);
          } else if (m[2]) {
            currentSize = parseRangeSize(m[2]);
          }
          if (currentDir && m[3] && !VERILOG_KEYWORDS.has(m[3])) {
            addPort(m[3], currentDir, currentSize);
          }
        }
      }
    };

    if (headerPortSection) {
      parsePortDecls(headerPortSection);
    }

    // Move past header semicolon
    const bodySemi = content.indexOf(';', bodyStartIdx);
    const body = bodySemi !== -1 ? content.slice(bodySemi + 1) : content.slice(bodyStartIdx);

    // 2. Parse non-ANSI port declarations & internal wire/reg declarations inside body
    const portDeclRe = /\b(input|output|inout)\b([^;]+);/g;
    let pm: RegExpExecArray | null;
    while ((pm = portDeclRe.exec(body)) !== null) {
      parsePortDecls(`${pm[1]} ${pm[2]}`);
    }

    const netDeclRe = /\b(?:wire|reg|logic)\b\s*(?:signed\s+)?(\[\s*\d+\s*:\s*\d+\s*\])?\s*([^;]+);/g;
    let nm: RegExpExecArray | null;
    while ((nm = netDeclRe.exec(body)) !== null) {
      const names = nm[2].split(',');
      for (const n of names) {
        const clean = n.trim().split('=')[0].replace(/\[[^\]]*\]/g, '').trim();
        const idm = clean.match(/^([a-zA-Z_][a-zA-Z0-9_]*)$/);
        if (idm && !VERILOG_KEYWORDS.has(idm[1])) {
          wiresSet.add(idm[1]);
        }
      }
    }

    // Recursive expression parser returning a signal name (creating intermediate gates as needed)
    const buildExprNode = (rawExpr: string, targetOutput?: string): string => {
      let expr = rawExpr.trim();
      while (isWrappedByOuterParens(expr)) {
        expr = expr.slice(1, -1).trim();
      }
      if (!expr) return targetOutput || '';

      const outName = targetOutput || `_n${gateCounter}`;

      // Constants
      if (isConstLiteral(expr)) {
        if (targetOutput) {
          gates.push({ id: `gate_${gateCounter++}`, type: 'CONST', inputs: [expr], output: outName });
          wiresSet.add(outName);
        }
        return expr;
      }

      // Simple identifier (with optional bit-slice)
      const simple = cleanSignalName(expr);
      if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(simple)) {
        wiresSet.add(simple);
        if (targetOutput) {
          gates.push({ id: `gate_${gateCounter++}`, type: 'BUF', inputs: [simple], output: targetOutput });
          wiresSet.add(targetOutput);
          return targetOutput;
        }
        return simple;
      }

      // Concatenation {a, b, ...}
      if (expr.startsWith('{') && expr.endsWith('}')) {
        const ids = extractIdentifiers(expr);
        ids.forEach((id) => wiresSet.add(id));
        gates.push({ id: `gate_${gateCounter++}`, type: 'BUF', inputs: ids.length ? ids : [expr], output: outName });
        wiresSet.add(outName);
        return outName;
      }

      // Ternary MUX: cond ? tExpr : fExpr
      const qIdx = findTopLevelChar(expr, '?');
      if (qIdx !== -1) {
        const condPart = expr.slice(0, qIdx).trim();
        const rest = expr.slice(qIdx + 1);
        const cIdx = findTopLevelChar(rest, ':');
        if (cIdx !== -1) {
          const tPart = rest.slice(0, cIdx).trim();
          const fPart = rest.slice(cIdx + 1).trim();
          const cSig = buildExprNode(condPart);
          const tSig = buildExprNode(tPart);
          const fSig = buildExprNode(fPart);
          gates.push({
            id: `gate_${gateCounter++}`,
            type: 'MUX',
            inputs: [cSig, tSig, fSig].filter(Boolean),
            output: outName,
          });
          wiresSet.add(outName);
          return outName;
        }
      }

      // Logical/bitwise precedence (lowest to highest)
      const binaryOps: Array<{ op: string; type: RTLGate['type'] }> = [
        { op: '||', type: 'OR' },
        { op: '&&', type: 'AND' },
        { op: '|', type: 'OR' },
        { op: '^', type: 'XOR' },
        { op: '&', type: 'AND' },
        { op: '==', type: 'CMP' },
        { op: '!=', type: 'CMP' },
        { op: '<=', type: 'CMP' },
        { op: '>=', type: 'CMP' },
        { op: '<', type: 'CMP' },
        { op: '>', type: 'CMP' },
        { op: '+', type: 'ADD' },
        { op: '-', type: 'SUB' },
      ];

      for (const { op, type } of binaryOps) {
        const parts = splitTopLevel(expr, op);
        if (parts.length > 1) {
          // Guard against single '|' matching inside '||' or '&' inside '&&'
          if (op === '|' && expr.includes('||') && parts.some((p) => p === '')) continue;
          if (op === '&' && expr.includes('&&') && parts.some((p) => p === '')) continue;
          if (op === '-' && parts[0] === '') continue; // unary minus
          const validParts = parts.filter((p) => p.length > 0);
          if (validParts.length >= 2) {
            const inputs = validParts.map((p) => buildExprNode(p));
            gates.push({
              id: `gate_${gateCounter++}`,
              type,
              inputs,
              output: outName,
            });
            wiresSet.add(outName);
            return outName;
          }
        }
      }

      // Unary NOT (~ or !)
      if (expr.startsWith('~') || expr.startsWith('!')) {
        const inner = expr.slice(1).trim();
        const inSig = buildExprNode(inner);
        gates.push({
          id: `gate_${gateCounter++}`,
          type: 'NOT',
          inputs: inSig ? [inSig] : [],
          output: outName,
        });
        wiresSet.add(outName);
        return outName;
      }

      // Fallback: extract identifiers cleanly so wires still connect
      const ids = extractIdentifiers(expr);
      ids.forEach((id) => wiresSet.add(id));
      gates.push({
        id: `gate_${gateCounter++}`,
        type: 'LOGIC',
        inputs: ids.length ? ids : [expr],
        output: outName,
      });
      wiresSet.add(outName);
      return outName;
    };

    // 3. Parse continuous assign statements
    const assignRe = /\bassign\b\s+([^=;\n]+?)\s*=\s*([^;]+);/g;
    let am: RegExpExecArray | null;
    while ((am = assignRe.exec(body)) !== null) {
      const lhs = cleanSignalName(am[1]);
      const rhs = am[2].trim();
      if (lhs && rhs) {
        wiresSet.add(lhs);
        buildExprNode(rhs, lhs);
      }
    }

    // 4. Parse always / always_ff / always_comb blocks (flip-flops, counters, FSMs, muxes)
    const alwaysRe = /\b(always_ff|always_comb|always_latch|always)\b\s*(?:@\s*\(([^)]*)\)|@\s*\*|)?/g;
    let alm: RegExpExecArray | null;
    const alwaysRanges: Array<[number, number]> = [];
    while ((alm = alwaysRe.exec(body)) !== null) {
      const kind = alm[1];
      const sens = alm[2] || '';
      const isSeq = kind === 'always_ff' || /\b(posedge|negedge)\b/.test(sens);
      const blockStart = alm.index + alm[0].length;
      const { body: blockBody, endIdx } = extractBalancedBlock(body, blockStart);
      alwaysRanges.push([alm.index, endIdx]);
      alwaysRe.lastIndex = endIdx;

      const sensSignals = extractIdentifiers(sens);
      const conditionSignals = extractIdentifiers(
        Array.from(blockBody.matchAll(/\b(?:if|case|casex|casez)\s*\(([^)]*)\)/g))
          .map((m) => m[1])
          .join(' ')
      );

      // Collect LHS targets and all RHS identifiers assigned inside this always block
      const targetInputs = new Map<string, Set<string>>();
      const assignStmtRe = /\b([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:\[[^\]]*\])?\s*(<=|=)\s*([^;]+);/g;
      let stm: RegExpExecArray | null;
      while ((stm = assignStmtRe.exec(blockBody)) !== null) {
        const lhs = stm[1];
        if (VERILOG_KEYWORDS.has(lhs)) continue;
        // Skip comparisons like ==, !=, <= inside if(...)
        const prefixChar = blockBody[stm.index - 1];
        if (prefixChar === '=' || prefixChar === '!' || prefixChar === '<' || prefixChar === '>') continue;
        const rhsIds = extractIdentifiers(stm[3]);
        let set = targetInputs.get(lhs);
        if (!set) {
          set = new Set<string>();
          targetInputs.set(lhs, set);
        }
        sensSignals.forEach((s) => set!.add(s));
        conditionSignals.forEach((s) => {
          if (s !== lhs) set!.add(s);
        });
        rhsIds.forEach((s) => {
          if (s !== lhs) set!.add(s);
        });
        wiresSet.add(lhs);
      }

      targetInputs.forEach((inSet, lhs) => {
        const inputs = Array.from(inSet);
        inputs.forEach((s) => wiresSet.add(s));
        gates.push({
          id: `gate_${gateCounter++}`,
          type: isSeq ? 'DFF' : 'LOGIC',
          inputs,
          output: lhs,
        });
      });
    }

    // 5. Parse submodule instantiations (supports multi-line port maps and optional #(...) params)
    const outsideAlways = (() => {
      if (alwaysRanges.length === 0) return body;
      let out = '';
      let cursor = 0;
      for (const [s, e] of alwaysRanges) {
        out += body.slice(cursor, s) + '\n';
        cursor = e;
      }
      out += body.slice(cursor);
      return out;
    })();

    const instRe = /(?:^|[;\n])\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:#\s*\([^)]*\)\s*)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*?)\)\s*;/g;
    let im: RegExpExecArray | null;
    while ((im = instRe.exec(outsideAlways)) !== null) {
      const moduleType = im[1];
      const instName = im[2];
      const connStr = im[3];
      if (VERILOG_KEYWORDS.has(moduleType) || VERILOG_KEYWORDS.has(instName)) continue;
      if (!connStr.includes('.')) continue;

      const connections: Record<string, string> = {};
      const connMatches = connStr.matchAll(/\.([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([^)]*?)\s*\)/g);
      for (const match of connMatches) {
        const sig = cleanSignalName(match[2]);
        if (sig) {
          connections[match[1]] = sig;
          wiresSet.add(sig);
        }
      }
      if (Object.keys(connections).length > 0) {
        instances.push({ name: instName, moduleType, connections });
      }
    }

    return {
      name,
      ports,
      instances,
      gates,
      wires: Array.from(wiresSet),
    };
  }
}
