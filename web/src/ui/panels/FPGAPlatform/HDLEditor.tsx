import React, { useRef, useEffect, useState, useMemo } from 'react';
import {
  X,
  Search,
  FlaskConical,
  FileCode,
  Layers,
  Sliders,
  Maximize2,
  Hash
} from 'lucide-react';
import Editor, { Monaco } from '@monaco-editor/react';

import { useFPGAContextSafe } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { ProjectTree } from './ProjectTree';
import { FPGAProject } from './types';

export interface HDLEditorProps {
  project?: FPGAProject;
  diagnostics?: any[];
  onUpdateFile?: (path: string, content: string) => void;
  onCloseFile?: (path: string) => void;
  onSelectFile?: (path: string) => void;
  onCreateFile?: (path: string, content: string, isTestbench?: boolean) => void;
  onDeleteFile?: (path: string) => void;
  onCursorPositionChange?: (line: number, column: number) => void;
}

export const HDLEditor: React.FC<HDLEditorProps> = (props) => {
  const ctx = useFPGAContextSafe();
  const project = props.project ?? ctx?.project ?? null;
  const setProject = ctx?.setProject;

  if (!project) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#080c14] text-slate-500 font-mono text-xs h-full">
        No project
      </div>
    );
  }

  const activeFile = project.activeFilePath ? project.files[project.activeFilePath] : null;
  const content = activeFile ? activeFile.content : '';

  const diagnostics: any[] = props.diagnostics ?? [];

  const onUpdateFile = props.onUpdateFile ?? ((path: string, val: string) => {
    setProject?.(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        files: {
          ...prev.files,
          [path]: { ...prev.files[path], content: val, isDirty: true }
        }
      };
    });
  });

  const onCloseFile = props.onCloseFile ?? ((path: string) => {
    setProject?.(prev => {
      if (!prev) return prev;
      const openFilePaths = prev.openFilePaths.filter(p => p !== path);
      const activeFilePath = prev.activeFilePath === path
        ? (openFilePaths.length > 0 ? openFilePaths[openFilePaths.length - 1] : null)
        : prev.activeFilePath;
      return { ...prev, openFilePaths, activeFilePath };
    });
  });

  const onSelectFile = props.onSelectFile ?? ((path: string) => {
    setProject?.(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        openFilePaths: prev.openFilePaths.includes(path)
          ? prev.openFilePaths
          : [...prev.openFilePaths, path],
        activeFilePath: path
      };
    });
  });

  const onCreateFile = props.onCreateFile ?? ((path: string, fileContent: string, isTestbench = false) => {
    setProject?.(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        files: {
          ...prev.files,
          [path]: {
            name: path.split('/').pop() || path,
            path,
            content: fileContent,
            language: path.endsWith('.xdc')
              ? 'xdc'
              : path.endsWith('.pcf')
                ? 'pcf'
                : path.endsWith('.vcd')
                  ? 'vcd'
                  : path.endsWith('.log')
                    ? 'log'
                    : path.endsWith('.json')
                      ? 'json'
                      : path.endsWith('.sv')
                        ? 'systemverilog'
                        : 'verilog',
            isDirty: true,
            isTestbench
          }
        },
        openFilePaths: prev.openFilePaths.includes(path)
          ? prev.openFilePaths
          : [...prev.openFilePaths, path],
        activeFilePath: path
      };
    });
  });

  const onDeleteFile = props.onDeleteFile ?? ((path: string) => {
    setProject?.(prev => {
      if (!prev) return prev;
      const nextFiles = { ...prev.files };
      delete nextFiles[path];
      const nextOpen = prev.openFilePaths.filter(p => p !== path);
      return {
        ...prev,
        files: nextFiles,
        openFilePaths: nextOpen,
        activeFilePath: prev.activeFilePath === path ? nextOpen[0] ?? null : prev.activeFilePath
      };
    });
  });

  const onCursorPositionChange = props.onCursorPositionChange ?? ((_line: number, _column: number) => {
    // Cursor position callback placeholder
  });

  const editorRef = useRef<any>(null);
  const monacoInstanceRef = useRef<Monaco | null>(null);
  const [showOutline, setShowOutline] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  const [showFileTree, setShowFileTree] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );

  const handleSelectFromTree = (path: string) => {
    onSelectFile(path);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setShowFileTree(false);
    }
  };

  // Sync compilation diagnostics with Monaco markers
  useEffect(() => {
    if (editorRef.current && monacoInstanceRef.current && activeFile) {
      const monaco = monacoInstanceRef.current;
      const model = editorRef.current.getModel();
      if (!model) return;

      if (!diagnostics || diagnostics.length === 0) {
        monaco.editor.setModelMarkers(model, 'compiler', []);
        return;
      }

      const markers = diagnostics.map(d => {
        let monacoSeverity = monaco.MarkerSeverity.Error;
        if (d.severity === 'warning') {
          monacoSeverity = monaco.MarkerSeverity.Warning;
        } else if (d.severity === 'info') {
          monacoSeverity = monaco.MarkerSeverity.Info;
        }

        return {
          startLineNumber: d.line || 1,
          startColumn: d.column || 1,
          endLineNumber: d.endLine || d.line || 1,
          endColumn: d.endColumn || (d.column || 1) + 10,
          message: d.message,
          severity: monacoSeverity
        };
      });

      monaco.editor.setModelMarkers(model, 'compiler', markers);
    }
  }, [diagnostics, activeFile, content]);

  const getLanguage = (fileName: string) => {
    if (fileName.endsWith('.v') || fileName.endsWith('.sv')) return 'verilog';
    if (fileName.endsWith('.xdc')) return 'tcl';
    if (fileName.endsWith('.json')) return 'json';
    return 'plaintext';
  };

  const handleEditorDidMount = (editor: any, monaco: Monaco) => {
    editorRef.current = editor;
    monacoInstanceRef.current = monaco;

    try {
      monaco.languages.registerCompletionItemProvider('verilog', {
        provideCompletionItems: (model: any, position: any) => {
          const word = model.getWordAtPosition(position);
          const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word ? word.startColumn : position.column,
            endColumn: word ? word.endColumn : position.column
          };

          const suggestions = [
            {
              label: 'module',
              kind: monaco.languages.CompletionItemKind.Keyword,
              insertText: 'module ${1:name} (\n\tinput wire clk,\n\tinput wire rst,\n\tinput wire [1:0] sw,\n\toutput reg [1:0] led\n);\n\n\t$0\n\nendmodule',
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range,
              documentation: 'Declare a top-level hardware module design unit.'
            },
            {
              label: 'always',
              kind: monaco.languages.CompletionItemKind.Keyword,
              insertText: 'always @(posedge clk or posedge rst) begin\n\tif (rst) begin\n\t\t$1\n\tend else begin\n\t\t$0\n\tend\nend',
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range,
              documentation: 'A procedural always block sensitive to clock edges.'
            },
            {
              label: 'assign',
              kind: monaco.languages.CompletionItemKind.Keyword,
              insertText: 'assign ${1:lhs} = ${2:rhs};',
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range,
              documentation: 'Combinational continuous assignment net driver.'
            },
            {
              label: 'parameter',
              kind: monaco.languages.CompletionItemKind.Keyword,
              insertText: 'parameter ${1:NAME} = ${2:value};',
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range,
              documentation: 'Overridable compile-time logic parameters constant.'
            },
            {
              label: 'initial',
              kind: monaco.languages.CompletionItemKind.Keyword,
              insertText: 'initial begin\n\t$0\nend',
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range,
              documentation: 'Procedural testbench initialization simulation block.'
            }
          ];
          return { suggestions };
        }
      });

      monaco.languages.registerHoverProvider('verilog', {
        provideHover: (model: any, position: any) => {
          const word = model.getWordAtPosition(position);
          if (!word) return null;

          const docs: Record<string, string> = {
            module: '**module**: Defines a hardware component module with interfaces.',
            always: '**always**: Clock-synchronous or event-driven logic process block.',
            assign: '**assign**: Continuous driver routing input values directly to wires.',
            parameter: '**parameter**: Module-scoped compile-time customization constant.',
            wire: '**wire**: Connection net representing combinational trace wires.',
            reg: '**reg**: Registers representing storage cells triggered on clock edges.'
          };

          const doc = docs[word.word.toLowerCase()];
          if (doc) {
            return { contents: [{ value: doc }] };
          }
          return null;
        }
      });
    } catch {
      // Ignore provider duplicate registration errors
    }

    editor.onDidChangeCursorPosition((e: any) => {
      onCursorPositionChange(e.position.lineNumber, e.position.column);
    });

    monaco.editor.defineTheme('ssvisionlab-theme', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '6272a4', fontStyle: 'italic' },
        { token: 'keyword', foreground: '38bdf8', fontStyle: 'bold' },
        { token: 'string', foreground: '67e8f9' },
        { token: 'number', foreground: 'fb7185' },
      ],
      colors: {
        'editor.background': '#080c14',
        'editor.foreground': '#cccccc',
        'editorGutter.background': '#04060a30',
        'editor.lineHighlightBackground': '#1e293b30',
      }
    });
    monaco.editor.setTheme('ssvisionlab-theme');
  };

  const handleSearch = () => {
    if (editorRef.current) {
      editorRef.current.focus();
      editorRef.current.trigger('actions', 'actions.find');
    }
  };

  const handleGoToLine = () => {
    if (editorRef.current) {
      editorRef.current.focus();
      editorRef.current.trigger('actions', 'editor.action.gotoLine');
    }
  };

  // Generate a testbench template for the active Verilog file
  const generateTestbenchTemplate = () => {
    if (!activeFile || activeFile.isTestbench) return;

    const moduleName = activeFile.name.replace('.v', '');
    const tbFileName = `${moduleName}_tb.tb.v`;
    const tbPath = `testbench/${tbFileName}`;

    const inputs: string[] = [];
    const outputs: string[] = [];

    const inputMatches = content.matchAll(/input\s+(?:wire\s+|reg\s+)?(?:\[\d+:\d+\]\s+)?(\w+)/g);
    const outputMatches = content.matchAll(/output\s+(?:wire\s+|reg\s+)?(?:\[\d+:\d+\]\s+)?(\w+)/g);

    for (const match of inputMatches) inputs.push(match[1]);
    for (const match of outputMatches) outputs.push(match[1]);

    const tbContent = `// Simulation Testbench Template for ${moduleName}
\`timescale 1ns / 1ps

module ${moduleName}_tb;

    // Inputs
    reg clk;
    reg rst;
${inputs.filter(i => i !== 'clk' && i !== 'rst').map(i => `    reg ${i};`).join('\n')}

    // Outputs
${outputs.map(o => `    wire ${o};`).join('\n')}

    // Instantiate the Unit Under Test (UUT)
    ${moduleName} uut (
        .clk(clk),
        .rst(rst)${inputs.filter(i => i !== 'clk' && i !== 'rst').map(i => `,\n        .${i}(${i})`).join('')}${outputs.map(o => `,\n        .${o}(${o})`).join('')}
    );

    // Clock Generation (100MHz clock)
    always #5 clk = ~clk;

    initial begin
        // Initialize Inputs
        clk = 0;
        rst = 1;
${inputs.filter(i => i !== 'clk' && i !== 'rst').map(i => `        ${i} = 0;`).join('\n')}

        // Wait 100 ns for global reset to finish
        #100;
        rst = 0;

        // Add stimulus here
        #50;
${inputs.filter(i => i !== 'clk' && i !== 'rst').map(i => `        ${i} = 1;`).join('\n')}
        #40;
${inputs.filter(i => i !== 'clk' && i !== 'rst').map(i => `        ${i} = 0;`).join('\n')}

        #200;
        $finish;
    end

    // File writing for VCD dump
    initial begin
        $dumpfile("waveforms/top_behavioral.vcd");
        $dumpvars(0, ${moduleName}_tb);
    end

endmodule
`;
    onCreateFile(tbPath, tbContent, true);
    onSelectFile(tbPath);
  };

  // Outline parsing memoized for performance
  const outline = useMemo(() => {
    const modules: string[] = [];
    const inputs: string[] = [];
    const outputs: string[] = [];
    const parameters: string[] = [];
    const internalRegs: string[] = [];
    const internalWires: string[] = [];

    if (!content) return { modules, inputs, outputs, parameters, regs: internalRegs, wires: internalWires };

    const modMatches = content.matchAll(/module\s+(\w+)/g);
    for (const m of modMatches) modules.push(m[1]);

    const inputMatches = content.matchAll(/input\s+(?:wire\s+|reg\s+)?(?:\[\d+:\d+\]\s+)?(\w+)/g);
    for (const m of inputMatches) inputs.push(m[1]);

    const outputMatches = content.matchAll(/output\s+(?:wire\s+|reg\s+)?(?:\[\d+:\d+\]\s+)?(\w+)/g);
    for (const m of outputMatches) outputs.push(m[1]);

    const paramMatches = content.matchAll(/(?:parameter|localparam)\s+(\w+)\s*=/g);
    for (const m of paramMatches) parameters.push(m[1]);

    const regMatches = content.matchAll(/\breg\s+(?:\[\d+:\d+\]\s+)?(\w+)/g);
    for (const m of regMatches) {
      const rName = m[1];
      if (rName !== 'reg' && rName !== 'wire' && !outputs.includes(rName)) {
        internalRegs.push(rName);
      }
    }

    const wireMatches = content.matchAll(/\bwire\s+(?:\[\d+:\d+\]\s+)?(\w+)/g);
    for (const m of wireMatches) {
      const wName = m[1];
      if (wName !== 'reg' && wName !== 'wire' && !inputs.includes(wName)) {
        internalWires.push(wName);
      }
    }

    return { modules, inputs, outputs, parameters, regs: internalRegs, wires: internalWires };
  }, [content]);

  const outlineContent = (
    <>
      <div className="flex items-center justify-between text-slate-400 font-bold border-b border-slate-800/80 pb-2 uppercase tracking-wider text-[10px]">
        <span className="flex items-center gap-1.5">
          <Layers size={13} className="text-sky-400" />
          Outline
        </span>
        <button
          onClick={() => setShowOutline(false)}
          className="lg:hidden p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white bg-transparent border-none cursor-pointer"
          aria-label="Close outline"
        >
          <X size={14} />
        </button>
      </div>

      {outline.modules.length === 0 && (
        <div className="text-[11px] text-slate-500 py-2">No modules</div>
      )}

      {outline.modules.map(modName => (
        <div key={modName} className="flex flex-col gap-2.5">
          <div className="text-xs font-bold text-sky-400 flex items-center gap-1.5">
            <FileCode size={12} />
            <span className="truncate">{modName}</span>
          </div>

          {outline.parameters.length > 0 && (
            <div className="flex flex-col gap-1 pl-3">
              <div className="text-[9px] uppercase font-bold text-slate-500">Params</div>
              {outline.parameters.map(p => (
                <div key={p} className="text-amber-400/90 pl-1.5 truncate">{p}</div>
              ))}
            </div>
          )}

          {outline.inputs.length > 0 && (
            <div className="flex flex-col gap-1 pl-3">
              <div className="text-[9px] uppercase font-bold text-slate-500">In</div>
              {outline.inputs.map(i => (
                <div key={i} className="text-emerald-400/95 pl-1.5 flex items-center gap-1.5 truncate">
                  <Sliders size={10} className="shrink-0" />
                  <span className="truncate">{i}</span>
                </div>
              ))}
            </div>
          )}

          {outline.outputs.length > 0 && (
            <div className="flex flex-col gap-1 pl-3">
              <div className="text-[9px] uppercase font-bold text-slate-500">Out</div>
              {outline.outputs.map(o => (
                <div key={o} className="text-rose-400/95 pl-1.5 flex items-center gap-1.5 truncate">
                  <Maximize2 size={10} className="shrink-0" />
                  <span className="truncate">{o}</span>
                </div>
              ))}
            </div>
          )}

          {(outline.regs.length > 0 || outline.wires.length > 0) && (
            <div className="flex flex-col gap-1 pl-3">
              <div className="text-[9px] uppercase font-bold text-slate-500">Nets</div>
              {outline.regs.map(r => (
                <div key={r} className="text-slate-400 pl-1.5 truncate">reg {r}</div>
              ))}
              {outline.wires.map(w => (
                <div key={w} className="text-slate-400 pl-1.5 truncate">wire {w}</div>
              ))}
            </div>
          )}
        </div>
      ))}
    </>
  );

  return (
    <div className="flex-1 flex flex-col bg-[#060a13] relative overflow-hidden h-full">
      {/* Main Split: Responsive File Tree + Editor Column */}
      <div className="flex-1 flex overflow-hidden relative min-h-0">
        {showFileTree && (
          <>
            <div className="hidden md:flex h-full shrink-0">
              <ProjectTree
                project={project}
                onSelectFile={handleSelectFromTree}
                onCreateFile={onCreateFile}
                onDeleteFile={onDeleteFile}
              />
            </div>
            <div className="md:hidden absolute inset-0 z-30 flex">
              <div className="w-64 max-w-[82%] h-full shadow-2xl">
                <ProjectTree
                  project={project}
                  onSelectFile={handleSelectFromTree}
                  onCreateFile={onCreateFile}
                  onDeleteFile={onDeleteFile}
                  onClose={() => setShowFileTree(false)}
                />
              </div>
              <div
                className="flex-1 bg-slate-950/60 backdrop-blur-[1px]"
                onClick={() => setShowFileTree(false)}
              />
            </div>
          </>
        )}

        <div className="flex-1 flex flex-col bg-[#080c14] relative overflow-hidden h-full min-w-0">
          {/* Editor Tab Bar & Icon Toolbar */}
          <div className="h-10 sm:h-9 bg-[#04060a] border-b border-slate-800 flex items-center justify-between px-1.5 gap-1.5 shrink-0 select-none">
            <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto scrollbar-none h-full">
              {project.openFilePaths
                .filter((path, idx) => project.openFilePaths.indexOf(path) === idx)
                .map(path => {
                  const file = project.files[path];
              if (!file) return null;
              const isActive = project.activeFilePath === path;

              return (
                <div
                  key={path}
                  className={`h-full px-2.5 sm:px-3 flex items-center gap-1.5 border-r border-slate-800/80 cursor-pointer text-xs whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'bg-[#080c14] text-sky-400 border-t-2 border-t-sky-500 font-semibold'
                      : 'text-slate-500 hover:text-slate-300 hover:bg-slate-900/40'
                  }`}
                  onClick={() => onSelectFile(path)}
                >
                  <FileCode size={13} className={isActive ? 'text-sky-400 shrink-0' : 'text-slate-500 shrink-0'} />
                  <span>{file.name}</span>
                  {file.isDirty && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" title="Unsaved" />
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseFile(path);
                    }}
                    aria-label={`Close ${file.name}`}
                    className="p-1 rounded hover:bg-slate-800 text-slate-500 hover:text-rose-400 border-none bg-transparent cursor-pointer"
                  >
                    <X size={11} />
                  </button>
                </div>
              );
            })}
        </div>

        {/* Icon-driven Action Toolbar */}
        {activeFile && (
          <div className="flex items-center gap-1 text-slate-400 shrink-0">
            {!activeFile.isTestbench && activeFile.name.endsWith('.v') && (
              <button
                onClick={generateTestbenchTemplate}
                className="flex items-center gap-1 h-8 sm:h-7 px-2 rounded bg-amber-500/10 border border-amber-400/25 text-amber-400 hover:bg-amber-500/20 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                title="Generate testbench"
                aria-label="Generate testbench"
              >
                <FlaskConical size={13} />
                <span className="hidden sm:inline">TB</span>
              </button>
            )}
            <button
              onClick={handleSearch}
              className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer"
              title="Find"
              aria-label="Find"
            >
              <Search size={14} />
            </button>
            <button
              onClick={handleGoToLine}
              className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer"
              title="Go to line"
              aria-label="Go to line"
            >
              <Hash size={14} />
            </button>
            {activeFile.name.endsWith('.v') && (
              <button
                onClick={() => setShowOutline(!showOutline)}
                className={`w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded border cursor-pointer transition-colors ${
                  showOutline
                    ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
                    : 'bg-transparent text-slate-400 border-transparent hover:bg-slate-800 hover:text-white'
                }`}
                title="Module outline"
                aria-label="Toggle module outline"
              >
                <Layers size={14} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Editor + Responsive Outline */}
      <div className="flex-1 flex overflow-hidden relative min-h-0">
        {activeFile ? (
          <>
            <div className="flex-1 relative h-full min-w-0 overflow-hidden">
              <Editor
                height="100%"
                language={getLanguage(activeFile.name)}
                theme="vs-dark"
                value={content}
                onChange={(val) => {
                  if (val !== undefined) {
                    onUpdateFile(activeFile.path, val);
                  }
                }}
                onMount={handleEditorDidMount}
                options={{
                  fontSize: 13,
                  fontFamily: '"JetBrains Mono", "Fira Code", monospace',
                  minimap: { enabled: false },
                  lineNumbers: 'on',
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  tabSize: 4,
                  bracketPairColorization: { enabled: true },
                  renderLineHighlight: 'all',
                  guides: { bracketPairs: true },
                  stickyScroll: { enabled: false }
                }}
              />
            </div>

            {/* Desktop docked outline */}
            {showOutline && activeFile.name.endsWith('.v') && (
              <>
                <div className="hidden lg:flex w-52 border-l border-slate-800 bg-[#04060a]/80 p-3 flex-col gap-3 font-mono text-[11px] overflow-y-auto shrink-0 select-none">
                  {outlineContent}
                </div>

                {/* Mobile/Tablet overlay drawer */}
                <div className="lg:hidden absolute inset-0 z-30 flex justify-end">
                  <div
                    className="flex-1 bg-black/50 backdrop-blur-[1px]"
                    onClick={() => setShowOutline(false)}
                  />
                  <div className="w-60 max-w-[80%] h-full border-l border-slate-800 bg-[#04060a] p-3 flex flex-col gap-3 font-mono text-[11px] overflow-y-auto shadow-2xl select-none">
                    {outlineContent}
                  </div>
                </div>
              </>
            )}
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-500 gap-2">
            <FileCode size={36} className="text-slate-700" strokeWidth={1.25} />
            <span className="text-slate-400 font-semibold text-xs">Pick a file</span>
          </div>
        )}
      </div>
        </div>
      </div>
    </div>
  );
};
