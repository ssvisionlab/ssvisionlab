import React, { useRef, useEffect, useState, useMemo } from 'react';
import { 
  X, 
  Search, 
  Sparkles,
  FileCode,
  Layers,
  ChevronRight,
  Sliders,
  Maximize2,
  FolderOpen,
  Save,
  RotateCw
} from 'lucide-react';
import Editor, { Monaco } from '@monaco-editor/react';

import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { useLayoutStore } from '../../../core/state/useLayoutStore';
import { ProjectTree } from './ProjectTree';
import { EngineeringKernel } from '../../../core/kernel/EngineeringKernel';
import { EditorServices } from '../../../core/compiler/CompilerFrontEnd';
import { HDLCompiler } from '../../../core/tal/fpgaEngine';
import { logAudit } from '../../../core/syncAudit';

export const HDLEditor: React.FC = () => {
  const { project, setProject, handleSave, handleCompile, activeJob } = useFPGAContext();
  const { rightPanelOpen, setRightPanelOpen } = useLayoutStore();

  // Add global key listener for saving the project (Ctrl+S / Cmd+S)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [handleSave]);
  
  if (!project) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#080c14] text-slate-500 font-mono text-xs">
        No active project.
      </div>
    );
  }

  const activeFile = project.activeFilePath ? project.files[project.activeFilePath] : null;
  const content = activeFile ? activeFile.content : '';
  
  // Real-time Language Server compilation & Static Analysis (DRC)
  const diagnostics = useMemo(() => {
    if (!project || !project.files) return [];
    try {
      const res = HDLCompiler.compile(project.files, false, false);
      return res.diagnostics.filter(d => d.file === activeFile?.path);
    } catch (e) {
      console.warn('Real-time diagnostics compilation failed:', e);
      return [];
    }
  }, [project.files, activeFile?.path]);

  const onUpdateFile = (path: string, val: string) => {
    logAudit('Stage 2: Editor Document State', path, val);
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

  const onDeleteFile = (path: string) => {
    setProject(prev => {
      if (!prev) return prev;
      const files = { ...prev.files };
      delete files[path];
      const openFilePaths = prev.openFilePaths.filter(p => p !== path);
      const activeFilePath = prev.activeFilePath === path 
        ? (openFilePaths.length > 0 ? openFilePaths[openFilePaths.length - 1] : null)
        : prev.activeFilePath;
      const updatedProject = { ...prev, files, openFilePaths, activeFilePath };
      // Auto-save the project so deletion is persisted immediately on the backend
      const kernel = EngineeringKernel.getInstance();
      kernel.projectService.saveProject({ project: updatedProject as any })
        .catch(err => console.warn('[onDeleteFile] Auto-save failed:', err));
      return updatedProject;
    });
  };

  const editorServices = useMemo(() => new EditorServices(), []);
  const [cursorPos, setCursorPos] = useState({ line: 1, column: 1 });

  const onCursorPositionChange = (line: number, column: number) => {
    setCursorPos({ line, column });
  };

  const editorRef = useRef<any>(null);
  const monacoInstanceRef = useRef<Monaco | null>(null);
  const [showProjectTree, setShowProjectTree] = useState(false);

  const activeFileRef = useRef(activeFile);
  useEffect(() => {
    activeFileRef.current = activeFile;
  }, [activeFile]);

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

  const handleSaveRef = useRef(handleSave);
  useEffect(() => {
    handleSaveRef.current = handleSave;
  }, [handleSave]);

  const handleEditorDidMount = (editor: any, monaco: Monaco) => {
    editorRef.current = editor;
    monacoInstanceRef.current = monaco;

    // Register Ctrl+S save command inside Monaco using a fresh ref
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
       handleSaveRef.current();
    });

    // Register Language Server Providers using EditorServices
    try {
      // Hover Provider
      monaco.languages.registerHoverProvider('verilog', {
        provideHover: (model: any, position: any) => {
          const currentFile = activeFileRef.current;
          if (!currentFile) return null;
          const info = editorServices.getHoverInfo(
            currentFile.path,
            position.lineNumber,
            position.column
          );
          if (info) {
            return {
              contents: [{ value: info }]
            };
          }
          return null;
        }
      });

      // Definition Provider (F12)
      monaco.languages.registerDefinitionProvider('verilog', {
        provideDefinition: (model: any, position: any) => {
          const currentFile = activeFileRef.current;
          if (!currentFile) return null;
          const loc = editorServices.getDefinition(
            currentFile.path,
            position.lineNumber,
            position.column
          );
          if (loc) {
            const targetUri = monaco.Uri.parse(loc.file);
            return {
              uri: model.uri.path.endsWith(loc.file) ? model.uri : targetUri,
              range: {
                startLineNumber: loc.line,
                startColumn: loc.column,
                endLineNumber: loc.line,
                endColumn: loc.column + 10
              }
            };
          }
          return null;
        }
      });

      // References Provider (Shift+F12)
      monaco.languages.registerReferenceProvider('verilog', {
        provideReferences: (model: any, position: any) => {
          const currentFile = activeFileRef.current;
          if (!currentFile) return [];
          const refs = editorServices.getReferences(
            currentFile.path,
            position.lineNumber,
            position.column
          );
          return refs.map(loc => ({
            uri: model.uri.path.endsWith(loc.file) ? model.uri : monaco.Uri.parse(loc.file),
            range: {
              startLineNumber: loc.line,
              startColumn: loc.column,
              endLineNumber: loc.line,
              endColumn: loc.column + 10
            }
          }));
        }
      });

      // Rename Provider
      monaco.languages.registerRenameProvider('verilog', {
        provideRenameEdits: (model: any, position: any, newName: string) => {
          const currentFile = activeFileRef.current;
          if (!currentFile) return null;
          const edits = editorServices.renameSymbol(
            currentFile.path,
            position.lineNumber,
            position.column,
            newName
          );
          
          const resourceEdits = edits.map(edit => ({
            resource: model.uri,
            versionId: undefined,
            textEdit: {
              range: {
                startLineNumber: edit.line,
                startColumn: edit.column,
                endLineNumber: edit.line,
                endColumn: edit.column + edit.length
              },
              text: edit.text
            }
          }));

          return {
            edits: resourceEdits
          };
        }
      });

      // Signature Help Provider
      monaco.languages.registerSignatureHelpProvider('verilog', {
        signatureHelpTriggerCharacters: ['(', ','],
        provideSignatureHelp: (model: any, position: any) => {
          const currentFile = activeFileRef.current;
          if (!currentFile) return null;
          const help = editorServices.signatureHelp(
            currentFile.path,
            position.lineNumber,
            position.column
          );
          if (help) {
            return {
              value: {
                activeParameter: help.activeParameter,
                activeSignature: 0,
                signatures: help.signatures.map(s => ({
                  label: s.label,
                  parameters: s.parameters.map(p => ({
                    label: p.label,
                    documentation: p.documentation
                  }))
                }))
              },
              dispose: () => {}
            };
          }
          return null;
        }
      });

      // Auto-Completion Provider
      monaco.languages.registerCompletionItemProvider('verilog', {
        triggerCharacters: ['.'],
        provideCompletionItems: (model: any, position: any) => {
          const currentFile = activeFileRef.current;
          if (!currentFile) return { suggestions: [] };

          const word = model.getWordAtPosition(position);
          const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word ? word.startColumn : position.column,
            endColumn: word ? word.endColumn : position.column
          };

          const prefix = word ? word.word : '';
          const compList = editorServices.completion(
            currentFile.path,
            position.lineNumber,
            position.column,
            prefix
          );

          const suggestions = compList.map(item => {
            let kind = monaco.languages.CompletionItemKind.Variable;
            if (item.kind === 'keyword') kind = monaco.languages.CompletionItemKind.Keyword;
            else if (item.kind === 'module') kind = monaco.languages.CompletionItemKind.Class;
            else if (item.kind === 'port') kind = monaco.languages.CompletionItemKind.Interface;
            else if (item.kind === 'function') kind = monaco.languages.CompletionItemKind.Function;
            else if (item.kind === 'task') kind = monaco.languages.CompletionItemKind.Method;

            return {
              label: item.label,
              kind,
              detail: item.detail,
              insertText: item.label,
              range
            };
          });

          return { suggestions };
        }
      });

    } catch (err) {
      console.warn('Error registering language server features in Monaco:', err);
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
    const tbFileName = `${moduleName}_tb.v`;
    const tbPath = `testbench/${tbFileName}`;

    const inputs: string[] = [];
    const outputs: string[] = [];
    
    const docSymbols = editorServices.getDocumentSymbols(activeFile.path);
    for (const sym of docSymbols) {
      if (sym.kind === 'module' && sym.children) {
        for (const child of sym.children) {
          if (child.kind === 'port') {
            if (child.detail.includes('input')) {
              inputs.push(child.name);
            } else if (child.detail.includes('output')) {
              outputs.push(child.name);
            }
          }
        }
      }
    }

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

  // Outline parsing powered by Compiler Front-End and Engineering Database
  const outline = useMemo(() => {
    const modules: string[] = [];
    const inputs: string[] = [];
    const outputs: string[] = [];
    const parameters: string[] = [];
    const internalRegs: string[] = [];
    const internalWires: string[] = [];

    if (!activeFile) return { modules, inputs, outputs, parameters, regs: internalRegs, wires: internalWires };

    const docSymbols = editorServices.getDocumentSymbols(activeFile.path);
    for (const sym of docSymbols) {
      if (sym.kind === 'module') {
        modules.push(sym.name);
        if (sym.children) {
          for (const child of sym.children) {
            if (child.kind === 'port') {
              if (child.detail.includes('input')) {
                inputs.push(child.name);
              } else if (child.detail.includes('output')) {
                outputs.push(child.name);
              }
            } else if (child.kind === 'parameter') {
              parameters.push(child.name);
            } else if (child.kind === 'signal') {
              if (child.detail.includes('reg') || child.detail.includes('logic')) {
                internalRegs.push(child.name);
              } else if (child.detail.includes('wire')) {
                internalWires.push(child.name);
              }
            }
          }
        }
      }
    }

    return { modules, inputs, outputs, parameters, regs: internalRegs, wires: internalWires };
  }, [activeFile, content, editorServices]);

  const breadcrumbs = useMemo(() => {
    if (!activeFile) return ['projects', project.name];
    return editorServices.getBreadcrumbs(activeFile.path, cursorPos.line, cursorPos.column);
  }, [activeFile, cursorPos, editorServices, project.name]);

  return (
    <div className="flex-1 flex flex-col bg-[#080c14] relative overflow-hidden h-full border border-slate-800/80 rounded-lg">
      
      {/* Breadcrumbs Navigation (F20) */}
      {activeFile && (
        <div className="h-7 bg-[#05080f] border-b border-slate-800/60 flex items-center px-4 text-[10px] font-mono text-slate-500 gap-1.5 shrink-0 select-none">
          {breadcrumbs.map((crumb, cIdx) => (
            <React.Fragment key={`${crumb}_${cIdx}`}>
              {cIdx > 0 && <ChevronRight size={10} />}
              <span className={cIdx === breadcrumbs.length - 1 ? "text-sky-400 font-bold" : ""}>
                {crumb}
              </span>
            </React.Fragment>
          ))}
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
            <button
              onClick={handleSave}
              className="flex items-center gap-1 px-2 py-1 rounded bg-sky-500/10 border border-sky-400/20 text-sky-400 hover:bg-sky-500/20 text-[10px] font-extrabold uppercase tracking-wide transition-all cursor-pointer"
              title="Save Project (Ctrl+S)"
            >
              <Save size={11} />
              Save
            </button>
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
              onClick={() => setRightPanelOpen(!rightPanelOpen)}
              className={`p-1 rounded border border-slate-800 cursor-pointer flex items-center transition-all ${rightPanelOpen ? 'bg-sky-500/10 text-sky-400 border-sky-500/20' : 'bg-transparent text-slate-500 hover:bg-slate-800'}`}
              title="Toggle Module Outline sidepane"
            >
              <Layers size={13} />
            </button>
          </div>
        )}
      </div>

      {/* Main editor area */}
      <div className="flex-1 flex overflow-hidden">
        {activeFile ? (
          <div className="flex-1 relative h-full overflow-hidden">
            <Editor
              key={activeFile.path}
              height="100%"
              language={getLanguage(activeFile.name)}
              theme="vs-dark"
              value={content}
              onChange={(val) => {
                if (val !== undefined) {
                  logAudit('Stage 1: Monaco Editor', activeFile.path, val);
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
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500 gap-3">
            <FileCode size={40} className="text-slate-700" />
            <h3 className="text-slate-400 font-bold text-sm">
              {Object.keys(project.files).length === 0 ? "No HDL files" : "No Active File"}
            </h3>
            <p className="text-xs max-w-xs text-slate-600 leading-relaxed">
              {Object.keys(project.files).length === 0 ? "Create a file to begin." : "Select a file from the project tree to begin writing Verilog or editing physical pin constraints."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
