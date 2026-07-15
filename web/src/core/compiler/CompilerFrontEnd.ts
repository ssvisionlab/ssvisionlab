import { HDLDiagnostic } from '../tal/fpgaEngine';

export interface SourceLocation {
  line: number;
  column: number;
  offset: number;
  file: string;
}

export interface Token {
  type: 'Keyword' | 'Identifier' | 'Number' | 'Operator' | 'String' | 'Comment' | 'Directive' | 'Punctuation';
  value: string;
  loc: SourceLocation;
}

export const VERILOG_KEYWORDS = new Set([
  'module', 'endmodule', 'input', 'output', 'inout', 'wire', 'reg', 'logic', 'parameter', 'localparam',
  'assign', 'always', 'always_ff', 'always_comb', 'always_latch', 'case', 'endcase', 'default',
  'if', 'else', 'for', 'while', 'repeat', 'generate', 'endgenerate', 'function', 'endfunction',
  'task', 'endtask', 'begin', 'end', 'posedge', 'negedge', 'initial', 'tri', 'integer', 'genvar'
]);

// ── AST NODES ────────────────────────────────────────────────────────────────

export interface ASTNode {
  type: string;
  loc: SourceLocation;
}

export interface ProgramNode extends ASTNode {
  type: 'Program';
  modules: ModuleDeclarationNode[];
}

export interface ModuleDeclarationNode extends ASTNode {
  type: 'ModuleDeclaration';
  name: string;
  ports: PortNode[];
  parameters: ParameterNode[];
  declarations: DeclarationNode[];
  assigns: ContinuousAssignNode[];
  alwaysBlocks: AlwaysBlockNode[];
  instances: InstanceDeclarationNode[];
  bodyTokens: Token[];
  functions: FunctionNode[];
  tasks: TaskNode[];
  generateBlocks: GenerateBlockNode[];
  caseStatements: CaseStatementNode[];
}

export interface PortNode extends ASTNode {
  type: 'Port';
  name: string;
  direction: 'input' | 'output' | 'inout';
  dataType: 'wire' | 'reg' | 'logic' | '';
  width: number;
  msb: number;
  lsb: number;
}

export interface ParameterNode extends ASTNode {
  type: 'Parameter';
  name: string;
  value: string;
}

export interface DeclarationNode extends ASTNode {
  type: 'Declaration';
  declType: 'wire' | 'reg' | 'logic';
  name: string;
  width: number;
  msb: number;
  lsb: number;
}

export interface ContinuousAssignNode extends ASTNode {
  type: 'ContinuousAssign';
  lhs: string;
  rhs: string;
}

export interface SensitivityEvent {
  type: 'posedge' | 'negedge' | 'any' | 'star';
  signal: string;
}

export interface AlwaysBlockNode extends ASTNode {
  type: 'AlwaysBlock';
  blockType: 'always' | 'always_ff' | 'always_comb' | 'always_latch';
  sensitivity: SensitivityEvent[];
  body: string;
}

export interface InstanceDeclarationNode extends ASTNode {
  type: 'InstanceDeclaration';
  moduleType: string;
  instanceName: string;
  connections: Array<{ port: string; signal: string; loc: SourceLocation }>;
}

export interface FunctionNode extends ASTNode {
  type: 'Function';
  name: string;
  returnType: string;
}

export interface TaskNode extends ASTNode {
  type: 'Task';
  name: string;
}

export interface GenerateBlockNode extends ASTNode {
  type: 'GenerateBlock';
  name: string;
}

export interface CaseStatementNode extends ASTNode {
  type: 'CaseStatement';
  expr: string;
}

// ── 1. TOKENIZER (LEXER) ──────────────────────────────────────────────────────

export class Lexer {
  private input: string;
  private file: string;
  private offset: number = 0;
  private line: number = 1;
  private column: number = 1;

  constructor(input: string, file: string) {
    this.input = input;
    this.file = file;
  }

  private getLoc(): SourceLocation {
    return {
      line: this.line,
      column: this.column,
      offset: this.offset,
      file: this.file
    };
  }

  public tokenize(): Token[] {
    const tokens: Token[] = [];
    while (this.offset < this.input.length) {
      const char = this.input[this.offset];

      // Whitespace & Newlines
      if (char === '\n') {
        this.offset++;
        this.line++;
        this.column = 1;
        continue;
      }
      if (/\s/.test(char)) {
        this.offset++;
        this.column++;
        continue;
      }

      // Comments
      if (char === '/' && this.input[this.offset + 1] === '/') {
        const startLoc = this.getLoc();
        let val = '';
        while (this.offset < this.input.length && this.input[this.offset] !== '\n') {
          val += this.input[this.offset];
          this.offset++;
          this.column++;
        }
        tokens.push({ type: 'Comment', value: val, loc: startLoc });
        continue;
      }
      if (char === '/' && this.input[this.offset + 1] === '*') {
        const startLoc = this.getLoc();
        let val = '/*';
        this.offset += 2;
        this.column += 2;
        while (this.offset < this.input.length) {
          if (this.input[this.offset] === '*' && this.input[this.offset + 1] === '/') {
            val += '*/';
            this.offset += 2;
            this.column += 2;
            break;
          }
          const c = this.input[this.offset];
          val += c;
          this.offset++;
          if (c === '\n') {
            this.line++;
            this.column = 1;
          } else {
            this.column++;
          }
        }
        tokens.push({ type: 'Comment', value: val, loc: startLoc });
        continue;
      }

      // Directives
      if (char === '`') {
        const startLoc = this.getLoc();
        let val = '`';
        this.offset++;
        this.column++;
        while (this.offset < this.input.length && /[a-zA-Z0-9_]/.test(this.input[this.offset])) {
          val += this.input[this.offset];
          this.offset++;
          this.column++;
        }
        tokens.push({ type: 'Directive', value: val, loc: startLoc });
        continue;
      }

      // Escaped Identifiers
      if (char === '\\') {
        const startLoc = this.getLoc();
        let val = '\\';
        this.offset++;
        this.column++;
        while (this.offset < this.input.length && !/\s/.test(this.input[this.offset])) {
          val += this.input[this.offset];
          this.offset++;
          this.column++;
        }
        tokens.push({ type: 'Identifier', value: val, loc: startLoc });
        continue;
      }

      // Strings
      if (char === '"') {
        const startLoc = this.getLoc();
        let val = '"';
        this.offset++;
        this.column++;
        while (this.offset < this.input.length && this.input[this.offset] !== '"') {
          val += this.input[this.offset];
          this.offset++;
          this.column++;
        }
        if (this.offset < this.input.length && this.input[this.offset] === '"') {
          val += '"';
          this.offset++;
          this.column++;
        }
        tokens.push({ type: 'String', value: val, loc: startLoc });
        continue;
      }

      // Numbers with Base & Underscores
      const slice = this.input.slice(this.offset);
      const numMatch = slice.match(/^(\d+)?'\s*([bBoOdDhH])\s*([0-9a-fA-F_xXzZ?]+)|^(\d+\.\d+)|^\d+/);
      if (numMatch) {
        const matchedStr = numMatch[0];
        const startLoc = this.getLoc();
        tokens.push({ type: 'Number', value: matchedStr, loc: startLoc });
        this.offset += matchedStr.length;
        this.column += matchedStr.length;
        continue;
      }

      // Operators
      const operators = [
        '===', '!==', '==', '!=', '<=', '>=', '&&', '||', '<<', '>>', '<<<', '>>>', '~^', '^~', '~&', '~|',
        '=', '+', '-', '*', '/', '%', '<', '>', '&', '|', '^', '~', '!', '?', ':'
      ];
      let opMatched = false;
      for (const op of operators) {
        if (this.input.startsWith(op, this.offset)) {
          const startLoc = this.getLoc();
          tokens.push({ type: 'Operator', value: op, loc: startLoc });
          this.offset += op.length;
          this.column += op.length;
          opMatched = true;
          break;
        }
      }
      if (opMatched) continue;

      // Punctuation
      const punctuations = ['(', ')', '[', ']', '{', '}', ',', ';', '.', '@', '#'];
      if (punctuations.includes(char)) {
        const startLoc = this.getLoc();
        tokens.push({ type: 'Punctuation', value: char, loc: startLoc });
        this.offset++;
        this.column++;
        continue;
      }

      // Identifiers & Keywords
      if (/[a-zA-Z_]/.test(char)) {
        const startLoc = this.getLoc();
        let val = '';
        while (this.offset < this.input.length && /[a-zA-Z0-9_]/.test(this.input[this.offset])) {
          val += this.input[this.offset];
          this.offset++;
          this.column++;
        }
        const isKeyword = VERILOG_KEYWORDS.has(val);
        tokens.push({
          type: isKeyword ? 'Keyword' : 'Identifier',
          value: val,
          loc: startLoc
        });
        continue;
      }

      // Unrecognized fallback
      const unknownLoc = this.getLoc();
      tokens.push({ type: 'Punctuation', value: char, loc: unknownLoc });
      this.offset++;
      this.column++;
    }
    return tokens;
  }
}

// ── 2. AST PARSER ─────────────────────────────────────────────────────────────

export class Parser {
  private tokens: Token[];
  private idx: number = 0;
  private diagnostics: HDLDiagnostic[] = [];

  constructor(tokens: Token[]) {
    this.tokens = tokens.filter(t => t.type !== 'Comment');
  }

  private peek(): Token | null {
    return this.idx < this.tokens.length ? this.tokens[this.idx] : null;
  }

  private next(): Token | null {
    return this.idx < this.tokens.length ? this.tokens[this.idx++] : null;
  }

  private consume(val: string): boolean {
    const t = this.peek();
    if (t && t.value === val) {
      this.idx++;
      return true;
    }
    return false;
  }

  public parseProgram(): ProgramNode {
    const modules: ModuleDeclarationNode[] = [];
    const startLoc = this.peek()?.loc || { line: 1, column: 1, offset: 0, file: '' };

    while (this.idx < this.tokens.length) {
      const t = this.peek();
      if (t && t.type === 'Keyword' && t.value === 'module') {
        const mod = this.parseModule();
        if (mod) modules.push(mod);
      } else {
        this.idx++;
      }
    }

    return {
      type: 'Program',
      modules,
      loc: startLoc
    };
  }

  private parseModule(): ModuleDeclarationNode | null {
    const moduleToken = this.next();
    if (!moduleToken) return null;

    const nameToken = this.next();
    if (!nameToken || nameToken.type !== 'Identifier') {
      this.diagnostics.push({
        line: moduleToken.loc.line,
        column: moduleToken.loc.column,
        endLine: moduleToken.loc.line,
        endColumn: moduleToken.loc.column + 6,
        severity: 'error',
        message: 'Expected module name identifier',
        code: 'HDL_ERR_003',
        file: moduleToken.loc.file
      });
      return null;
    }

    const modName = nameToken.value;
    const ports: PortNode[] = [];
    const parameters: ParameterNode[] = [];
    const declarations: DeclarationNode[] = [];
    const assigns: ContinuousAssignNode[] = [];
    const alwaysBlocks: AlwaysBlockNode[] = [];
    const instances: InstanceDeclarationNode[] = [];
    const functions: FunctionNode[] = [];
    const tasks: TaskNode[] = [];
    const generateBlocks: GenerateBlockNode[] = [];
    const caseStatements: CaseStatementNode[] = [];

    // Parameter block: #( ... )
    if (this.consume('#')) {
      if (this.consume('(')) {
        while (this.idx < this.tokens.length && !this.consume(')')) {
          const t = this.peek();
          if (t && (t.value === 'parameter' || t.value === 'localparam')) {
            this.next();
            const pName = this.next();
            if (pName && pName.type === 'Identifier') {
              if (this.consume('=')) {
                let pVal = '';
                while (this.idx < this.tokens.length) {
                  const valTok = this.peek();
                  if (valTok && (valTok.value === ',' || valTok.value === ')')) break;
                  pVal += (this.next()?.value || '') + ' ';
                }
                parameters.push({
                  type: 'Parameter',
                  name: pName.value,
                  value: pVal.trim(),
                  loc: pName.loc
                });
              }
            }
          } else {
            this.idx++;
          }
          this.consume(',');
        }
      }
    }

    // Ports list: ( ... )
    if (this.consume('(')) {
      while (this.idx < this.tokens.length && !this.consume(')')) {
        const dirToken = this.peek();
        if (dirToken && (dirToken.value === 'input' || dirToken.value === 'output' || dirToken.value === 'inout')) {
          this.next();
          const dir = dirToken.value as 'input' | 'output' | 'inout';

          let dataType: 'wire' | 'reg' | 'logic' | '' = '';
          const dtTok = this.peek();
          if (dtTok && ['wire', 'reg', 'logic'].includes(dtTok.value)) {
            dataType = this.next()!.value as any;
          }

          let msb = 0;
          let lsb = 0;
          let width = 1;
          if (this.consume('[')) {
            const msbTok = this.next();
            this.consume(':');
            const lsbTok = this.next();
            this.consume(']');

            if (msbTok && lsbTok) {
              msb = parseInt(msbTok.value, 10) || 0;
              lsb = parseInt(lsbTok.value, 10) || 0;
              width = Math.abs(msb - lsb) + 1;
            }
          }

          const portNameTok = this.next();
          if (portNameTok && portNameTok.type === 'Identifier') {
            ports.push({
              type: 'Port',
              name: portNameTok.value,
              direction: dir,
              dataType,
              width,
              msb,
              lsb,
              loc: portNameTok.loc
            });
          }
        } else {
          const idTok = this.peek();
          if (idTok && idTok.type === 'Identifier') {
            this.next();
            ports.push({
              type: 'Port',
              name: idTok.value,
              direction: 'input',
              dataType: '',
              width: 1,
              msb: 0,
              lsb: 0,
              loc: idTok.loc
            });
          } else {
            this.idx++;
          }
        }
        this.consume(',');
      }
    }

    this.consume(';');

    // Module Body
    while (this.idx < this.tokens.length) {
      const t = this.peek();
      if (!t) break;

      if (t.type === 'Keyword' && t.value === 'endmodule') {
        this.next();
        break;
      }

      if (t.type === 'Keyword' && (t.value === 'parameter' || t.value === 'localparam')) {
        this.next();
        const pName = this.next();
        if (pName && pName.type === 'Identifier') {
          if (this.consume('=')) {
            let pVal = '';
            while (this.idx < this.tokens.length) {
              const valTok = this.peek();
              if (valTok && valTok.value === ';') break;
              pVal += (this.next()?.value || '') + ' ';
            }
            this.consume(';');
            parameters.push({
              type: 'Parameter',
              name: pName.value,
              value: pVal.trim(),
              loc: pName.loc
            });
          }
        }
      } else if (t.type === 'Keyword' && ['wire', 'reg', 'logic'].includes(t.value)) {
        const declType = this.next()!.value as 'wire' | 'reg' | 'logic';
        
        let msb = 0;
        let lsb = 0;
        let width = 1;
        if (this.consume('[')) {
          const msbTok = this.next();
          this.consume(':');
          const lsbTok = this.next();
          this.consume(']');
          if (msbTok && lsbTok) {
            msb = parseInt(msbTok.value, 10) || 0;
            lsb = parseInt(lsbTok.value, 10) || 0;
            width = Math.abs(msb - lsb) + 1;
          }
        }

        while (this.idx < this.tokens.length) {
          const nameTok = this.next();
          if (nameTok && nameTok.type === 'Identifier') {
            declarations.push({
              type: 'Declaration',
              declType,
              name: nameTok.value,
              width,
              msb,
              lsb,
              loc: nameTok.loc
            });
          }
          if (!this.consume(',')) break;
        }
        this.consume(';');
      } else if (t.type === 'Keyword' && ['input', 'output', 'inout'].includes(t.value)) {
        const dir = this.next()!.value as 'input' | 'output' | 'inout';
        let dataType: 'wire' | 'reg' | 'logic' | '' = '';
        const dt = this.peek();
        if (dt && ['wire', 'reg', 'logic'].includes(dt.value)) {
          dataType = this.next()!.value as any;
        }

        let msb = 0;
        let lsb = 0;
        let width = 1;
        if (this.consume('[')) {
          const msbTok = this.next();
          this.consume(':');
          const lsbTok = this.next();
          this.consume(']');
          if (msbTok && lsbTok) {
            msb = parseInt(msbTok.value, 10) || 0;
            lsb = parseInt(lsbTok.value, 10) || 0;
            width = Math.abs(msb - lsb) + 1;
          }
        }

        while (this.idx < this.tokens.length) {
          const nameTok = this.next();
          if (nameTok && nameTok.type === 'Identifier') {
            const existing = ports.find(p => p.name === nameTok.value);
            if (existing) {
              existing.direction = dir;
              existing.dataType = dataType;
              existing.width = width;
              existing.msb = msb;
              existing.lsb = lsb;
            } else {
              ports.push({
                type: 'Port',
                name: nameTok.value,
                direction: dir,
                dataType,
                width,
                msb,
                lsb,
                loc: nameTok.loc
              });
            }
          }
          if (!this.consume(',')) break;
        }
        this.consume(';');
      } else if (t.type === 'Keyword' && t.value === 'assign') {
        this.next(); // 'assign'
        let lhs = '';
        while (this.idx < this.tokens.length) {
          const nextTok = this.peek();
          if (nextTok && nextTok.value === '=') break;
          lhs += (this.next()?.value || '') + ' ';
        }
        this.consume('=');

        let rhs = '';
        while (this.idx < this.tokens.length) {
          const nextTok = this.peek();
          if (nextTok && nextTok.value === ';') break;
          rhs += (this.next()?.value || '') + ' ';
        }
        this.consume(';');

        assigns.push({
          type: 'ContinuousAssign',
          lhs: lhs.trim(),
          rhs: rhs.trim(),
          loc: t.loc
        });
      } else if (t.type === 'Keyword' && ['always', 'always_ff', 'always_comb', 'always_latch'].includes(t.value)) {
        const alwaysType = this.next()!.value as any;
        const sensitivity: SensitivityEvent[] = [];

        if (this.consume('@')) {
          if (this.consume('(')) {
            if (this.consume('*')) {
              sensitivity.push({ type: 'star', signal: '*' });
            } else {
              while (this.idx < this.tokens.length && !this.consume(')')) {
                const eventTok = this.peek();
                if (eventTok && (eventTok.value === 'posedge' || eventTok.value === 'negedge')) {
                  this.next();
                  const sigTok = this.next();
                  if (sigTok && sigTok.type === 'Identifier') {
                    sensitivity.push({
                      type: eventTok.value as any,
                      signal: sigTok.value
                    });
                  }
                } else {
                  const sigTok = this.next();
                  if (sigTok && sigTok.type === 'Identifier') {
                    sensitivity.push({
                      type: 'any',
                      signal: sigTok.value
                    });
                  }
                }
                this.consume('or');
                this.consume(',');
              }
            }
          }
        }

        let bodyText = '';
        let braceDepth = 0;
        let beginDepth = 0;
        let caseDepth = 0;

        while (this.idx < this.tokens.length) {
          const tok = this.next();
          if (!tok) break;

          bodyText += tok.value + ' ';

          if (tok.value === 'begin') {
            beginDepth++;
          } else if (tok.value === 'end') {
            beginDepth--;
            if (beginDepth === 0 && caseDepth === 0 && braceDepth === 0) break;
          } else if (tok.value === 'case') {
            caseDepth++;
            caseStatements.push({
              type: 'CaseStatement',
              expr: 'case',
              loc: tok.loc
            });
          } else if (tok.value === 'endcase') {
            caseDepth--;
            if (beginDepth === 0 && caseDepth === 0 && braceDepth === 0) break;
          } else if (tok.value === '{') {
            braceDepth++;
          } else if (tok.value === '}') {
            braceDepth--;
            if (beginDepth === 0 && caseDepth === 0 && braceDepth === 0) break;
          } else if (tok.value === ';') {
            if (beginDepth === 0 && caseDepth === 0 && braceDepth === 0) break;
          }
        }

        alwaysBlocks.push({
          type: 'AlwaysBlock',
          blockType: alwaysType,
          sensitivity,
          body: bodyText.trim(),
          loc: t.loc
        });
      } else if (t.type === 'Identifier') {
        const mType = this.next()!.value;
        const instNameTok = this.next();
        if (instNameTok && instNameTok.type === 'Identifier') {
          const instName = instNameTok.value;
          const connections: InstanceDeclarationNode['connections'] = [];

          if (this.consume('(')) {
            while (this.idx < this.tokens.length && !this.consume(')')) {
              if (this.consume('.')) {
                const portTok = this.next();
                if (portTok && portTok.type === 'Identifier') {
                  if (this.consume('(')) {
                    let signal = '';
                    let parenDepth = 1;
                    while (this.idx < this.tokens.length) {
                      const sTok = this.next();
                      if (!sTok) break;
                      if (sTok.value === '(') parenDepth++;
                      else if (sTok.value === ')') {
                        parenDepth--;
                        if (parenDepth === 0) break;
                      }
                      signal += sTok.value + ' ';
                    }
                    connections.push({
                      port: portTok.value,
                      signal: signal.trim(),
                      loc: portTok.loc
                    });
                  }
                }
              } else {
                this.idx++;
              }
              this.consume(',');
            }
            this.consume(';');
          }

          instances.push({
            type: 'InstanceDeclaration',
            moduleType: mType,
            instanceName: instName,
            connections,
            loc: instNameTok.loc
          });
        } else {
          this.idx++;
        }
      } else if (t.type === 'Keyword' && t.value === 'function') {
        this.next(); // 'function'
        let retType = 'void';
        let fnNameTok = this.peek();
        if (fnNameTok && fnNameTok.value === 'automatic') {
          this.next();
          fnNameTok = this.peek();
        }
        while (fnNameTok && fnNameTok.type !== 'Identifier' && fnNameTok.value !== ';') {
          retType = fnNameTok.value;
          this.next();
          fnNameTok = this.peek();
        }
        if (fnNameTok && fnNameTok.type === 'Identifier') {
          const fnName = fnNameTok.value;
          this.next();
          functions.push({
            type: 'Function',
            name: fnName,
            returnType: retType,
            loc: fnNameTok.loc
          });
          while (this.idx < this.tokens.length) {
            const nextTok = this.next();
            if (nextTok && nextTok.value === 'endfunction') break;
          }
        }
      } else if (t.type === 'Keyword' && t.value === 'task') {
        this.next(); // 'task'
        const taskNameTok = this.next();
        if (taskNameTok && taskNameTok.type === 'Identifier') {
          tasks.push({
            type: 'Task',
            name: taskNameTok.value,
            loc: taskNameTok.loc
          });
          while (this.idx < this.tokens.length) {
            const nextTok = this.next();
            if (nextTok && nextTok.value === 'endtask') break;
          }
        }
      } else if (t.type === 'Keyword' && t.value === 'generate') {
        const genTok = this.next(); // 'generate'
        generateBlocks.push({
          type: 'GenerateBlock',
          name: 'generate',
          loc: genTok!.loc
        });
        while (this.idx < this.tokens.length) {
          const nextTok = this.next();
          if (nextTok && nextTok.value === 'endgenerate') break;
        }
      } else if (t.type === 'Keyword' && t.value === 'case') {
        const caseTok = this.next(); // 'case'
        let expr = '';
        if (this.consume('(')) {
          let depth = 1;
          while (this.idx < this.tokens.length) {
            const cTok = this.next();
            if (!cTok) break;
            if (cTok.value === '(') depth++;
            else if (cTok.value === ')') {
              depth--;
              if (depth === 0) break;
            }
            expr += cTok.value + ' ';
          }
        }
        caseStatements.push({
          type: 'CaseStatement',
          expr: expr.trim(),
          loc: caseTok!.loc
        });
      } else {
        this.idx++;
      }
    }

    return {
      type: 'ModuleDeclaration',
      name: modName,
      ports,
      parameters,
      declarations,
      assigns,
      alwaysBlocks,
      instances,
      functions,
      tasks,
      generateBlocks,
      caseStatements,
      loc: moduleToken.loc,
      bodyTokens: []
    };
  }

  public getDiagnostics(): HDLDiagnostic[] {
    return this.diagnostics;
  }
}

// ── 3. SEMANTIC ANALYZER ──────────────────────────────────────────────────────

export class SemanticAnalyzer {
  private program: ProgramNode;
  private diagnostics: HDLDiagnostic[] = [];
  private definedModules: Map<string, ModuleDeclarationNode> = new Map();

  constructor(program: ProgramNode) {
    this.program = program;
    for (const mod of program.modules) {
      if (this.definedModules.has(mod.name)) {
        this.diagnostics.push({
          line: mod.loc.line,
          column: mod.loc.column,
          endLine: mod.loc.line,
          endColumn: mod.loc.column + mod.name.length,
          severity: 'error',
          message: `Duplicate declaration of module '${mod.name}'`,
          code: 'HDL_ERR_005',
          file: mod.loc.file,
          module: mod.name
        });
      } else {
        this.definedModules.set(mod.name, mod);
      }
    }
  }

  public analyze(): HDLDiagnostic[] {
    for (const mod of this.program.modules) {
      this.analyzeModule(mod);
    }
    this.checkRecursion();
    return this.diagnostics;
  }

  private checkRecursion() {
    // DFS cycle detection for recursive module instantiations
    const visited = new Set<string>();
    const recStack = new Set<string>();

    const dfs = (modName: string, path: string[], loc: any): boolean => {
      if (recStack.has(modName)) {
        this.diagnostics.push({
          line: loc.line,
          column: loc.column,
          endLine: loc.line,
          endColumn: loc.column + modName.length,
          severity: 'error',
          message: `Recursive module instantiation cycle detected: ${path.join(' -> ')} -> ${modName}`,
          code: 'HDL_ERR_RECURSIVE_MODULE',
          file: loc.file,
          module: modName
        });
        return true;
      }
      if (visited.has(modName)) return false;

      visited.add(modName);
      recStack.add(modName);

      const modNode = this.definedModules.get(modName);
      if (modNode) {
        for (const inst of modNode.instances) {
          if (dfs(inst.moduleType, [...path, modName], inst.loc)) {
            recStack.delete(modName);
            return true;
          }
        }
      }

      recStack.delete(modName);
      return false;
    };

    for (const modName of this.definedModules.keys()) {
      dfs(modName, [], this.definedModules.get(modName)!.loc);
    }
  }

  private analyzeModule(mod: ModuleDeclarationNode) {
    const filePath = mod.loc.file || '';
    const isTb = filePath.includes('tb_') || filePath.includes('_tb') || filePath.includes('testbench') || mod.name.toLowerCase().includes('tb') || mod.name.toLowerCase().includes('testbench');
    if (isTb) return;

    const symbols = new Map<string, { type: string; loc: SourceLocation; width: number; isPort: boolean }>();
    const drivers = new Map<string, Array<{ type: string; loc: SourceLocation }>>();
    const receivers = new Map<string, Array<{ type: string; loc: SourceLocation }>>();

    // Register Ports
    for (const port of mod.ports) {
      if (symbols.has(port.name)) {
        this.diagnostics.push({
          line: port.loc.line,
          column: port.loc.column,
          endLine: port.loc.line,
          endColumn: port.loc.column + port.name.length,
          severity: 'error',
          message: `Duplicate port declaration of '${port.name}'`,
          code: 'HDL_ERR_006',
          file: port.loc.file,
          module: mod.name
        });
      } else {
        symbols.set(port.name, { type: port.direction, loc: port.loc, width: port.width, isPort: true });
        if (port.direction === 'input') {
          drivers.set(port.name, [{ type: 'input_port', loc: port.loc }]);
        } else if (port.direction === 'output') {
          receivers.set(port.name, [{ type: 'output_port', loc: port.loc }]);
        }
      }
    }

    // Register Parameters
    for (const param of mod.parameters) {
      if (symbols.has(param.name)) {
        this.diagnostics.push({
          line: param.loc.line,
          column: param.loc.column,
          endLine: param.loc.line,
          endColumn: param.loc.column + param.name.length,
          severity: 'error',
          message: `Duplicate declaration of parameter '${param.name}'`,
          code: 'HDL_ERR_007',
          file: param.loc.file,
          module: mod.name
        });
      } else {
        symbols.set(param.name, { type: 'parameter', loc: param.loc, width: 32, isPort: false });
      }
    }

    // Register Declarations
    for (const decl of mod.declarations) {
      if (symbols.has(decl.name)) {
        const existing = symbols.get(decl.name)!;
        if (existing.isPort) {
          const newType = existing.type === 'output' 
            ? (decl.declType === 'reg' ? 'output_reg' : decl.declType === 'logic' ? 'output_logic' : 'output_wire')
            : (decl.declType === 'reg' ? 'input_reg' : decl.declType === 'logic' ? 'input_logic' : 'input_wire');
          symbols.set(decl.name, { type: newType, loc: decl.loc, width: decl.width, isPort: true });
        } else {
          this.diagnostics.push({
            line: decl.loc.line,
            column: decl.loc.column,
            endLine: decl.loc.line,
            endColumn: decl.loc.column + decl.name.length,
            severity: 'error',
            message: `Duplicate declaration of signal '${decl.name}'`,
            code: 'HDL_ERR_008',
            file: decl.loc.file,
            module: mod.name
          });
        }
      } else {
        symbols.set(decl.name, { type: decl.declType, loc: decl.loc, width: decl.width, isPort: false });
      }
    }

    const extractReferencedIdentifiers = (expr: string): string[] => {
      const ids: string[] = [];
      const regex = /\b([a-zA-Z_][a-zA-Z0-9_]*)\b/g;
      let m;
      while ((m = regex.exec(expr)) !== null) {
        const name = m[1];
        if (!['begin', 'end', 'if', 'else', 'case', 'endcase', 'default', 'assign', 'always', 'always_ff', 'always_comb', 'posedge', 'negedge', 'or'].includes(name)) {
          const precedingChar = expr[m.index - 1];
          if (precedingChar === "'") continue;
          if (/^\d/.test(name)) continue;
          ids.push(name);
        }
      }
      return ids;
    };

    // Analyze Assigns
    for (const assign of mod.assigns) {
      const lhsClean = assign.lhs.split('[')[0].trim();
      if (!symbols.has(lhsClean)) {
        this.diagnostics.push({
          line: assign.loc.line,
          column: assign.loc.column,
          endLine: assign.loc.line,
          endColumn: assign.loc.column + 6,
          severity: 'error',
          message: `Undefined symbol '${lhsClean}' assigned in continuous assignment`,
          code: 'HDL_ERR_009',
          file: assign.loc.file,
          module: mod.name,
          symbol: lhsClean
        });
      } else {
        if (!drivers.has(lhsClean)) drivers.set(lhsClean, []);
        const hasSlice = assign.lhs.includes('[');
        drivers.get(lhsClean)!.push({ type: hasSlice ? 'assign_sliced' : 'assign', loc: assign.loc });
      }

      const rhsSignals = extractReferencedIdentifiers(assign.rhs);
      for (const sig of rhsSignals) {
        if (!symbols.has(sig)) {
          if (!/^[0-9_]/.test(sig)) {
            this.diagnostics.push({
              line: assign.loc.line,
              column: assign.loc.column,
              endLine: assign.loc.line,
              endColumn: assign.loc.column + assign.rhs.length,
              severity: 'warning',
              message: `Reference to undefined symbol '${sig}' in assignment`,
              code: 'HDL_WRN_002',
              file: assign.loc.file,
              module: mod.name,
              symbol: sig
            });
          }
        } else {
          if (!receivers.has(sig)) receivers.set(sig, []);
          receivers.get(sig)!.push({ type: 'assign_rhs', loc: assign.loc });
        }
      }

      // Check width mismatch in assignment
      if (symbols.has(lhsClean)) {
        let lhsWidth = symbols.get(lhsClean)!.width;
        const lhsSliceMatch = assign.lhs.match(/\[(\d+)(?::(\d+))?\]/);
        if (lhsSliceMatch) {
          if (lhsSliceMatch[2] !== undefined) {
            lhsWidth = Math.abs(parseInt(lhsSliceMatch[1], 10) - parseInt(lhsSliceMatch[2], 10)) + 1;
          } else {
            lhsWidth = 1;
          }
        }

        const rhsClean = assign.rhs.trim();
        const rhsSignalOnlyMatch = rhsClean.match(/^([a-zA-Z_][a-zA-Z0-9_]*)(?:\s*\[\s*(\d+)\s*(?::\s*(\d+)\s*)?\])?$/);
        if (rhsSignalOnlyMatch) {
          const rhsSigName = rhsSignalOnlyMatch[1];
          if (symbols.has(rhsSigName)) {
            let rhsWidth = symbols.get(rhsSigName)!.width;
            if (rhsSignalOnlyMatch[2] !== undefined) {
              if (rhsSignalOnlyMatch[3] !== undefined) {
                rhsWidth = Math.abs(parseInt(rhsSignalOnlyMatch[2], 10) - parseInt(rhsSignalOnlyMatch[3], 10)) + 1;
              } else {
                rhsWidth = 1;
              }
            }

            if (lhsWidth !== rhsWidth) {
              this.diagnostics.push({
                line: assign.loc.line,
                column: assign.loc.column,
                endLine: assign.loc.line,
                endColumn: assign.loc.column + assign.lhs.length + assign.rhs.length + 3,
                severity: 'warning',
                message: `Width mismatch in continuous assignment: Left-hand side '${assign.lhs}' has width ${lhsWidth}, but right-hand side '${assign.rhs}' has width ${rhsWidth}`,
                code: 'HDL_ERR_016',
                file: assign.loc.file,
                module: mod.name,
                symbol: lhsClean
              });
            }
          }
        }
      }
    }

    // Analyze Always Blocks
    for (const block of mod.alwaysBlocks) {
      const lines = block.body.split(';');
      for (const line of lines) {
        const assignMatch = line.match(/\b([a-zA-Z_][a-zA-Z0-9_]*)(?:\s*\[\s*[^\]]+\s*\])?\s*(<=|=)\s*([\s\S]*)/);
        if (assignMatch) {
          const lhs = assignMatch[1].trim();
          const rhs = assignMatch[3].trim();
          
          if (!symbols.has(lhs)) {
            this.diagnostics.push({
              line: block.loc.line,
              column: block.loc.column,
              endLine: block.loc.line,
              endColumn: block.loc.column + 6,
              severity: 'error',
              message: `Undefined symbol '${lhs}' assigned in procedural block`,
              code: 'HDL_ERR_010',
              file: block.loc.file,
              module: mod.name,
              symbol: lhs
            });
          } else {
            if (!drivers.has(lhs)) drivers.set(lhs, []);
            drivers.get(lhs)!.push({ type: 'always_block', loc: block.loc });
          }

          const rhsSignals = extractReferencedIdentifiers(rhs);
          for (const sig of rhsSignals) {
            if (symbols.has(sig)) {
              if (!receivers.has(sig)) receivers.set(sig, []);
              receivers.get(sig)!.push({ type: 'always_rhs', loc: block.loc });
            }
          }
        }

        const condMatch = line.match(/(?:if|case)\s*\(([^)]+)\)/);
        if (condMatch) {
          const condSignals = extractReferencedIdentifiers(condMatch[1]);
          for (const sig of condSignals) {
            if (symbols.has(sig)) {
              if (!receivers.has(sig)) receivers.set(sig, []);
              receivers.get(sig)!.push({ type: 'always_cond', loc: block.loc });
            }
          }
        }
      }
    }

    // Analyze Instances
    for (const inst of mod.instances) {
      const targetMod = this.definedModules.get(inst.moduleType);
      if (!targetMod) {
        this.diagnostics.push({
          line: inst.loc.line,
          column: inst.loc.column,
          endLine: inst.loc.line,
          endColumn: inst.loc.column + inst.moduleType.length,
          severity: 'error',
          message: `Instantiation of undefined module '${inst.moduleType}'`,
          code: 'HDL_ERR_011',
          file: inst.loc.file,
          module: mod.name
        });
        continue;
      }

      for (const conn of inst.connections) {
        const targetPort = targetMod.ports.find(p => p.name === conn.port);
        if (!targetPort) {
          this.diagnostics.push({
            line: conn.loc.line,
            column: conn.loc.column,
            endLine: conn.loc.line,
            endColumn: conn.loc.column + conn.port.length,
            severity: 'warning',
            message: `Port '${conn.port}' does not exist in module '${inst.moduleType}'`,
            code: 'HDL_WRN_003',
            file: conn.loc.file,
            module: mod.name
          });
        }

        const connectedSigClean = conn.signal.split('[')[0].trim();
        if (connectedSigClean && !symbols.has(connectedSigClean)) {
          if (!/^[0-9'dDhHbBoO_]/.test(connectedSigClean)) {
            this.diagnostics.push({
              line: conn.loc.line,
              column: conn.loc.column,
              endLine: conn.loc.line,
              endColumn: conn.loc.column + conn.signal.length,
              severity: 'error',
              message: `Undefined connected signal '${connectedSigClean}'`,
              code: 'HDL_ERR_012',
              file: conn.loc.file,
              module: mod.name,
              symbol: connectedSigClean
            });
          }
        } else if (connectedSigClean) {
          if (targetPort) {
            if (targetPort.direction === 'output') {
              if (!drivers.has(connectedSigClean)) drivers.set(connectedSigClean, []);
              drivers.get(connectedSigClean)!.push({ type: 'instance_output', loc: conn.loc });
            } else {
              if (!receivers.has(connectedSigClean)) receivers.set(connectedSigClean, []);
              receivers.get(connectedSigClean)!.push({ type: 'instance_input', loc: conn.loc });
            }

            // Check width mismatch
            let sigWidth = symbols.get(connectedSigClean)!.width;
            const sliceMatch = conn.signal.match(/\[(\d+)(?::(\d+))?\]/);
            if (sliceMatch) {
              if (sliceMatch[2] !== undefined) {
                const msb = parseInt(sliceMatch[1], 10);
                const lsb = parseInt(sliceMatch[2], 10);
                sigWidth = Math.abs(msb - lsb) + 1;
              } else {
                sigWidth = 1;
              }
            }

            if (sigWidth !== targetPort.width) {
              this.diagnostics.push({
                line: conn.loc.line,
                column: conn.loc.column,
                endLine: conn.loc.line,
                endColumn: conn.loc.column + conn.signal.length,
                severity: 'warning',
                message: `Width mismatch: port '${conn.port}' of module '${inst.moduleType}' has width ${targetPort.width}, but connected signal '${conn.signal}' has width ${sigWidth}`,
                code: 'HDL_ERR_015',
                file: conn.loc.file,
                module: mod.name,
                symbol: conn.signal
              });
            }
          }
        }
      }
    }

    // Multiple Drivers Check
    drivers.forEach((drList, name) => {
      const assignDrivers = drList.filter(d => d.type === 'assign' || d.type === 'instance_output');
      const slicedAssignDrivers = drList.filter(d => d.type === 'assign_sliced');
      const alwaysDrivers = drList.filter(d => d.type === 'always_block');
      
      let hasConflict = false;
      if (assignDrivers.length > 1) hasConflict = true;
      if (assignDrivers.length > 0 && slicedAssignDrivers.length > 0) hasConflict = true;
      if ((assignDrivers.length > 0 || slicedAssignDrivers.length > 0) && alwaysDrivers.length > 0) hasConflict = true;

      if (hasConflict) {
        const firstDriver = drList[0];
        this.diagnostics.push({
          line: firstDriver.loc.line,
          column: firstDriver.loc.column,
          endLine: firstDriver.loc.line,
          endColumn: firstDriver.loc.column + name.length,
          severity: 'error',
          message: `Multi-driven net conflict: Net '${name}' is driven by multiple drivers`,
          code: 'HDL_ERR_013',
          file: firstDriver.loc.file,
          module: mod.name,
          symbol: name
        });
      }
    });

    // Unused / Floating Nets Checks (Warnings)
    symbols.forEach((sym, name) => {
      if (sym.type === 'parameter' || name === 'clk' || name === 'rst') return;
      const hasDriver = drivers.has(name) && drivers.get(name)!.length > 0;
      const hasReceiver = receivers.has(name) && receivers.get(name)!.length > 0;

      const isInputPort = mod.ports.some(p => p.name === name && p.direction === 'input');
      const isOutputPort = mod.ports.some(p => p.name === name && p.direction === 'output');

      if (!hasDriver && !sym.isPort && !isInputPort) {
        this.diagnostics.push({
          line: sym.loc.line,
          column: sym.loc.column,
          endLine: sym.loc.line,
          endColumn: sym.loc.column + name.length,
          severity: 'warning',
          message: `Floating net warning: Net '${name}' has no driver/source`,
          code: 'HDL_WRN_004',
          file: sym.loc.file,
          module: mod.name,
          symbol: name
        });
      } else if (!hasReceiver && !sym.isPort && !isOutputPort) {
        this.diagnostics.push({
          line: sym.loc.line,
          column: sym.loc.column,
          endLine: sym.loc.line,
          endColumn: sym.loc.column + name.length,
          severity: 'warning',
          message: `Unused net warning: Net '${name}' is declared but never read/received`,
          code: 'HDL_WRN_005',
          file: sym.loc.file,
          module: mod.name,
          symbol: name
        });
      }
    });
  }
}

// ── 4. ENGINEERING DATABASE ──────────────────────────────────────────────────

export interface RTLPort {
  name: string;
  direction: 'input' | 'output' | 'inout';
  size: number;
}

export interface RTLInstance {
  name: string;
  moduleType: string;
  connections: Record<string, string>;
}

export interface RTLGate {
  id: string;
  type: 'AND' | 'OR' | 'XOR' | 'NOT' | 'BUF' | 'MUX';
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

export class RuntimeSession {
  public id: string;
  public projectId: string;
  public topModule: string;
  public time: number = 0;
  public projectFiles: Record<string, any> = {};
  
  // Single source of truth for current signal values
  private values: Map<string, number> = new Map();
  // Single source of truth for trace history
  private traces: Map<string, Array<{ time: number; val: number }>> = new Map();
  private isSettingSignal = false;

  constructor(id: string, projectId: string, topModule: string) {
    this.id = id;
    this.projectId = projectId;
    this.topModule = topModule;
    if (process.env.NODE_ENV !== 'production') {
      console.log('[LIFECYCLE] Runtime Session Created');
    }
    
    // Initialize signal values from EngineeringDatabase
    this.syncFromDatabase();
  }

  public syncFromDatabase() {
    const db = EngineeringDatabase.getInstance();
    const sigMap = db.signals.get(this.topModule);
    if (sigMap) {
      // Clear values/traces keys that no longer exist in the new module structure
      const activeKeys = new Set(sigMap.keys());
      this.values.forEach((_, key) => {
        if (!activeKeys.has(key)) {
          this.values.delete(key);
          this.traces.delete(key);
        }
      });

      sigMap.forEach((sigRec, name) => {
        if (!this.values.has(name)) {
          this.values.set(name, sigRec.currentValue ?? 0);
        }
        if (!this.traces.has(name)) {
          this.traces.set(name, [{ time: 0, val: sigRec.currentValue ?? 0 }]);
        }
      });
    }
  }

  public clear() {
    this.values.clear();
    this.traces.clear();
    this.time = 0;
    this.syncFromDatabase();
  }

  public reset() {
    this.clear();
  }

  public getSignalValue(name: string): number {
    return this.values.get(name) ?? 0;
  }

  public setSignalValue(name: string, val: number) {
    if (this.isSettingSignal) {
      this.values.set(name, val);
      return;
    }

    this.isSettingSignal = true;
    try {
      const prev = this.values.get(name);
      this.values.set(name, val);
      
      const db = EngineeringDatabase.getInstance();
      const sigMap = db.signals.get(this.topModule);

      if (sigMap) {
        // Update database record
        const sigRec = sigMap.get(name);
        if (sigRec) {
          sigRec.currentValue = val;
          if (prev !== val) {
            sigRec.history.push({ time: this.time, val });
          }
        }

        // 1. Synchronize single bit (e.g. "sw[5]") back to parent vector ("sw")
        const bitMatch = name.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\[\s*(\d+)\s*\]$/);
        if (bitMatch) {
          const baseName = bitMatch[1];
          const bitIdx = parseInt(bitMatch[2], 10);
          const parentRec = sigMap.get(baseName);
          if (parentRec) {
            const currentParentVal = this.values.get(baseName) ?? 0;
            const newParentVal = (currentParentVal & ~(1 << bitIdx)) | ((val & 1) << bitIdx);
            this.values.set(baseName, newParentVal);
            parentRec.currentValue = newParentVal;
          }
        }

        // 2. Synchronize parent vector (e.g. "sw") down to individual bits ("sw[0]", "sw[1]", etc.)
        const selfRec = sigMap.get(name);
        if (selfRec && selfRec.width > 1) {
          for (let i = 0; i < selfRec.width; i++) {
            const bitName = `${name}[${i}]`;
            const bitVal = (val >> i) & 1;
            this.values.set(bitName, bitVal);
            const bitRec = sigMap.get(bitName);
            if (bitRec) {
              bitRec.currentValue = bitVal;
            }
          }
        }
      }

      // Update local trace history
      if (prev !== val) {
        let trace = this.traces.get(name);
        if (!trace) {
          trace = [];
          this.traces.set(name, trace);
        }
        trace.push({ time: this.time, val });
      }
    } finally {
      this.isSettingSignal = false;
    }
  }

  public getInputs(): Record<string, number> {
    const inputs: Record<string, number> = {};
    const db = EngineeringDatabase.getInstance();
    const mod = db.modules.get(this.topModule);
    if (mod) {
      mod.ports.forEach(p => {
        if (p.direction === 'input') {
          if (p.width > 1) {
            for (let i = 0; i < p.width; i++) {
              const bitName = `${p.name}[${i}]`;
              inputs[bitName] = this.getSignalValue(bitName);
            }
          } else {
            inputs[p.name] = this.getSignalValue(p.name);
          }
        }
      });
    }
    // Fallback for special pins like clk or sw if not in ports but exist in values
    this.values.forEach((val, name) => {
      if (name === 'clk' || name.startsWith('sw') || name.startsWith('btn')) {
        inputs[name] = val;
      }
    });
    return inputs;
  }

  public getOutputs(): Record<string, number> {
    const outputs: Record<string, number> = {};
    const db = EngineeringDatabase.getInstance();
    const mod = db.modules.get(this.topModule);
    if (mod) {
      mod.ports.forEach(p => {
        if (p.direction === 'output' || p.direction === 'inout') {
          if (p.width > 1) {
            for (let i = 0; i < p.width; i++) {
              const bitName = `${p.name}[${i}]`;
              outputs[bitName] = this.getSignalValue(bitName);
            }
          } else {
            outputs[p.name] = this.getSignalValue(p.name);
          }
        }
      });
    }
    this.values.forEach((val, name) => {
      if (name.startsWith('led') || name.startsWith('seg') || name.startsWith('an')) {
        outputs[name] = val;
      }
    });
    return outputs;
  }

  public getPorts() {
    const db = EngineeringDatabase.getInstance();
    const mod = db.modules.get(this.topModule);
    return mod ? mod.ports : [];
  }

  public getAllSignals(): Record<string, number> {
    const all: Record<string, number> = {};
    this.values.forEach((val, name) => {
      all[name] = val;
    });
    return all;
  }

  public getTraceHistory(name: string) {
    return this.traces.get(name) || [];
  }

  public incrementTime(step: number) {
    this.time += step;
    if (process.env.NODE_ENV !== 'production') {
      console.log('[LIFECYCLE] Simulation Tick:', this.time);
    }
  }

  public getParsedModules(): RTLModule[] {
    const db = EngineeringDatabase.getInstance();
    const list: RTLModule[] = [];
    let gateCounter = 0;

    db.modules.forEach((mod, name) => {
      const ports: RTLPort[] = mod.ports.map(p => ({
        name: p.name,
        direction: p.direction,
        size: p.width
      }));

      const wiresSet = new Set<string>();
      ports.forEach(p => wiresSet.add(p.name));
      mod.signals.forEach(decl => {
        wiresSet.add(decl.name);
      });

      const instances: RTLInstance[] = mod.instances.map(inst => {
        const connections: Record<string, string> = {};
        inst.connections.forEach(conn => {
          connections[conn.port] = conn.signal;
          wiresSet.add(conn.signal.split('[')[0].trim());
        });
        return {
          name: inst.instanceName,
          moduleType: inst.moduleType,
          connections
        };
      });

      const gates: RTLGate[] = [];
      mod.assigns.forEach(assign => {
        const lhs = assign.lhs.trim();
        const rhs = assign.rhs.trim();

        let gateType: RTLGate['type'] = 'BUF';
        let inputs: string[] = [];

        if (rhs.includes('&')) {
          gateType = 'AND';
          inputs = rhs.split('&').map(s => s.trim());
        } else if (rhs.includes('|')) {
          gateType = 'OR';
          inputs = rhs.split('|').map(s => s.trim());
        } else if (rhs.includes('^')) {
          gateType = 'XOR';
          inputs = rhs.split('^').map(s => s.trim());
        } else if (rhs.startsWith('~')) {
          gateType = 'NOT';
          inputs = [rhs.replace('~', '').trim()];
        } else if (rhs.includes('?')) {
          gateType = 'MUX';
          const condParts = rhs.split('?');
          const muxChoices = condParts[1].split(':');
          inputs = [condParts[0].trim(), muxChoices[0].trim(), muxChoices[1].trim()];
        } else {
          gateType = 'BUF';
          inputs = [rhs];
        }

        const cleanPin = (p: string) => p.split('[')[0].trim().replace(/[()]/g, '');
        const cleanedLhs = cleanPin(lhs);
        const cleanedInputs = inputs.map(cleanPin).filter(Boolean);

        if (cleanedLhs) {
          gates.push({
            id: `gate_${gateCounter++}`,
            type: gateType,
            inputs: cleanedInputs,
            output: cleanedLhs
          });
          wiresSet.add(cleanedLhs);
          cleanedInputs.forEach(ip => wiresSet.add(ip));
        }
      });

      list.push({
        name: mod.name,
        ports,
        instances,
        gates,
        wires: Array.from(wiresSet)
      });
    });

    return list;
  }
}

export interface ModuleRecord {
  name: string;
  ports: PortNode[];
  parameters: ParameterNode[];
  signals: DeclarationNode[];
  instances: InstanceDeclarationNode[];
  clockDomains: string[];
  sourceFile: string;
  dependencies: string[];
  functions: FunctionNode[];
  tasks: TaskNode[];
  generateBlocks: GenerateBlockNode[];
  caseStatements: CaseStatementNode[];
  alwaysBlocks: AlwaysBlockNode[];
  assigns: ContinuousAssignNode[];
}

export interface SignalRecord {
  name: string;
  width: number;
  direction: 'input' | 'output' | 'inout' | 'internal';
  dataType: string;
  driver: string;
  receivers: string[];
  currentValue: number;
  history: Array<{ time: number; val: number }>;
}

export interface SymbolXRef {
  name: string;
  module: string;
  definition: SourceLocation;
  references: SourceLocation[];
  assignments: SourceLocation[];
  hierarchyPath: string;
}

export interface DependencyGraph {
  modules: Array<{ id: string; name: string }>;
  links: Array<{ source: string; target: string; type: 'hierarchy' | 'clock' | 'pin' }>;
}

export class EngineeringDatabase {
  private static instance: EngineeringDatabase;
  
  public modules: Map<string, ModuleRecord> = new Map();
  public signals: Map<string, Map<string, SignalRecord>> = new Map();
  public xrefs: Map<string, SymbolXRef[]> = new Map();
  public dependencyGraph: DependencyGraph = { modules: [], links: [] };
  public fileTokens: Map<string, Token[]> = new Map();
  public filePrograms: Map<string, ProgramNode> = new Map();
  public activeSession: RuntimeSession | null = null;

  public static getInstance(): EngineeringDatabase {
    if (!EngineeringDatabase.instance) {
      EngineeringDatabase.instance = new EngineeringDatabase();
    }
    return EngineeringDatabase.instance;
  }

  public clear() {
    this.modules.clear();
    this.signals.clear();
    this.xrefs.clear();
    this.dependencyGraph = { modules: [], links: [] };
    this.fileTokens.clear();
    this.filePrograms.clear();
  }

  public registerModule(mod: ModuleDeclarationNode, file: string) {
    const clockDomains: string[] = [];
    for (const block of mod.alwaysBlocks) {
      for (const ev of block.sensitivity) {
        if (ev.type === 'posedge' || ev.type === 'negedge') {
          if (!clockDomains.includes(ev.signal)) {
            clockDomains.push(ev.signal);
          }
        }
      }
    }

    const dependencies = mod.instances.map(inst => inst.moduleType);

    this.modules.set(mod.name, {
       name: mod.name,
       ports: mod.ports,
       parameters: mod.parameters,
       signals: mod.declarations,
       instances: mod.instances,
       clockDomains,
       sourceFile: file,
       dependencies,
       functions: mod.functions || [],
       tasks: mod.tasks || [],
       generateBlocks: mod.generateBlocks || [],
       caseStatements: mod.caseStatements || [],
       alwaysBlocks: mod.alwaysBlocks || [],
       assigns: mod.assigns || []
     });
    if (process.env.NODE_ENV !== 'production') {
      console.log('[LIFECYCLE] Modules Registered:', mod.name);
    }

    if (!this.signals.has(mod.name)) {
      this.signals.set(mod.name, new Map());
    }
    const sigMap = this.signals.get(mod.name)!;

    for (const port of mod.ports) {
      sigMap.set(port.name, {
        name: port.name,
        width: port.width,
        direction: port.direction,
        dataType: port.dataType,
        driver: port.direction === 'input' ? 'input' : '',
        receivers: [],
        currentValue: 0,
        history: []
      });
    }
    if (process.env.NODE_ENV !== 'production') {
      console.log('[LIFECYCLE] Signals Registered');
    }

    for (const decl of mod.declarations) {
      sigMap.set(decl.name, {
        name: decl.name,
        width: decl.width,
        direction: 'internal',
        dataType: decl.declType,
        driver: '',
        receivers: [],
        currentValue: 0,
        history: []
      });
    }
    if (process.env.NODE_ENV !== 'production') {
      console.log('[LIFECYCLE] Nets Registered');
    }

    for (const assign of mod.assigns) {
      const lhs = assign.lhs.split('[')[0].trim();
      const rec = sigMap.get(lhs);
      if (rec) {
        rec.driver = 'assign';
      }
    }

    const xrefList: SymbolXRef[] = [];
    
    for (const port of mod.ports) {
      xrefList.push({
        name: port.name,
        module: mod.name,
        definition: port.loc,
        references: [],
        assignments: port.direction === 'output' ? [port.loc] : [],
        hierarchyPath: `${mod.name}.${port.name}`
      });
    }

    for (const decl of mod.declarations) {
      xrefList.push({
        name: decl.name,
        module: mod.name,
        definition: decl.loc,
        references: [],
        assignments: [],
        hierarchyPath: `${mod.name}.${decl.name}`
      });
    }

    this.xrefs.set(mod.name, xrefList);
  }

  public updateDependencyGraph() {
    const modulesList: Array<{ id: string; name: string }> = [];
    const linksList: Array<{ source: string; target: string; type: 'hierarchy' | 'clock' | 'pin' }> = [];

    this.modules.forEach((mod, name) => {
      modulesList.push({ id: name, name });
      
      for (const dep of mod.dependencies) {
        linksList.push({
          source: name,
          target: dep,
          type: 'hierarchy'
        });
      }

      for (const clk of mod.clockDomains) {
        linksList.push({
          source: name,
          target: clk,
          type: 'clock'
        });
      }
    });

    this.dependencyGraph = {
      modules: modulesList,
      links: linksList
    };
  }
}

// ── 5. EDITOR SERVICES ────────────────────────────────────────────────────────

export interface SymbolOutlineItem {
  name: string;
  kind: 'module' | 'port' | 'parameter' | 'signal' | 'instance' | 'function' | 'task' | 'always' | 'generate' | 'case';
  detail: string;
  loc: SourceLocation;
  children?: SymbolOutlineItem[];
}

export class EditorServices {
  private db: EngineeringDatabase;

  constructor() {
    this.db = EngineeringDatabase.getInstance();
  }

  public findTokenAndModuleAt(file: string, line: number, column: number): { token: Token | null; module: ModuleRecord | null } {
    const tokens = this.db.fileTokens.get(file) || [];
    let matchTok: Token | null = null;
    for (const t of tokens) {
      if (t.loc.line === line && column >= t.loc.column && column <= t.loc.column + t.value.length) {
        matchTok = t;
        break;
      }
    }
    if (!matchTok) return { token: null, module: null };

    let bestMod: ModuleRecord | null = null;
    this.db.modules.forEach(mod => {
      if (mod.sourceFile === file) {
        if (mod.ports.some(p => p.loc.line === line) || mod.signals.some(s => s.loc.line === line) || mod.parameters.some(p => p.loc.line === line)) {
          bestMod = mod;
        } else if (!bestMod || mod.ports[0]?.loc.line <= line) {
          if (!bestMod || mod.ports[0]?.loc.line > (bestMod.ports[0]?.loc.line || 0)) {
            bestMod = mod;
          }
        }
      }
    });

    if (!bestMod) {
      this.db.modules.forEach(mod => {
        if (mod.sourceFile === file && !bestMod) {
          bestMod = mod;
        }
      });
    }

    return { token: matchTok, module: bestMod };
  }

  public getDocumentSymbols(file: string): SymbolOutlineItem[] {
    const symbols: SymbolOutlineItem[] = [];
    this.db.modules.forEach(mod => {
      if (mod.sourceFile === file) {
        const modChildren: SymbolOutlineItem[] = [];

        for (const port of mod.ports) {
          modChildren.push({
            name: port.name,
            kind: 'port',
            detail: `${port.direction} ${port.dataType || ''} [${port.width}]`,
            loc: port.loc
          });
        }

        for (const param of mod.parameters) {
          modChildren.push({
            name: param.name,
            kind: 'parameter',
            detail: `parameter ${param.name} = ${param.value}`,
            loc: param.loc
          });
        }

        for (const sig of mod.signals) {
          modChildren.push({
            name: sig.name,
            kind: 'signal',
            detail: `${sig.declType} [${sig.width}]`,
            loc: sig.loc
          });
        }

        for (const inst of mod.instances) {
          modChildren.push({
            name: inst.instanceName,
            kind: 'instance',
            detail: `instance of ${inst.moduleType}`,
            loc: inst.loc
          });
        }

        for (const fn of mod.functions) {
          modChildren.push({
            name: fn.name,
            kind: 'function',
            detail: `function ${fn.returnType}`,
            loc: fn.loc
          });
        }

        for (const tk of mod.tasks) {
          modChildren.push({
            name: tk.name,
            kind: 'task',
            detail: `task`,
            loc: tk.loc
          });
        }

        for (const ab of mod.alwaysBlocks) {
          const sens = ab.sensitivity.map(e => `${e.type === 'any' ? '' : e.type + ' '}${e.signal}`).join(' or ');
          modChildren.push({
            name: `always @(${sens || '*'})`,
            kind: 'always',
            detail: ab.blockType,
            loc: ab.loc
          });
        }

        for (const gb of mod.generateBlocks) {
          modChildren.push({
            name: gb.name,
            kind: 'generate',
            detail: 'generate block',
            loc: gb.loc
          });
        }

        for (const cs of mod.caseStatements) {
          modChildren.push({
            name: `case (${cs.expr})`,
            kind: 'case',
            detail: 'case statement',
            loc: cs.loc
          });
        }

        symbols.push({
          name: mod.name,
          kind: 'module',
          detail: `module ${mod.name}`,
          loc: mod.ports[0]?.loc || { line: 1, column: 1, offset: 0, file },
          children: modChildren
        });
      }
    });
    return symbols;
  }

  public getWorkspaceSymbols(query: string): SymbolOutlineItem[] {
    const symbols: SymbolOutlineItem[] = [];
    const qLower = query.toLowerCase();
    this.db.modules.forEach(mod => {
      if (mod.name.toLowerCase().includes(qLower)) {
        symbols.push({
          name: mod.name,
          kind: 'module',
          detail: `module ${mod.name}`,
          loc: mod.ports[0]?.loc || { line: 1, column: 1, offset: 0, file: mod.sourceFile }
        });
      }
      for (const port of mod.ports) {
        if (port.name.toLowerCase().includes(qLower)) {
          symbols.push({
            name: port.name,
            kind: 'port',
            detail: `${port.direction} ${port.name} in module ${mod.name}`,
            loc: port.loc
          });
        }
      }
      for (const sig of mod.signals) {
        if (sig.name.toLowerCase().includes(qLower)) {
          symbols.push({
            name: sig.name,
            kind: 'signal',
            detail: `${sig.declType} ${sig.name} in module ${mod.name}`,
            loc: sig.loc
          });
        }
      }
    });
    return symbols;
  }

  public getHoverInfo(file: string, line: number, column: number, simulationActive?: boolean, signalValues?: Record<string, number>): string | null {
    const { token, module } = this.findTokenAndModuleAt(file, line, column);
    if (!token || token.type !== 'Identifier') return null;

    const name = token.value;
    if (module) {
      const port = module.ports.find(p => p.name === name);
      if (port) {
        let valStr = '';
        if (simulationActive && signalValues && signalValues[name] !== undefined) {
          valStr = `\n\n**Current Value (Sim):** \`0x${signalValues[name].toString(16)}\` (${signalValues[name]})`;
        }
        return `**Port:** \`${port.direction} ${port.dataType || ''} [${port.width}] ${port.name}\`\n\n*File:* ${file}${valStr}`;
      }

      const param = module.parameters.find(p => p.name === name);
      if (param) {
        return `**Parameter:** \`parameter ${param.name} = ${param.value}\`\n\n*File:* ${file}`;
      }

      const sig = module.signals.find(s => s.name === name);
      if (sig) {
        let valStr = '';
        if (simulationActive && signalValues && signalValues[name] !== undefined) {
          valStr = `\n\n**Current Value (Sim):** \`0x${signalValues[name].toString(16)}\` (${signalValues[name]})`;
        }
        return `**Signal:** \`${sig.declType} [${sig.width}] ${sig.name}\`\n\n*File:* ${file}${valStr}`;
      }

      const inst = module.instances.find(i => i.instanceName === name || i.moduleType === name);
      if (inst) {
        if (inst.instanceName === name) {
          return `**Instance:** \`${inst.moduleType} ${inst.instanceName}\`\n\n*File:* ${file}`;
        } else {
          return `**Submodule Module:** \`${inst.moduleType}\`\n\n*File:* ${file}`;
        }
      }

      const fn = module.functions.find(f => f.name === name);
      if (fn) {
        return `**Function:** \`function ${fn.returnType} ${fn.name}\`\n\n*File:* ${file}`;
      }

      const t = module.tasks.find(tk => tk.name === name);
      if (t) {
        return `**Task:** \`task ${t.name}\`\n\n*File:* ${file}`;
      }
    }

    const targetMod = this.db.modules.get(name);
    if (targetMod) {
      return `**Module Declaration:** \`module ${targetMod.name}\`\n\n*Ports:* ${targetMod.ports.length}\n*File:* ${targetMod.sourceFile}`;
    }

    return null;
  }

  public getDefinition(file: string, line: number, column: number): SourceLocation | null {
    const { token, module } = this.findTokenAndModuleAt(file, line, column);
    if (!token || token.type !== 'Identifier') return null;

    const name = token.value;

    const targetMod = this.db.modules.get(name);
    if (targetMod) {
      return targetMod.ports[0]?.loc || { line: 1, column: 1, offset: 0, file: targetMod.sourceFile };
    }

    if (module) {
      const port = module.ports.find(p => p.name === name);
      if (port) return port.loc;

      const param = module.parameters.find(p => p.name === name);
      if (param) return param.loc;

      const sig = module.signals.find(s => s.name === name);
      if (sig) return sig.loc;

      const inst = module.instances.find(i => i.instanceName === name);
      if (inst) return inst.loc;

      const fn = module.functions.find(f => f.name === name);
      if (fn) return fn.loc;

      const t = module.tasks.find(tk => tk.name === name);
      if (t) return t.loc;
    }

    return null;
  }

  public getReferences(file: string, line: number, column: number): SourceLocation[] {
    const { token, module } = this.findTokenAndModuleAt(file, line, column);
    if (!token || token.type !== 'Identifier') return [];

    const name = token.value;
    const refs: SourceLocation[] = [];

    const targetMod = this.db.modules.get(name);
    if (targetMod || (module && module.name === name)) {
      this.db.modules.forEach(mod => {
        if (mod.name === name) {
          refs.push(mod.ports[0]?.loc || { line: 1, column: 1, offset: 0, file: mod.sourceFile });
        }
        for (const inst of mod.instances) {
          if (inst.moduleType === name) {
            refs.push(inst.loc);
          }
        }
      });
      return refs;
    }

    if (module) {
      const tokens = this.db.fileTokens.get(module.sourceFile) || [];
      for (const t of tokens) {
        if (t.type === 'Identifier' && t.value === name) {
          refs.push(t.loc);
        }
      }
    }

    return refs;
  }

  public renameSymbol(file: string, line: number, column: number, newName: string): { file: string; line: number; column: number; length: number; text: string }[] {
    const refs = this.getReferences(file, line, column);
    const { token } = this.findTokenAndModuleAt(file, line, column);
    if (!token) return [];

    const oldLength = token.value.length;
    return refs.map(loc => ({
      file: loc.file,
      line: loc.line,
      column: loc.column,
      length: oldLength,
      text: newName
    }));
  }

  public completion(file: string, line: number, column: number, prefix: string): { label: string; kind: string; detail: string }[] {
    const suggestions: { label: string; kind: string; detail: string }[] = [];
    const prefixLower = prefix.toLowerCase();

    const keywords = [
      'always', 'always_ff', 'always_comb', 'always_latch', 'assign', 'begin', 'end',
      'case', 'endcase', 'default', 'function', 'endfunction', 'task', 'endtask',
      'generate', 'endgenerate', 'input', 'output', 'inout', 'wire', 'reg', 'logic',
      'parameter', 'localparam', 'posedge', 'negedge', 'if', 'else', 'initial'
    ];

    for (const kw of keywords) {
      if (kw.startsWith(prefixLower)) {
        suggestions.push({ label: kw, kind: 'keyword', detail: 'Verilog keyword' });
      }
    }

    let currentMod: ModuleRecord | null = null;
    this.db.modules.forEach(mod => {
      if (mod.sourceFile === file) {
        currentMod = mod;
      }
    });

    if (currentMod) {
      for (const port of (currentMod as ModuleRecord).ports) {
        if (port.name.toLowerCase().startsWith(prefixLower)) {
          suggestions.push({ label: port.name, kind: 'port', detail: `port: ${port.direction} ${port.dataType || ''}` });
        }
      }
      for (const sig of (currentMod as ModuleRecord).signals) {
        if (sig.name.toLowerCase().startsWith(prefixLower)) {
          suggestions.push({ label: sig.name, kind: 'signal', detail: `signal: ${sig.declType}` });
        }
      }
      for (const param of (currentMod as ModuleRecord).parameters) {
        if (param.name.toLowerCase().startsWith(prefixLower)) {
          suggestions.push({ label: param.name, kind: 'parameter', detail: `parameter: = ${param.value}` });
        }
      }
      for (const fn of (currentMod as ModuleRecord).functions) {
        if (fn.name.toLowerCase().startsWith(prefixLower)) {
          suggestions.push({ label: fn.name, kind: 'function', detail: `function: ${fn.returnType}` });
        }
      }
      for (const tk of (currentMod as ModuleRecord).tasks) {
        if (tk.name.toLowerCase().startsWith(prefixLower)) {
          suggestions.push({ label: tk.name, kind: 'task', detail: 'task' });
        }
      }
    }

    this.db.modules.forEach((mod, name) => {
      if (name.toLowerCase().startsWith(prefixLower)) {
        suggestions.push({ label: name, kind: 'module', detail: `module template` });
      }
    });

    return suggestions;
  }

  public signatureHelp(file: string, line: number, column: number): { activeParameter: number; signatures: { label: string; parameters: { label: string; documentation?: string }[] }[] } | null {
    const tokens = this.db.fileTokens.get(file) || [];
    let activeInst: InstanceDeclarationNode | null = null;

    const prog = this.db.filePrograms.get(file);
    if (prog) {
      for (const mod of prog.modules) {
        for (const inst of mod.instances) {
          if (inst.loc.line <= line) {
            activeInst = inst;
          }
        }
      }
    }

    if (!activeInst) return null;

    const targetMod = this.db.modules.get(activeInst.moduleType);
    if (!targetMod) return null;

    const params = targetMod.ports.map(p => ({
      label: `.${p.name}(${p.direction === 'input' ? 'input' : 'output'})`,
      documentation: `${p.direction} port: ${p.dataType || 'logic'} [${p.width}]`
    }));

    return {
      activeParameter: 0,
      signatures: [{
        label: `${targetMod.name} ${activeInst.instanceName} (${targetMod.ports.map(p => `.${p.name}`).join(', ')})`,
        parameters: params
      }]
    };
  }

  public semanticTokens(file: string): { line: number; start: number; length: number; type: string }[] {
    const tokens = this.db.fileTokens.get(file) || [];
    const semTokens: { line: number; start: number; length: number; type: string }[] = [];

    let currentMod: ModuleRecord | null = null;
    this.db.modules.forEach(mod => {
      if (mod.sourceFile === file) {
        currentMod = mod;
      }
    });

    for (const t of tokens) {
      if (t.type === 'Identifier') {
        const val = t.value;
        if (val.startsWith('$')) {
          semTokens.push({ line: t.loc.line, start: t.loc.column, length: t.value.length, type: 'system' });
          continue;
        }
        if (currentMod) {
          if (currentMod.ports.some(p => p.name === val)) {
            const direction = currentMod.ports.find(p => p.name === val)?.direction || 'input';
            semTokens.push({ line: t.loc.line, start: t.loc.column, length: val.length, type: `port_${direction}` });
            continue;
          }
          if (currentMod.parameters.some(p => p.name === val)) {
            semTokens.push({ line: t.loc.line, start: t.loc.column, length: val.length, type: 'parameter' });
            continue;
          }
          if (currentMod.signals.some(s => s.name === val)) {
            semTokens.push({ line: t.loc.line, start: t.loc.column, length: val.length, type: 'signal' });
            continue;
          }
          if (currentMod.instances.some(i => i.instanceName === val)) {
            semTokens.push({ line: t.loc.line, start: t.loc.column, length: val.length, type: 'instance' });
            continue;
          }
          if (currentMod.functions.some(f => f.name === val)) {
            semTokens.push({ line: t.loc.line, start: t.loc.column, length: val.length, type: 'function' });
            continue;
          }
          if (currentMod.tasks.some(tk => tk.name === val)) {
            semTokens.push({ line: t.loc.line, start: t.loc.column, length: val.length, type: 'task' });
            continue;
          }
        }
        if (this.db.modules.has(val)) {
          semTokens.push({ line: t.loc.line, start: t.loc.column, length: val.length, type: 'module' });
          continue;
        }
      }
    }

    return semTokens;
  }

  public callHierarchy(file: string, line: number, column: number): {
    incoming: { name: string; file: string; line: number; column: number }[];
    outgoing: { name: string; file: string; line: number; column: number }[];
  } | null {
    const { token, module } = this.findTokenAndModuleAt(file, line, column);
    if (!token) return null;

    const name = token.value;
    const incoming: { name: string; file: string; line: number; column: number }[] = [];
    const outgoing: { name: string; file: string; line: number; column: number }[] = [];

    const modRecord = this.db.modules.get(name) || (module && module.name === name ? module : null);
    if (modRecord) {
      this.db.modules.forEach(m => {
        for (const inst of m.instances) {
          if (inst.moduleType === modRecord.name) {
            incoming.push({
              name: m.name,
              file: m.sourceFile,
              line: inst.loc.line,
              column: inst.loc.column
            });
          }
        }
      });

      for (const inst of modRecord.instances) {
        const subMod = this.db.modules.get(inst.moduleType);
        outgoing.push({
          name: inst.moduleType,
          file: subMod ? subMod.sourceFile : modRecord.sourceFile,
          line: inst.loc.line,
          column: inst.loc.column
        });
      }
    }

    return { incoming, outgoing };
  }

  public typeHierarchy(file: string, line: number, column: number): any {
    const instCount = new Map<string, number>();
    this.db.modules.forEach(m => {
      instCount.set(m.name, 0);
    });
    this.db.modules.forEach(m => {
      for (const inst of m.instances) {
        instCount.set(inst.moduleType, (instCount.get(inst.moduleType) || 0) + 1);
      }
    });

    let bestTop = '';
    instCount.forEach((count, name) => {
      if (count === 0 && !bestTop) {
        bestTop = name;
      }
    });
    if (!bestTop) {
      bestTop = this.db.modules.keys().next().value || 'top';
    }

    const buildTree = (modName: string): any => {
      const rec = this.db.modules.get(modName);
      if (!rec) return { name: modName, type: 'module', children: [] };

      const children = rec.instances.map(inst => ({
        name: inst.instanceName,
        type: 'instance',
        moduleType: inst.moduleType,
        children: buildTree(inst.moduleType).children
      }));

      return {
        name: rec.name,
        type: 'module',
        file: rec.sourceFile,
        children
      };
    };

    return buildTree(bestTop);
  }

  public getBreadcrumbs(file: string, line: number, column: number): string[] {
    const breadcrumbs: string[] = ['Project'];
    if (file) {
      const parts = file.split('/').filter(Boolean);
      breadcrumbs.push(...parts);
    }

    let currentMod: ModuleRecord | null = null;
    this.db.modules.forEach(mod => {
      if (mod.sourceFile === file) {
        currentMod = mod;
      }
    });

    if (currentMod) {

      for (const ab of currentMod.alwaysBlocks) {
        if (ab.loc.line <= line) {
          const sens = ab.sensitivity.map(e => `${e.type === 'any' ? '' : e.type + ' '}${e.signal}`).join(' or ');
          breadcrumbs.push(`always @(${sens || '*'})`);
          break;
        }
      }

      for (const fn of currentMod.functions) {
        if (fn.loc.line <= line) {
          breadcrumbs.push(`function ${fn.name}`);
          break;
        }
      }

      for (const tk of currentMod.tasks) {
        if (tk.loc.line <= line) {
          breadcrumbs.push(`task ${tk.name}`);
          break;
        }
      }
    }

    return breadcrumbs;
  }
}
