import React, { useRef, useEffect, useState, useMemo } from 'react';
import { 
  X, 
  Search, 
  Sparkles,
  FileCode,
  Layers,
  ChevronRight,
  Sliders,
  Maximize2
} from 'lucide-react';
import Editor, { Monaco } from '@monaco-editor/react';

import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';

export const HDLEditor: React.FC = () => {
  const { project, setProject } = useFPGAContext();
  
  if (!project) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#080c14] text-slate-500 font-mono text-xs">
        No active project.
      </div>
    );
  }

  const activeFile = project.activeFilePath ? project.files[project.activeFilePath] : null;
  const content = activeFile ? activeFile.content : '';
  
  // No diagnostics yet in context, use empty for now
  const diagnostics: any[] = [];

  const onUpdateFile = (path: string, val: string) => {
    setProject(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        files: {
          ...prev.files,
          [path]: { ...prev.files[path], content: val, isDirty: true }
        }
      };
    });
  };

  const onCloseFile = (path: string) => {
    setProject(prev => {
      if (!prev) return prev;
      const openFilePaths = prev.openFilePaths.filter(p => p !== path);
      const activeFilePath = prev.activeFilePath === path 
        ? (openFilePaths.length > 0 ? openFilePaths[openFilePaths.length - 1] : null)
        : prev.activeFilePath;
      return { ...prev, openFilePaths, activeFilePath };
    });
  };

  const onSelectFile = (path: string) => {
    setProject(prev => {
      if (!prev) return prev;
      return { ...prev, activeFilePath: path };
    });
  };

  const onCreateFile = (path: string, fileContent: string, isTestbench = false) => {
    setProject(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        files: {
          ...prev.files,
          [path]: {
            name: path.split('/').pop() || path,
            path,
            content: fileContent,
            language: 'verilog',
            isDirty: true,
            isTestbench
          }
        },
        openFilePaths: [...prev.openFilePaths, path],
        activeFilePath: path
      };
    });
  };

  const onCursorPositionChange = (_line: number, _column: number) => {
    // We could sync cursor pos if needed
  };

  const editorRef = useRef<any>(null);
  const monacoInstanceRef = useRef<Monaco | null>(null);
  const [showOutline, setShowOutline] = useState(true);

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

    // Register Verilog Completion & Snippets provider if not done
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
            return {
              contents: [{ value: doc }]
            };
          }
          return null;
        }
      });
    } catch {
      // Ignore provider duplicate registration errors
    }

    editor.onDidChangeCursorPosition((e: any) => {
      if (onCursorPositionChange) {
        onCursorPositionChange(e.position.lineNumber, e.position.column);
      }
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

  return (
    <div className="flex-1 flex flex-col bg-[#080c14] relative overflow-hidden h-full border border-slate-800/80 rounded-lg">
      
      {/* Breadcrumbs Navigation (F20) */}
      {activeFile && (
        <div className="h-7 bg-[#05080f] border-b border-slate-800/60 flex items-center px-4 text-[10px] font-mono text-slate-500 gap-1.5 shrink-0 select-none">
          <span>projects</span>
          <ChevronRight size={10} />
          <span>{project.name}</span>
          <ChevronRight size={10} />
          <span>{activeFile.path}</span>
          {outline.modules.length > 0 && (
            <>
              <ChevronRight size={10} />
              <span className="text-sky-400 font-bold">module {outline.modules[0]}</span>
            </>
          )}
        </div>
      )}

      {/* Editor Tab bar */}
      <div className="h-9 bg-[#04060a] border-b border-slate-800 flex items-center justify-between px-2 shrink-0 select-none">
        <div className="flex items-center gap-1 overflow-x-auto max-w-[70%] scrollbar-none h-full">
          {project.openFilePaths.filter((path, idx) => project.openFilePaths.indexOf(path) === idx).map(path => {
            const file = project.files[path];
            if (!file) return null;
            const isActive = project.activeFilePath === path;

            return (
              <div
                key={path}
                className={`h-full px-3 flex items-center gap-2 border-r border-slate-800/80 cursor-pointer text-xs font-semibold transition-all ${isActive ? 'bg-[#080c14] text-sky-400 border-t-2 border-t-sky-500 font-bold' : 'text-slate-500 hover:text-slate-300 hover:bg-slate-900/40'}`}
                onClick={() => onSelectFile(path)}
              >
                <FileCode size={12} className={isActive ? 'text-sky-400' : 'text-slate-500'} />
                <span>{file.name}</span>
                {file.isDirty && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" title="Unsaved edits" />
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseFile(path);
                  }}
                  className="p-0.5 rounded hover:bg-slate-800 text-slate-500 hover:text-rose-400 border-none bg-transparent cursor-pointer"
                >
                  <X size={10} />
                </button>
              </div>
            );
          })}
        </div>

        {/* Action icons */}
        {activeFile && (
          <div className="flex items-center gap-2 text-slate-400 px-2 font-bold shrink-0">
            {!activeFile.isTestbench && activeFile.name.endsWith('.v') && (
              <button
                onClick={generateTestbenchTemplate}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/10 border border-amber-400/20 text-amber-400 hover:bg-amber-500/20 text-[10px] font-extrabold uppercase tracking-wide transition-all cursor-pointer"
                title="Create simulation testbench"
              >
                <Sparkles size={11} className="animate-pulse" />
                Testbench
              </button>
            )}
            <button 
              onClick={handleSearch} 
              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer"
              title="Search and Replace (Ctrl+F)"
            >
              <Search size={13} />
            </button>
            <button 
              onClick={handleGoToLine} 
              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[9px] rounded border border-slate-700 cursor-pointer"
              title="Jump to line"
            >
              Go To Line
            </button>
            <button 
              onClick={() => setShowOutline(!showOutline)}
              className={`p-1 rounded border border-slate-800 cursor-pointer flex items-center transition-all ${showOutline ? 'bg-sky-500/10 text-sky-400 border-sky-500/20' : 'bg-transparent text-slate-500 hover:bg-slate-800'}`}
              title="Toggle Outline sidepane"
            >
              <Layers size={13} />
            </button>
          </div>
        )}
      </div>

      {/* Main editor area + Outline sidepane */}
      <div className="flex-1 flex overflow-hidden">
        {activeFile ? (
          <>
            <div className="flex-1 relative h-full overflow-hidden">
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
                  minimap: { enabled: true },
                  lineNumbers: 'on',
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  tabSize: 4,
                  bracketPairColorization: { enabled: true },
                  renderLineHighlight: 'all',
                   guides: { bracketPairs: true },
                  stickyScroll: { enabled: true }
                }}
              />
            </div>

            {/* Outline panel */}
            {showOutline && activeFile.name.endsWith('.v') && (
              <div className="w-56 border-l border-slate-800 bg-[#04060a]/40 p-3 flex flex-col gap-3 font-mono text-[10px] overflow-y-auto shrink-0 select-none">
                <div className="flex items-center gap-1.5 text-slate-400 font-black border-b border-slate-850 pb-1.5 uppercase tracking-wider text-[9px]">
                  <Layers size={12} className="text-sky-400" />
                  <span>Module Outline</span>
                </div>

                {outline.modules.map(modName => (
                  <div key={modName} className="flex flex-col gap-2">
                    <div className="text-[11px] font-bold text-sky-400 flex items-center gap-1">
                      <FileCode size={11} />
                      <span>{modName}</span>
                    </div>

                    {/* Parameters */}
                    {outline.parameters.length > 0 && (
                      <div className="flex flex-col gap-0.5 pl-3">
                        <div className="text-[9px] uppercase font-bold text-slate-500">Parameters</div>
                        {outline.parameters.map(p => (
                          <div key={p} className="text-amber-400/90 pl-2">localparam {p}</div>
                        ))}
                      </div>
                    )}

                    {/* Inputs */}
                    {outline.inputs.length > 0 && (
                      <div className="flex flex-col gap-0.5 pl-3">
                        <div className="text-[9px] uppercase font-bold text-slate-500">Inputs</div>
                        {outline.inputs.map(i => (
                          <div key={i} className="text-emerald-400/95 pl-2 flex items-center gap-1">
                            <Sliders size={8} />
                            <span>{i}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Outputs */}
                    {outline.outputs.length > 0 && (
                      <div className="flex flex-col gap-0.5 pl-3">
                        <div className="text-[9px] uppercase font-bold text-slate-500">Outputs</div>
                        {outline.outputs.map(o => (
                          <div key={o} className="text-rose-400/95 pl-2 flex items-center gap-1">
                            <Maximize2 size={8} />
                            <span>{o}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Registers & Wires */}
                    {(outline.regs.length > 0 || outline.wires.length > 0) && (
                      <div className="flex flex-col gap-0.5 pl-3">
                        <div className="text-[9px] uppercase font-bold text-slate-500">Internal Signals</div>
                        {outline.regs.map(r => (
                          <div key={r} className="text-slate-400 pl-2">reg {r}</div>
                        ))}
                        {outline.wires.map(w => (
                          <div key={w} className="text-slate-400 pl-2">wire {w}</div>
                        ))}
                      </div>
                    )}

                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500 gap-3">
            <FileCode size={40} className="text-slate-700" />
            <h3 className="text-slate-400 font-bold text-sm">No Active File</h3>
            <p className="text-xs max-w-xs text-slate-600 leading-relaxed">
              Select a file from the project tree to begin writing Verilog or editing physical pin constraints.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
