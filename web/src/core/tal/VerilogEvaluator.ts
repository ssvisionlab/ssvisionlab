/**
 * VerilogEvaluator.ts
 * Fully-featured generalized Verilog compilation, transpilation, and real-time simulation engine
 * Supports:
 *  - Arbitrary signal widths (sw, led, seg, an, etc.)
 *  - Bit/part selects (e.g., sw[5], led[15:8])
 *  - Continuous assignments (assign)
 *  - Concatenations (e.g., {sw[7:0], btnC})
 *  - Replications (e.g., {16{sw[0]}})
 *  - All standard Verilog operators (&, |, ^, ~, +, -, ?, :, etc.)
 *  - Behavioral blocks (always @(*))
 *  - Sequential blocks (always @(posedge clk)) with non-blocking (<=) semantics
 */

import { EngineeringDatabase } from '../compiler/CompilerFrontEnd';

export interface VerilogVar {
  name: string;
  type: 'input' | 'output' | 'wire' | 'reg' | 'logic';
  width: number;
  msb: number;
  lsb: number;
}

export class VerilogEvaluator {
  public code: string = '';
  public vars: Map<string, VerilogVar> = new Map();
  public continuousAssigns: Array<{ lhs: string; rhs: string }> = [];
  public combinationalBlocks: string[] = []; // JS code for always @(*)
  public sequentialBlocks: string[] = [];    // JS code for always @(posedge clk)
  
  // Simulation State
  public state: Record<string, any> = {};
  public nextState: Record<string, any> = {};

  // Design Graph Children
  public children: Map<string, { evaluator: VerilogEvaluator; instanceNode: any }> = new Map();

  constructor(verilogCode: string, isTop: boolean = false, projectFiles?: Record<string, any>) {
    this.code = verilogCode;
    if (isTop) {
      this.initializeDefaultBasys3Vars();
    }
    this.parse();
    this.buildDesignGraph(projectFiles);
  }

  private buildDesignGraph(projectFiles?: Record<string, any>) {
    if (!projectFiles) return;
    const moduleNameMatch = this.code.match(/module\s+([a-zA-Z0-9_]+)/);
    const moduleName = moduleNameMatch ? moduleNameMatch[1] : '';
    const modRec = EngineeringDatabase.getInstance().modules.get(moduleName);
    if (modRec) {
      for (const inst of modRec.instances) {
        const childModRec = EngineeringDatabase.getInstance().modules.get(inst.moduleType);
        if (childModRec) {
          let childCode = '';
          const foundFile = Object.values(projectFiles).find((f: any) => 
            f.path === childModRec.sourceFile || 
            f.name === childModRec.sourceFile ||
            f.path.endsWith(childModRec.sourceFile) ||
            (f.content && f.content.includes(`module ${inst.moduleType}`))
          );
          if (foundFile) {
            childCode = foundFile.content;
          }
          if (childCode) {
            const childEvaluator = new VerilogEvaluator(childCode, false, projectFiles);
            this.children.set(inst.instanceName, {
              evaluator: childEvaluator,
              instanceNode: inst
            });
          }
        }
      }
    }
  }

  private initializeDefaultBasys3Vars() {
    // Pre-populate standard Basys3 ports with default widths so they are always ready
    const defaults: Array<[string, 'input' | 'output', number]> = [
      ['clk', 'input', 1],
      ['sw', 'input', 16],
      ['led', 'output', 16],
      ['seg', 'output', 7],
      ['an', 'output', 4],
      ['dp', 'output', 1],
      ['btnC', 'input', 1],
      ['btnU', 'input', 1],
      ['btnL', 'input', 1],
      ['btnR', 'input', 1],
      ['btnD', 'input', 1]
    ];

    for (const [name, type, width] of defaults) {
      this.vars.set(name, {
        name,
        type,
        width,
        msb: width - 1,
        lsb: 0
      });
      this.state[name] = 0;
    }
  }

  /**
   * Cleans Verilog comments and whitespace
   */
  public cleanCode(src: string): string {
    return src
      .replace(/\/\/.*/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Helper to extract a balanced procedural block starting at a given index
   */
  private extractProceduralBlock(str: string, startIndex: number): { body: string; endIndex: number } {
    let index = startIndex;
    // Skip leading spaces
    while (index < str.length && /\s/.test(str[index])) {
      index++;
    }

    if (index >= str.length) {
      return { body: '', endIndex: index };
    }

    // Check if it starts with 'begin'
    if (str.startsWith('begin', index)) {
      let depth = 0;
      let pos = index;
      while (pos < str.length) {
        if (str.startsWith('begin', pos) && (pos === 0 || !/[a-zA-Z0-9_]/.test(str[pos - 1])) && !/[a-zA-Z0-9_]/.test(str[pos + 5] || '')) {
          depth++;
          pos += 5;
        } else if (str.startsWith('end', pos) && (pos === 0 || !/[a-zA-Z0-9_]/.test(str[pos - 1])) && !/[a-zA-Z0-9_]/.test(str[pos + 3] || '')) {
          depth--;
          pos += 3;
          if (depth === 0) {
            return { body: str.slice(index + 5, pos - 3).trim(), endIndex: pos };
          }
        } else {
          pos++;
        }
      }
      return { body: str.slice(index + 5).trim(), endIndex: str.length };
    }

    // Check if it's a case statement (stops at 'endcase')
    if (str.startsWith('case', index)) {
      const endcaseIndex = str.indexOf('endcase', index);
      if (endcaseIndex !== -1) {
        return { body: str.slice(index, endcaseIndex + 7).trim(), endIndex: endcaseIndex + 7 };
      }
    }

    const semicolonIndex = str.indexOf(';', index);
    if (semicolonIndex !== -1) {
      return { body: str.slice(index, semicolonIndex + 1).trim(), endIndex: semicolonIndex + 1 };
    }

    return { body: str.slice(index).trim(), endIndex: str.length };
  }

  /**
   * Parse Verilog module structure, signals, assignments, and procedural blocks
   */
  public parse() {
    const clean = this.cleanCode(this.code);
    
    // 1. Parse variable declarations and module ports line by line
    const lines = clean.split(/[;,]/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      
      const match = line.match(/\b(input|output|wire|reg|logic)\b\s*(?:\b(?:wire|reg|logic)\b)?\s*(\[[0-9]+\s*:\s*[0-9]+\])?\s*([a-zA-Z0-9_,\s[\]:]+)/);
      if (match) {
        const type = match[1] as any;
        const range = match[2];
        const namesStr = match[3];

        let msb = 0;
        let lsb = 0;
        let width = 1;

        if (range) {
          const rangeMatch = range.match(/\[\s*(\d+)\s*:\s*(\d+)\s*\]/);
          if (rangeMatch) {
            msb = parseInt(rangeMatch[1], 10);
            lsb = parseInt(rangeMatch[2], 10);
            width = Math.abs(msb - lsb) + 1;
          }
        }

        const names = namesStr.split(',').map(n => n.replace(/[()]/g, '').trim());
        for (let fullName of names) {
          if (!fullName) continue;
          
          let arraySize = 0;
          const arrayMatch = fullName.match(/^([a-zA-Z0-9_]+)\s*\[\s*(\d+)\s*:\s*(\d+)\s*\]/);
          const arrayMatchSingle = fullName.match(/^([a-zA-Z0-9_]+)\s*\[\s*(\d+)\s*\]/);
          
          let name = fullName;
          if (arrayMatch) {
            name = arrayMatch[1];
            const a = parseInt(arrayMatch[2], 10);
            const b = parseInt(arrayMatch[3], 10);
            arraySize = Math.abs(a - b) + 1;
          } else if (arrayMatchSingle) {
            name = arrayMatchSingle[1];
            arraySize = parseInt(arrayMatchSingle[2], 10);
          } else {
            name = fullName.split('[')[0].trim();
          }

          name = name.replace(/^(wire|reg|logic|input|output)\s+/, '').trim();
          if (!name || ['wire', 'reg', 'logic', 'input', 'output'].includes(name)) continue;

          const existing = this.vars.get(name);
          const finalType = (existing && (existing.type === 'input' || existing.type === 'output'))
            ? existing.type
            : type;

          this.vars.set(name, { name, type: finalType, width, msb, lsb });
          if (this.state[name] === undefined) {
            if (arraySize > 0) {
              this.state[name] = new Array(arraySize).fill(0);
            } else {
              this.state[name] = 0;
            }
          }
        }
      }
    }

    // 2. Parse continuous assignments
    const assignRegex = /\bassign\b\s+([^=;]+)\s*=\s*([^;]+);/g;
    let match;
    while ((match = assignRegex.exec(clean)) !== null) {
      this.continuousAssigns.push({
        lhs: match[1].trim(),
        rhs: match[2].trim()
      });
    }

    // 3 & 4. Parse procedural always @(*) and @(posedge clk) blocks using balanced extraction
    const alwaysRegex = /\balways\s*@\s*\(\s*([^)]+)\s*\)/g;
    while ((match = alwaysRegex.exec(clean)) !== null) {
      const sensitivity = match[1].trim();
      const afterMatchIndex = alwaysRegex.lastIndex;
      const { body, endIndex } = this.extractProceduralBlock(clean, afterMatchIndex);
      
      const isSequential = sensitivity.includes('posedge');
      const jsBody = this.transpileProceduralBody(body, isSequential);
      
      if (jsBody) {
        if (isSequential) {
          this.sequentialBlocks.push(jsBody);
        } else {
          this.combinationalBlocks.push(jsBody);
        }
      }
      
      // Move regex index forward to avoid parsing nested code as top-level always blocks
      alwaysRegex.lastIndex = endIndex;
    }
  }

  /**
   * Transpiles standard Verilog expressions to highly accurate JS math/bitwise code
   */
  public transpileExpression(expr: string): string {
    let js = expr.trim();

    // Remove outer parentheses if matched
    if (js.startsWith('(') && js.endsWith(')') && this.hasBalancedParens(js.slice(1, -1))) {
      js = js.slice(1, -1).trim();
    }

    // Translate Verilog numeric literals: size'base_val
    js = js.replace(/\b(\d+)'\s*([hboHdD])\s*([0-9a-fA-F_xzXZ]+)\b/g, (_, size, base, val) => {
      const cleanVal = val.replace(/_/g, '');
      if (base.toLowerCase() === 'h') return String(parseInt(cleanVal, 16));
      if (base.toLowerCase() === 'b') return String(parseInt(cleanVal.replace(/[xXzZ]/g, '0'), 2));
      if (base.toLowerCase() === 'o') return String(parseInt(cleanVal, 8));
      if (base.toLowerCase() === 'd') return String(parseInt(cleanVal, 10));
      return '0';
    });

    // Handle single-bit Verilog literals like 1'b1 or 1'b0
    js = js.replace(/\b1'b([01])\b/g, '$1');

    // Handle replications: {count{expr}}
    const replicationRegex = /\{\s*(\d+)\s*\{\s*([^}]+)\s*\}\s*\}/g;
    while (replicationRegex.test(js)) {
      js = js.replace(replicationRegex, (_, countStr, innerExpr) => {
        const count = parseInt(countStr, 10);
        const transInner = this.transpileExpression(innerExpr);
        const width = this.estimateExpressionWidth(innerExpr);
        return `replicate(${transInner}, ${width}, ${count})`;
      });
    }

    // Handle concatenations: {expr1, expr2, ...}
    const concatRegex = /\{([^{}]+)\}/g;
    while (concatRegex.test(js)) {
      js = js.replace(concatRegex, (_, listStr) => {
        const parts = listStr.split(',').map(s => s.trim());
        let resultExpr = '0';
        let totalShift = 0;
        
        // Accumulate from right to left
        for (let i = parts.length - 1; i >= 0; i--) {
          const part = parts[i];
          const transPart = this.transpileExpression(part);
          const partWidth = this.estimateExpressionWidth(part);
          if (totalShift === 0) {
            resultExpr = `(${transPart})`;
          } else {
            resultExpr = `((${transPart} << ${totalShift}) | ${resultExpr})`;
          }
          totalShift += partWidth;
        }
        return resultExpr;
      });
    }

    // Translate part-selects: var[msb:lsb] -> ((var >> lsb) & mask)
    js = js.replace(/\b([a-zA-Z_][a-zA-Z0-9_]*)\s*\[\s*(\d+)\s*:\s*(\d+)\s*\]/g, (_, name, msbStr, lsbStr) => {
      const msb = parseInt(msbStr, 10);
      const lsb = parseInt(lsbStr, 10);
      const width = Math.abs(msb - lsb) + 1;
      const mask = (1 << width) - 1;
      return `((${name} >> ${lsb}) & ${mask})`;
    });

    // Translate bit-selects: var[bit] -> ((var >> bit) & 1)
    js = js.replace(/\b([a-zA-Z_][a-zA-Z0-9_]*)\s*\[\s*([a-zA-Z0-9_+-\s]+)\s*\]/g, (m, name, bitExpr) => {
      // If bit expression is just a number
      if (/^\d+$/.test(bitExpr.trim())) {
        return `((${name} >> ${bitExpr.trim()}) & 1)`;
      }
      // If it is a dynamic expression
      const transBit = this.transpileExpression(bitExpr);
      return `((${name} >> (${transBit})) & 1)`;
    });

    // Replace other standard logic operators
    js = js.replace(/\bbegin\b/g, '{')
           .replace(/\bend\b/g, '}')
           .replace(/&&/g, ' && ')
           .replace(/\|\|/g, ' || ')
           .replace(/===/g, ' === ')
           .replace(/!==/g, ' !== ')
           .replace(/==/g, ' === ')
           .replace(/!=/g, ' !== ')
           .replace(/~/g, ' ~ ')
           .replace(/!/g, ' ! ');

    // Match variables to state dictionary reference with negative lookbehind to avoid double-prefixing
    const varNames = Array.from(this.vars.keys());
    for (const name of varNames) {
      const varWordRegex = new RegExp(`(?<!state\\.|nextState\\.)\\b${name}\\b(?!\\.)`, 'g');
      js = js.replace(varWordRegex, `state.${name}`);
    }

    return js;
  }

  /**
   * Estimating width of an expression to handle shift scaling in concatenations
   */
  public estimateExpressionWidth(expr: string): number {
    expr = expr.trim();
    // Bit select e.g. sw[5]
    if (expr.includes('[') && !expr.includes(':')) return 1;
    // Part select e.g. sw[15:8]
    const partMatch = expr.match(/\[\s*(\d+)\s*:\s*(\d+)\s*\]/);
    if (partMatch) {
      return Math.abs(parseInt(partMatch[1], 10) - parseInt(partMatch[2], 10)) + 1;
    }
    // Verilog numbers e.g. 16'hFFFF or 8'b0
    const numMatch = expr.match(/^(\d+)'/);
    if (numMatch) {
      return parseInt(numMatch[1], 10);
    }
    // Direct variables
    const varName = expr.match(/^[a-zA-Z_][a-zA-Z0-9_]*/)?.[0];
    if (varName && this.vars.has(varName)) {
      return this.vars.get(varName)!.width;
    }
    return 1;
  }

  private hasBalancedParens(str: string): boolean {
    let depth = 0;
    for (const ch of str) {
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth < 0) return false;
      }
    }
    return depth === 0;
  }

  /**
   * Transpile Verilog procedural code block (inside always block) to clean JavaScript code
   */
  private transpileProceduralBody(body: string, isSequential: boolean): string {
    let js = body;

    // Replace begin/end with { }
    js = js.replace(/\bbegin\b/g, '{').replace(/\bend\b/g, '}');

    // Transpile if/else
    js = js.replace(/\bif\s*\(([^)]+)\)/g, (_, cond) => {
      return `if (${this.transpileExpression(cond)})`;
    });

    // Transpile case statements
    js = js.replace(/\bcase\s*\(([^)]+)\)/g, (_, expr) => {
      return `switch (${this.transpileExpression(expr)}) {`;
    });
    js = js.replace(/\bendcase\b/g, '}');

    // Case items: we want to convert case items in Verilog to case/default in JS.
    // In Verilog, case items look like: "pattern: statement;" or "pattern: { statements; }"
    // A regex can match "pattern : " where pattern does not contain "case" or "?" or "if".
    // Let's replace: "pattern :" with "case pattern:" or "default:"
    js = js.replace(/\b([a-zA-Z0-9_'`]+|default)\s*:\s*/g, (match, cond) => {
      const cleanCond = cond.trim();
      if (cleanCond === 'default') return 'default: ';
      // Check if it's a number or wire identifier
      if (/^case|switch|if|else|\?/.test(cleanCond)) return match;
      return `case ${this.transpileExpression(cleanCond)}: `;
    });

    // Now convert assignments: "lhs <= rhs;" or "lhs = rhs;"
    const targetState = isSequential ? 'nextState' : 'state';

    // Convert LHS concatenations: "{var1, var2, ...} = rhs;" or "{var1, var2, ...} <= rhs;"
    const concatAssignRegex = /\{\s*([a-zA-Z0-9_,\s[\]:]+)\s*\}\s*(<=|=)\s*([^;]+);/g;
    js = js.replace(concatAssignRegex, (m, listStr, op, rhs) => {
      const parts = listStr.split(',').map(s => s.trim());
      const transRhs = this.transpileExpression(rhs);
      
      let outCode = `const temp_concat = ${transRhs}; `;
      let currentShift = 0;
      
      // Process from right to left
      for (let i = parts.length - 1; i >= 0; i--) {
        const part = parts[i];
        const width = this.estimateExpressionWidth(part);
        const mask = (1 << width) - 1;
        
        // Formulate assignment to the part variable
        if (this.vars.has(part)) {
          outCode += `${targetState}.${part} = (temp_concat >> ${currentShift}) & ${mask}; `;
        } else {
          outCode += `${part} = (temp_concat >> ${currentShift}) & ${mask}; `;
        }
        currentShift += width;
      }
      outCode += `break_placeholder;`;
      return outCode;
    });
    
    // We match any assignment: "lhs <= rhs;" or "lhs = rhs;"
    // LHS is word, optionally followed by bit/part select [range]
    const assignRegex = /\b([a-zA-Z_][a-zA-Z0-9_]*(?:\s*\[\s*[^\]]+\])?)\s*(<=|=)\s*([^;]+);/g;
    js = js.replace(assignRegex, (m, lhs, op, rhs) => {
      const cleanLhs = lhs.trim();
      const cleanRhs = rhs.trim();

      if (['if', 'else', 'case', 'switch', 'return'].includes(cleanLhs)) {
        return m;
      }

      const transRhs = this.transpileExpression(cleanRhs);

      // Bracket select LHS: e.g., led[5] or rf[waddr] or led[bit_index]
      const bracketMatch = cleanLhs.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\[\s*([^\]]+)\s*\]$/);
      if (bracketMatch) {
        const name = bracketMatch[1];
        const idxExpr = bracketMatch[2].trim();
        
        // Check if the index expression is a range (part select) e.g., "15:8"
        const partMatch = idxExpr.match(/^(\d+)\s*:\s*(\d+)$/);
        if (partMatch) {
          const msb = parseInt(partMatch[1], 10);
          const lsb = parseInt(partMatch[2], 10);
          return `${targetState}.${name} = setPartSelect(${targetState}.${name}, ${msb}, ${lsb}, ${transRhs}); break_placeholder;`;
        }

        // It is a single index (bit select or array index)
        const isArray = Array.isArray(this.state[name]);
        const transIdx = this.transpileExpression(idxExpr);
        if (isArray) {
          return `${targetState}.${name}[${transIdx}] = ${transRhs}; break_placeholder;`;
        } else {
          return `${targetState}.${name} = (${targetState}.${name} & ~(1 << ${transIdx})) | ((${transRhs} & 1) << ${transIdx}); break_placeholder;`;
        }
      }

      // Direct variable LHS: e.g., led
      if (this.vars.has(cleanLhs)) {
        return `${targetState}.${cleanLhs} = ${transRhs}; break_placeholder;`;
      }

      return `${cleanLhs} = ${transRhs}; break_placeholder;`;
    });

    // Clean up case item break fall-through.
    // In Verilog, each case item does not fall through, so we should append "break;"
    // We can replace our break_placeholder with "break;" or blank if it's not inside a case.
    let finalJs = '';
    let switchDepth = 0;
    let i = 0;
    while (i < js.length) {
      if (js.startsWith('switch', i)) {
        switchDepth++;
        finalJs += 'switch';
        i += 6;
      } else if (js[i] === '}' && switchDepth > 0) {
        switchDepth--;
        finalJs += '}';
        i++;
      } else if (js.startsWith('break_placeholder;', i)) {
        if (switchDepth > 0) {
          finalJs += 'break;';
        }
        i += 18;
      } else {
        finalJs += js[i];
        i++;
      }
    }

    return finalJs;
  }

  /**
   * Convert an individual assignment (blocking or non-blocking) to JS representation
   */
  private transpileAssignment(line: string, isSequential: boolean): string {
    const isNonBlocking = line.includes('<=');
    const parts = line.split(isNonBlocking ? '<=' : '=');
    if (parts.length !== 2) {
      return this.transpileExpression(line);
    }

    const lhs = parts[0].trim();
    const rhs = parts[1].trim();
    const transRhs = this.transpileExpression(rhs);
    const targetState = isSequential ? 'nextState' : 'state';

    const bracketMatch = lhs.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\[\s*([^\]]+)\s*\]$/);
    if (bracketMatch) {
      const name = bracketMatch[1];
      const idxExpr = bracketMatch[2].trim();
      
      const partMatch = idxExpr.match(/^(\d+)\s*:\s*(\d+)$/);
      if (partMatch) {
        const msb = parseInt(partMatch[1], 10);
        const lsb = parseInt(partMatch[2], 10);
        return `${targetState}.${name} = setPartSelect(${targetState}.${name}, ${msb}, ${lsb}, ${transRhs})`;
      }

      const isArray = Array.isArray(this.state[name]);
      const transIdx = this.transpileExpression(idxExpr);
      if (isArray) {
        return `${targetState}.${name}[${transIdx}] = ${transRhs}`;
      } else {
        return `${targetState}.${name} = (${targetState}.${name} & ~(1 << ${transIdx})) | ((${transRhs} & 1) << ${transIdx})`;
      }
    }

    // Direct variable LHS: e.g., led = expr;
    if (this.vars.has(lhs)) {
      return `${targetState}.${lhs} = ${transRhs}`;
    }

    return `${this.transpileExpression(lhs)} = ${transRhs}`;
  }

  /**
   * Evaluates the simulator outputs given physical interactive inputs (switches, buttons)
   */
  public evaluate(inputs: Record<string, number>, isClkEdge: boolean = false): Record<string, number> {
    // 1. Copy inputs into simulator state (sort to process direct vectors like 'sw' before bit-selects like 'sw[0]')
    const sortedKeys = Object.keys(inputs).sort((a, b) => {
      const aIsBus = a.includes('[');
      const bIsBus = b.includes('[');
      if (aIsBus && !bIsBus) return 1;
      if (!aIsBus && bIsBus) return -1;
      return 0;
    });

    for (const key of sortedKeys) {
      // Handle bus-format like sw[5]
      const match = key.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\[\s*(\d+)\s*\]$/);
      if (match) {
        const name = match[1];
        const bit = parseInt(match[2], 10);
        const val = inputs[key];
        if (this.vars.has(name)) {
          this.state[name] = (this.state[name] & ~(1 << bit)) | ((val & 1) << bit);
        }
      } else {
        // Direct format like btnC
        if (this.vars.has(key)) {
          this.state[key] = inputs[key];
        }
      }
    }

    // Helper functions in execution scope
    const replicate = (val: number, width: number, count: number): number => {
      let res = 0;
      for (let i = 0; i < count; i++) {
        res = (res << width) | (val & ((1 << width) - 1));
      }
      return res;
    };

    const setPartSelect = (val: number, msb: number, lsb: number, rhs: number): number => {
      const mask = ((1 << (msb - lsb + 1)) - 1) << lsb;
      return (val & ~mask) | ((rhs << lsb) & mask);
    };

    // Propagate inputs to and evaluate sequential logic of child instances on positive edge of clock
    if (isClkEdge) {
      for (const [instName, { evaluator, instanceNode }] of this.children.entries()) {
        const childInputs: Record<string, number> = {};
        for (const conn of instanceNode.connections) {
          const isInput = evaluator.vars.get(conn.port)?.type === 'input';
          if (isInput) {
            const parentVal = Function('state', 'replicate', 'setPartSelect', `return (${this.transpileExpression(conn.signal)});`)(this.state, replicate, setPartSelect);
            childInputs[conn.port] = parentVal;
          }
        }
        // Evaluate child with isClkEdge = true
        const childOutputs = evaluator.evaluate(childInputs, true);
        for (const conn of instanceNode.connections) {
          const isOutput = evaluator.vars.get(conn.port)?.type === 'output';
          if (isOutput) {
            const lhs = conn.signal;
            const rhsVal = childOutputs[conn.port] ?? childOutputs[`${conn.port}[0]`] ?? 0;
            const bitMatch = lhs.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\[\s*(\d+)\s*\]$/);
            if (bitMatch) {
              const name = bitMatch[1];
              const bit = parseInt(bitMatch[2], 10);
              this.state[name] = (this.state[name] & ~(1 << bit)) | ((rhsVal & 1) << bit);
            } else {
              const partMatch = lhs.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\[\s*(\d+)\s*:\s*(\d+)\s*\]$/);
              if (partMatch) {
                const name = partMatch[1];
                const msb = parseInt(partMatch[2], 10);
                const lsb = parseInt(partMatch[3], 10);
                this.state[name] = setPartSelect(this.state[name], msb, lsb, rhsVal);
              } else {
                this.state[lhs] = rhsVal;
              }
            }
          }
        }
      }

      // Execute parent's sequential blocks
      this.nextState = {};
      Object.keys(this.state).forEach(k => {
        if (Array.isArray(this.state[k])) {
          this.nextState[k] = [...this.state[k]];
        } else {
          this.nextState[k] = this.state[k];
        }
      });
      
      for (const block of this.sequentialBlocks) {
        try {
          const state = this.state;
          const nextState = this.nextState;
          Function('state', 'nextState', 'replicate', 'setPartSelect', block)(
            state,
            nextState,
            replicate,
            setPartSelect
          );
        } catch (e) {
          console.warn('[VerilogEvaluator] Sequential block execution failed', e);
        }
      }
      
      this.state = { ...this.nextState };
    }

    // 3. Continuously execute combinational blocks, continuous assignments, and child combinational evaluations until signals settle (up to 20 cycles)
    let settled = false;
    let iterations = 0;
    const maxIterations = 20;

    while (!settled && iterations < maxIterations) {
      const prevStateStr = JSON.stringify(this.state);
      
      // Evaluate always @(*) combinational blocks
      for (const block of this.combinationalBlocks) {
        try {
          const state = this.state;
          Function('state', 'replicate', 'setPartSelect', block)(state, replicate, setPartSelect);
        } catch (e) {
          console.warn('[VerilogEvaluator] Combinational block execution failed', e);
        }
      }

      // Evaluate continuous assignments
      for (const assign of this.continuousAssigns) {
        try {
          const lhs = assign.lhs;
          const transRhs = this.transpileExpression(assign.rhs);
          const state = this.state;
          const rhsVal = Function('state', 'replicate', 'setPartSelect', `return (${transRhs});`)(state, replicate, setPartSelect);

          // Write back to state
          const bitMatch = lhs.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\[\s*(\d+)\s*\]$/);
          if (bitMatch) {
            const name = bitMatch[1];
            const bit = parseInt(bitMatch[2], 10);
            this.state[name] = (this.state[name] & ~(1 << bit)) | ((rhsVal & 1) << bit);
          } else {
            const partMatch = lhs.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\[\s*(\d+)\s*:\s*(\d+)\s*\]$/);
            if (partMatch) {
              const name = partMatch[1];
              const msb = parseInt(partMatch[2], 10);
              const lsb = parseInt(partMatch[3], 10);
              this.state[name] = setPartSelect(this.state[name], msb, lsb, rhsVal);
            } else if (this.vars.has(lhs)) {
              this.state[lhs] = rhsVal;
            }
          }
        } catch (e) {
          // ignore or warn
        }
      }

      // Propagate to and evaluate children combinational logic
      for (const [instName, { evaluator, instanceNode }] of this.children.entries()) {
        const childInputs: Record<string, number> = {};
        for (const conn of instanceNode.connections) {
          const isInput = evaluator.vars.get(conn.port)?.type === 'input';
          if (isInput) {
            const parentVal = Function('state', 'replicate', 'setPartSelect', `return (${this.transpileExpression(conn.signal)});`)(this.state, replicate, setPartSelect);
            childInputs[conn.port] = parentVal;
          }
        }
        // Evaluate child with isClkEdge = false
        const childOutputs = evaluator.evaluate(childInputs, false);
        for (const conn of instanceNode.connections) {
          const isOutput = evaluator.vars.get(conn.port)?.type === 'output';
          if (isOutput) {
            const lhs = conn.signal;
            const rhsVal = childOutputs[conn.port] ?? childOutputs[`${conn.port}[0]`] ?? 0;
            const bitMatch = lhs.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\[\s*(\d+)\s*\]$/);
            if (bitMatch) {
              const name = bitMatch[1];
              const bit = parseInt(bitMatch[2], 10);
              this.state[name] = (this.state[name] & ~(1 << bit)) | ((rhsVal & 1) << bit);
            } else {
              const partMatch = lhs.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\[\s*(\d+)\s*:\s*(\d+)\s*\]$/);
              if (partMatch) {
                const name = partMatch[1];
                const msb = parseInt(partMatch[2], 10);
                const lsb = parseInt(partMatch[3], 10);
                this.state[name] = setPartSelect(this.state[name], msb, lsb, rhsVal);
              } else {
                this.state[lhs] = rhsVal;
              }
            }
          }
        }
      }

      settled = (JSON.stringify(this.state) === prevStateStr);
      iterations++;
    }

    // 4. Return formatted outputs (led[0], led[1], ..., seg[0], seg[1], etc.)
    const outputs: Record<string, number> = {};
    for (const [name, variable] of this.vars.entries()) {
      if (variable.type === 'output') {
        if (variable.width > 1) {
          for (let i = 0; i < variable.width; i++) {
            outputs[`${name}[${i}]`] = (this.state[name] >> i) & 1;
            outputs[`${name}${i}`] = outputs[`${name}[${i}]`];
          }
        } else {
          outputs[name] = this.state[name] & 1;
        }
      }
    }

    return outputs;
  }
}

/**
 * Direct replacement for standard logic evaluation
 */
export function evaluateVerilogLogic(
  verilogContent: string,
  inputs: Record<string, number>,
  isClkEdge: boolean = false,
  projectFiles?: Record<string, any>
): Record<string, number> {
  if (!verilogContent) {
    // If empty code, do simple direct bypass: led[i] = sw[i]
    const outputs: Record<string, number> = {};
    for (let i = 0; i < 16; i++) {
      outputs[`led[${i}]`] = inputs[`sw[${i}]`] ?? inputs[`sw${i}`] ?? 0;
      outputs[`led${i}`] = outputs[`led[${i}]`];
    }
    return outputs;
  }
  
  try {
    const simulator = new VerilogEvaluator(verilogContent, true, projectFiles);
    return simulator.evaluate(inputs, isClkEdge);
  } catch (err) {
    console.error('[VerilogEvaluator] simulation exception:', err);
    // Simple direct bypass on crash
    const outputs: Record<string, number> = {};
    for (let i = 0; i < 16; i++) {
      outputs[`led[${i}]`] = inputs[`sw[${i}]`] ?? inputs[`sw${i}`] ?? 0;
      outputs[`led${i}`] = outputs[`led[${i}]`];
    }
    return outputs;
  }
}
