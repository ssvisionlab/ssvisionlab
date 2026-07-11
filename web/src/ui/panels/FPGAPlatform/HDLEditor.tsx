import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Search, 
  Undo, 
  Redo, 
  Sparkles,
  FileCode
} from 'lucide-react';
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

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [showGoToLine, setShowGoToLine] = useState(false);
  const [targetLine, setTargetLine] = useState('');

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const highlighterRef = useRef<HTMLPreElement>(null);

  // Synchronize scrolling between textarea and highlighter div
  const handleScroll = () => {
    if (textareaRef.current && highlighterRef.current) {
      highlighterRef.current.scrollTop = textareaRef.current.scrollTop;
      highlighterRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  // Syntax highlighting for Verilog and constraints
  const highlightCode = (code: string, type: string) => {
    if (!code) return <span className="text-slate-500">// Select or write HDL code...</span>;

    const escaped = code
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    if (type === 'xdc' || type === 'pcf') {
      // Highlight constraints format
      return (
        <span
          dangerouslySetInnerHTML={{
            __html: escaped
              .replace(/(#[^\n]*)/g, '<span class="text-slate-500">$1</span>') // Comments
              .replace(/(set_property|create_clock)/g, '<span class="text-sky-400 font-bold">$1</span>') // Commands
              .replace(/(-dict|-add|-name|-period|-waveform)/g, '<span class="text-amber-400">$1</span>') // Options
              .replace(/(\[get_ports\s+[\w[\]{}*]+\])/g, '<span class="text-emerald-400">$1</span>') // Port query
          }}
        />
      );
    }

    // Default: Verilog & SystemVerilog highlighting
    const keywords = [
      'module', 'endmodule', 'input', 'output', 'inout', 'wire', 'reg', 'assign',
      'always', 'initial', 'begin', 'end', 'if', 'else', 'case', 'endcase', 'default',
      'parameter', 'localparam', 'timescale', 'include', 'define', 'ifdef', 'endif',
      'integer', 'genvar', 'generate', 'endgenerate', 'posedge', 'negedge', 'or'
    ];

    const systemFunctions = [
      '\\$display', '\\$monitor', '\\$finish', '\\$write', '\\$stop', '\\$time', '\\$random'
    ];

    const keywordRegex = new RegExp(`\\b(${keywords.join('|')})\\b`, 'g');
    const systemRegex = new RegExp(`(${systemFunctions.join('|')})\\b`, 'g');

    let highlighted = escaped
      .replace(/(\/\/[^\n]*)/g, '###COMMENT###$1###ENDCOMMENT###') // Comments line
      .replace(/(\/\*[\s\S]*?\*\/)/g, '###COMMENT###$1###ENDCOMMENT###') // Multiline comments
      .replace(/("[^"\\]*(?:\\.[^"\\]*)*")/g, '<span class="text-emerald-300">$1</span>') // Strings
      .replace(/\b(\d+'b[01x_]+|\d+'h[0-9a-fA-F_]+|\d+'d[0-9_]+|\b\d+)\b/g, '<span class="text-rose-400">$1</span>'); // Numbers

    // Reapply keywords on non-comment sections
    highlighted = highlighted.replace(keywordRegex, '<span class="text-sky-400 font-bold">$1</span>');
    highlighted = highlighted.replace(systemRegex, '<span class="text-amber-300 font-medium">$1</span>');

    // Replace comment placeholders
    highlighted = highlighted
      .replace(/###COMMENT###([\s\S]*?)###ENDCOMMENT###/g, (_, p1) => {
        // Strip other HTML inside comment to keep it clean
        const cleanComment = p1.replace(/<[^>]*>/g, '');
        return `<span class="text-slate-500 italic">${cleanComment}</span>`;
      });

    return <span dangerouslySetInnerHTML={{ __html: highlighted }} />;
  };

  // Keyboard support: Tab key inserts 4 spaces, parentheses matching, Enter key indentation
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = textareaRef.current;
    if (!el) return;

    // Undo: Ctrl+Z
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
      e.preventDefault();
      handleUndo();
      return;
    }
    // Redo: Ctrl+Y
    if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
      e.preventDefault();
      handleRedo();
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const spaces = '    ';
      const newValue = content.substring(0, start) + spaces + content.substring(end);
      
      saveHistoryState(newValue);
      onUpdateFile(project.activeFilePath!, newValue);

      // Re-position cursor
      setTimeout(() => {
        el.selectionStart = el.selectionEnd = start + 4;
      }, 0);
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const start = el.selectionStart;
      const end = el.selectionEnd;

      // Find the start of the current line to measure active indentation
      const beforeCursor = content.substring(0, start);
      const lines = beforeCursor.split('\n');
      const currentLine = lines[lines.length - 1];
      const matchWhitespace = currentLine.match(/^\s*/);
      let indent = matchWhitespace ? matchWhitespace[0] : '';

      // Auto indent +1 tab after begin, module, case, generate
      const lastWord = currentLine.trim();
      const indentIncreaseWords = ['begin', 'case', 'generate', 'module', 'initial', 'always'];
      const shouldIncreaseIndent = indentIncreaseWords.some(w => lastWord.endsWith(w) || lastWord.startsWith(w));

      if (shouldIncreaseIndent && !lastWord.endsWith('endmodule') && !lastWord.endsWith('end')) {
        indent += '    ';
      }

      const newValue = beforeCursor + '\n' + indent + content.substring(end);
      saveHistoryState(newValue);
      onUpdateFile(project.activeFilePath!, newValue);

      setTimeout(() => {
        el.selectionStart = el.selectionEnd = start + 1 + indent.length;
      }, 0);
    }

    // Auto brackets/brackets matching
    const pairs: Record<string, string> = {
      '(': ')',
      '[': ']',
      '{': '}',
      '"': '"',
      "'": "'"
    };
    if (pairs[e.key]) {
      e.preventDefault();
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const closing = pairs[e.key];
      const newValue = content.substring(0, start) + e.key + closing + content.substring(end);

      saveHistoryState(newValue);
      onUpdateFile(project.activeFilePath!, newValue);

      setTimeout(() => {
        el.selectionStart = el.selectionEnd = start + 1;
      }, 0);
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    saveHistoryState(val);
    onUpdateFile(project.activeFilePath!, val);
  };

  const saveHistoryState = (val: string) => {
    if (undoStack.length === 0 || undoStack[undoStack.length - 1] !== val) {
      setUndoStack(prev => [...prev.slice(-30), content]); // limit stack size
      setRedoStack([]);
    }
  };

  const handleUndo = () => {
    if (undoStack.length > 0) {
      const prev = undoStack[undoStack.length - 1];
      setRedoStack(r => [...r, content]);
      setUndoStack(u => u.slice(0, -1));
      onUpdateFile(project.activeFilePath!, prev);
    }
  };

  const handleRedo = () => {
    if (redoStack.length > 0) {
      const next = redoStack[redoStack.length - 1];
      setUndoStack(u => [...u, content]);
      setRedoStack(r => r.slice(0, -1));
      onUpdateFile(project.activeFilePath!, next);
    }
  };

  const handleSearch = () => {
    if (!searchQuery) return;
    const index = content.toLowerCase().indexOf(searchQuery.toLowerCase());
    if (index !== -1 && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.selectionStart = index;
      textareaRef.current.selectionEnd = index + searchQuery.length;
      
      // Calculate scroll positioning
      const lineCount = content.substring(0, index).split('\n').length;
      textareaRef.current.scrollTop = (lineCount - 5) * 18;
    }
  };

  const handleReplace = () => {
    if (!searchQuery || !activeFile) return;
    const regex = new RegExp(searchQuery.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'), 'g');
    const replaced = content.replace(regex, replaceQuery);
    saveHistoryState(replaced);
    onUpdateFile(activeFile.path, replaced);
  };

  const handleGoToLine = () => {
    const lineNum = parseInt(targetLine, 10);
    if (isNaN(lineNum) || !textareaRef.current) return;
    const lines = content.split('\n');
    if (lineNum > 0 && lineNum <= lines.length) {
      let charIndex = 0;
      for (let i = 0; i < lineNum - 1; i++) {
        charIndex += lines[i].length + 1; // +1 for the newline char
      }
      textareaRef.current.focus();
      textareaRef.current.selectionStart = charIndex;
      textareaRef.current.selectionEnd = charIndex;
      textareaRef.current.scrollTop = (lineNum - 5) * 18;
      setShowGoToLine(false);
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

  // Re-sync scroll on tab change or content updates
  useEffect(() => {
    handleScroll();
  }, [content]);

  const lineCount = content.split('\n').length;

  return (
    <div className="flex-1 flex flex-col bg-[#080c14] relative overflow-hidden h-full">
      {/* Tab bar */}
      <div className="h-9 bg-[#04060a] border-b border-slate-800 flex items-center justify-between px-2 shrink-0 select-none">
        <div className="flex items-center gap-1 overflow-x-auto max-w-[80%] scrollbar-none h-full">
          {project.openFilePaths.map(path => {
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
              onClick={() => setSearchOpen(!searchOpen)} 
              className={`p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer ${searchOpen ? 'bg-slate-800 text-sky-400' : ''}`}
              title="Search and Replace (Ctrl+F)"
            >
              <Search size={14} />
            </button>
            <button 
              onClick={handleUndo} 
              disabled={undoStack.length === 0}
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 border-none bg-transparent cursor-pointer"
              title="Undo"
            >
              <Undo size={14} />
            </button>
            <button 
              onClick={handleRedo} 
              disabled={redoStack.length === 0}
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 border-none bg-transparent cursor-pointer"
              title="Redo"
            >
              <Redo size={14} />
            </button>
            <button 
              onClick={() => setShowGoToLine(!showGoToLine)} 
              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[10px] rounded border border-slate-700 cursor-pointer"
              title="Jump to specific line"
            >
              Go To Line
            </button>
          </div>
        )}
      </div>

      {/* Floating Dialogs */}
      {searchOpen && (
        <div className="absolute top-10 right-4 bg-[#0a0f1d] border border-slate-800 rounded-lg p-2.5 shadow-2xl z-20 flex flex-col gap-2 w-64 select-none animate-fadeIn">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 mb-1">
            <span className="text-[10px] uppercase font-black text-slate-400 tracking-wider">Search & Replace</span>
            <button onClick={() => setSearchOpen(false)} className="text-slate-500 hover:text-white bg-transparent border-none cursor-pointer"><X size={11} /></button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="Find..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-sky-500"
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
            />
            <button onClick={handleSearch} className="px-2 bg-sky-600 hover:bg-sky-500 rounded text-white text-xs border-none cursor-pointer"><Search size={12} /></button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="Replace with..."
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              className="flex-1 px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-sky-500"
            />
            <button onClick={handleReplace} className="px-2 bg-emerald-600 hover:bg-emerald-500 rounded text-white text-xs border-none cursor-pointer">Replace</button>
          </div>
        </div>
      )}

      {showGoToLine && (
        <div className="absolute top-10 right-4 bg-[#0a0f1d] border border-slate-800 rounded-lg p-2.5 shadow-2xl z-20 flex flex-col gap-1.5 w-48 select-none animate-fadeIn">
          <span className="text-[10px] uppercase font-black text-slate-400 tracking-wider">Go To Line</span>
          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="Line number..."
              value={targetLine}
              onChange={(e) => setTargetLine(e.target.value)}
              className="flex-1 px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-sky-500"
              onKeyDown={(e) => { if (e.key === 'Enter') handleGoToLine(); }}
              autoFocus
            />
            <button onClick={handleGoToLine} className="px-3 bg-sky-600 hover:bg-sky-500 rounded text-white text-xs font-bold border-none cursor-pointer">Go</button>
          </div>
        </div>
      )}

      {/* Editor Body */}
      {activeFile ? (
        <div className="flex-1 flex overflow-hidden relative font-mono text-[13px] leading-[18px]">
          {/* Gutter with line numbers */}
          <div className="w-12 bg-[#04060a]/30 text-slate-600 select-none text-right pr-3.5 pt-4 border-r border-slate-800/40 select-none shrink-0 h-full overflow-hidden">
            {Array.from({ length: lineCount }).map((_, i) => (
              <div key={i} className="h-[18px] text-[11px] font-mono leading-[18px] select-none">{i + 1}</div>
            ))}
          </div>

          {/* Interactive Code Container */}
          <div className="flex-1 relative h-full overflow-hidden">
            {/* Syntax Highlighted Overlay */}
            <pre
              ref={highlighterRef}
              className="absolute inset-0 p-4 m-0 pointer-events-none text-[#cccccc] font-mono overflow-auto scrollbar-none select-none z-0 leading-[18px] bg-transparent"
              aria-hidden="true"
            >
              {highlightCode(content, activeFile.language)}
            </pre>

            {/* Editing Textarea overlay */}
            <textarea
              ref={textareaRef}
              value={content}
              onChange={handleTextareaChange}
              onScroll={handleScroll}
              onKeyDown={handleKeyDown}
              className="absolute inset-0 p-4 m-0 w-full h-full bg-transparent border-none outline-none font-mono text-transparent caret-sky-400 select-text resize-none z-10 leading-[18px] overflow-auto focus:ring-0 scrollbar-thin whitespace-pre"
              spellCheck="false"
              autoFocus
            />
          </div>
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
