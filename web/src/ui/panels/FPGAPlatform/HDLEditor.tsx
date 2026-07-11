import React, { useRef } from 'react';
import { 
  X, 
  Search, 
  Sparkles,
  FileCode
} from 'lucide-react';
import Editor, { Monaco } from '@monaco-editor/react';
import { FPGAProject } from './types';

interface HDLEditorProps {
  project: FPGAProject;
  onUpdateFile: (path: string, content: string) => void;
  onCloseFile: (path: string) => void;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string, content: string, isTestbench?: boolean) => void;
}

export const HDLEditor: React.FC<HDLEditorProps> = ({
  project,
  onUpdateFile,
  onCloseFile,
  onSelectFile,
  onCreateFile
}) => {
  const activeFile = project.activeFilePath ? project.files[project.activeFilePath] : null;
  const content = activeFile ? activeFile.content : '';

  const editorRef = useRef<any>(null);

  const getLanguage = (fileName: string) => {
    if (fileName.endsWith('.v') || fileName.endsWith('.sv')) return 'verilog';
    if (fileName.endsWith('.xdc')) return 'tcl';
    if (fileName.endsWith('.json')) return 'json';
    return 'plaintext';
  };

  const handleEditorDidMount = (editor: any, monaco: Monaco) => {
    editorRef.current = editor;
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

    // Simple parsing of input/output ports
    const inputs: string[] = [];
    const outputs: string[] = [];
    
    // Parse ports using regex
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

  return (
    <div className="flex-1 flex flex-col bg-[#080c14] relative overflow-hidden h-full">
      {/* Tab bar */}
      <div className="h-9 bg-[#04060a] border-b border-slate-800 flex items-center justify-between px-2 shrink-0 select-none">
        <div className="flex items-center gap-1 overflow-x-auto max-w-[80%] scrollbar-none h-full">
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
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-450 shrink-0" title="Unsaved edits" />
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
          <div className="flex items-center gap-2.5 text-slate-400 px-2 font-bold">
            {!activeFile.isTestbench && activeFile.name.endsWith('.v') && (
              <button
                onClick={generateTestbenchTemplate}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/10 border border-amber-400/20 text-amber-400 hover:bg-amber-500/20 text-[10px] font-extrabold uppercase tracking-wide transition-all cursor-pointer"
                title="Create a custom simulated testbench setup for this module"
              >
                <Sparkles size={11} className="animate-pulse" />
                Generate Testbench
              </button>
            )}
            <button 
              onClick={handleSearch} 
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer"
              title="Search and Replace (Ctrl+F)"
            >
              <Search size={14} />
            </button>
            <button 
              onClick={handleGoToLine} 
              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[10px] rounded border border-slate-700 cursor-pointer"
              title="Jump to specific line"
            >
              Go To Line
            </button>
          </div>
        )}
      </div>

      {/* Editor Body */}
      {activeFile ? (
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
              minimap: { enabled: false },
              lineNumbers: 'on',
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 4,
            }}
          />
        </div>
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
  );
};
