import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Search, 
  Undo, 
  Redo, 
  FileCode
} from 'lucide-react';
import { EmbeddedProject } from './types';

interface CodeEditorProps {
  project: EmbeddedProject;
  onUpdateFile: (path: string, content: string) => void;
  onCloseFile: (path: string) => void;
  onSelectFile: (path: string) => void;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  project,
  onUpdateFile,
  onCloseFile,
  onSelectFile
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

  // Syntax highlighting for Embedded C and headers
  const highlightCode = (code: string, type: string) => {
    if (!code) return <span className="text-slate-500">// Select or write code...</span>;

    const escaped = code
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    if (type === 'json') {
      return (
        <span
          dangerouslySetInnerHTML={{
            __html: escaped
              .replace(/("[^"\\]*(?:\\.[^"\\]*)*")/g, '<span class="text-teal-400">$1</span>') // keys / values
              .replace(/\b(\d+)\b/g, '<span class="text-rose-400">$1</span>') // numbers
          }}
        />
      );
    }

    // Default: C & C++ highlighting
    const keywords = [
      'int', 'float', 'double', 'char', 'void', 'short', 'long', 'unsigned', 'signed',
      'struct', 'union', 'enum', 'typedef', 'sizeof', 'if', 'else', 'while', 'do', 'for',
      'switch', 'case', 'default', 'break', 'continue', 'return', 'volatile', 'register',
      'static', 'extern', 'const', 'inline'
    ];

    const preprocessors = [
      '#include', '#define', '#ifndef', '#define', '#endif', '#ifdef', '#if', '#elif', '#else'
    ];

    const standardFunctions = [
      'printf', 'scanf', 'malloc', 'free', 'memset', 'memcpy', 'delay_ms', 'gpio_init', 
      'gpio_write', 'serial_init', 'sys_clock_init'
    ];

    const keywordRegex = new RegExp(`\\b(${keywords.join('|')})\\b`, 'g');
    const preprocessorRegex = new RegExp(`(${preprocessors.join('|')})\\b`, 'g');
    const funcRegex = new RegExp(`\\b(${standardFunctions.join('|')})\\b`, 'g');

    let highlighted = escaped
      .replace(/(\/\/[^\n]*)/g, '###COMMENT###$1###ENDCOMMENT###') // Line comments
      .replace(/(\/\*[\s\S]*?\*\/)/g, '###COMMENT###$1###ENDCOMMENT###') // Block comments
      .replace(/("[^"\\]*(?:\\.[^"\\]*)*")/g, '<span class="text-teal-300">$1</span>') // Double quoted string
      .replace(/('[^'\\]*(?:\\.[^'\\]*)*')/g, '<span class="text-teal-300">$1</span>') // Single quoted char
      .replace(/\b(0x[0-9a-fA-F]+|\d+)\b/g, '<span class="text-rose-400">$1</span>'); // Numbers (dec, hex)

    // Reapply keywords on non-comment sections
    highlighted = highlighted.replace(keywordRegex, '<span class="text-amber-400 font-bold">$1</span>');
    highlighted = highlighted.replace(preprocessorRegex, '<span class="text-rose-400 font-medium">$1</span>');
    highlighted = highlighted.replace(funcRegex, '<span class="text-sky-300">$1</span>');

    // Replace comment placeholders
    highlighted = highlighted
      .replace(/###COMMENT###([\s\S]*?)###ENDCOMMENT###/g, (_, p1) => {
        const cleanComment = p1.replace(/<[^>]*>/g, '');
        return `<span class="text-slate-500 italic">${cleanComment}</span>`;
      });

    return <span dangerouslySetInnerHTML={{ __html: highlighted }} />;
  };

  // Keyboard support: Tab key inserts 4 spaces, bracket/quote matching, Enter key indentation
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
    // Comment Toggle: Ctrl+/ or Cmd+/
    if ((e.ctrlKey || e.metaKey) && e.key === '/') {
      e.preventDefault();
      const start = el.selectionStart;
      const end = el.selectionEnd;
      
      const beforeCursor = content.substring(0, start);
      const afterCursor = content.substring(end);
      const selectedText = content.substring(start, end);
      
      if (start !== end) {
        const lines = selectedText.split('\n');
        const allCommented = lines.every(line => line.trim().startsWith('//') || line.trim() === '');
        
        const toggledLines = lines.map(line => {
          if (line.trim() === '') return line;
          if (allCommented) {
            return line.replace(/^(\s*)\/\/ ?/, '$1');
          } else {
            return line.startsWith('//') ? line : `// ${line}`;
          }
        });
        
        const newValue = beforeCursor + toggledLines.join('\n') + afterCursor;
        saveHistoryState(newValue);
        onUpdateFile(project.activeFilePath!, newValue);
        
        setTimeout(() => {
          el.selectionStart = start;
          el.selectionEnd = start + toggledLines.join('\n').length;
        }, 0);
      } else {
        const linesBefore = beforeCursor.split('\n');
        const currentLineIdx = linesBefore.length - 1;
        const linesAll = content.split('\n');
        const currentLine = linesAll[currentLineIdx];
        
        let newCurrentLine;
        if (currentLine.trim().startsWith('//')) {
          newCurrentLine = currentLine.replace(/^(\s*)\/\/ ?/, '$1');
        } else {
          newCurrentLine = `// ${currentLine}`;
        }
        
        linesAll[currentLineIdx] = newCurrentLine;
        const newValue = linesAll.join('\n');
        saveHistoryState(newValue);
        onUpdateFile(project.activeFilePath!, newValue);
        
        const diff = newCurrentLine.length - currentLine.length;
        setTimeout(() => {
          el.selectionStart = el.selectionEnd = Math.max(0, start + diff);
        }, 0);
      }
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

      setTimeout(() => {
        el.selectionStart = el.selectionEnd = start + 4;
      }, 0);
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const start = el.selectionStart;
      const end = el.selectionEnd;

      // Find the start of current line to measure indentation
      const beforeCursor = content.substring(0, start);
      const lines = beforeCursor.split('\n');
      const currentLine = lines[lines.length - 1];
      const matchWhitespace = currentLine.match(/^\s*/);
      let indent = matchWhitespace ? matchWhitespace[0] : '';

      // Auto indent +1 tab after opening brace
      const lastChar = currentLine.trim().slice(-1);
      if (lastChar === '{') {
        indent += '    ';
      }

      const newValue = beforeCursor + '\n' + indent + content.substring(end);
      saveHistoryState(newValue);
      onUpdateFile(project.activeFilePath!, newValue);

      setTimeout(() => {
        el.selectionStart = el.selectionEnd = start + 1 + indent.length;
      }, 0);
    }

    // Auto-brackets and quotes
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
      setUndoStack(prev => [...prev.slice(-30), content]);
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
        charIndex += lines[i].length + 1;
      }
      textareaRef.current.focus();
      textareaRef.current.selectionStart = charIndex;
      textareaRef.current.selectionEnd = charIndex;
      textareaRef.current.scrollTop = (lineNum - 5) * 18;
      setShowGoToLine(false);
    }
  };

  useEffect(() => {
    handleScroll();
  }, [content]);

  const lineCount = content.split('\n').length;

  return (
    <div className="flex-1 flex flex-col bg-[#03060d] relative overflow-hidden h-full" id="embedded-code-editor">
      {/* Editor Tab bar */}
      <div className="h-9 bg-[#010307] border-b border-slate-800 flex items-center justify-between px-2 shrink-0 select-none">
        <div className="flex items-center gap-1 overflow-x-auto max-w-[80%] scrollbar-none h-full">
          {project.openFilePaths.filter((path, idx) => project.openFilePaths.indexOf(path) === idx).map(path => {
            const file = project.files[path];
            if (!file) return null;
            const isActive = project.activeFilePath === path;

            return (
              <div
                key={path}
                id={`editor-tab-${file.name}`}
                className={`h-full px-3 flex items-center gap-2 border-r border-slate-800/80 cursor-pointer text-xs font-semibold transition-all ${isActive ? 'bg-[#03060d] text-amber-400 border-t-2 border-t-amber-500 font-bold' : 'text-slate-500 hover:text-slate-300 hover:bg-slate-900/40'}`}
                onClick={() => onSelectFile(path)}
              >
                <FileCode size={12} className={isActive ? 'text-amber-400' : 'text-slate-500'} />
                <span className="flex items-center gap-1">
                  {file.name}
                  {file.isDirty && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0" title="Modified/Dirty" />
                  )}
                </span>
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
            <button 
              onClick={() => setSearchOpen(!searchOpen)} 
              id="btn-editor-search"
              className={`p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer ${searchOpen ? 'bg-slate-800 text-amber-400' : ''}`}
              title="Search and Replace"
            >
              <Search size={14} />
            </button>
            <button 
              onClick={handleUndo} 
              disabled={undoStack.length === 0}
              id="btn-editor-undo"
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 border-none bg-transparent cursor-pointer"
              title="Undo"
            >
              <Undo size={14} />
            </button>
            <button 
              onClick={handleRedo} 
              disabled={redoStack.length === 0}
              id="btn-editor-redo"
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 border-none bg-transparent cursor-pointer"
              title="Redo"
            >
              <Redo size={14} />
            </button>
            <button 
              onClick={() => setShowGoToLine(!showGoToLine)} 
              id="btn-editor-gotoline"
              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[10px] rounded border border-slate-700 cursor-pointer"
              title="Jump to line"
            >
              Go To Line
            </button>
          </div>
        )}
      </div>

      {/* Search Overlay */}
      {searchOpen && (
        <div className="absolute top-10 right-4 bg-[#090e18] border border-slate-800 rounded-lg p-2.5 shadow-2xl z-20 flex flex-col gap-2 w-64 select-none" id="search-box">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 mb-1">
            <span className="text-[10px] uppercase font-black text-slate-400 tracking-wider">Search & Replace</span>
            <button onClick={() => setSearchOpen(false)} className="text-slate-500 hover:text-white bg-transparent border-none cursor-pointer"><X size={11} /></button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              id="search-input"
              placeholder="Find..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-amber-500"
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
            />
            <button onClick={handleSearch} className="px-2 bg-amber-600 hover:bg-amber-500 rounded text-white text-xs border-none cursor-pointer"><Search size={12} /></button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              id="replace-input"
              placeholder="Replace with..."
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              className="flex-1 px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-amber-500"
            />
            <button onClick={handleReplace} className="px-2 bg-emerald-600 hover:bg-emerald-500 rounded text-white text-xs border-none cursor-pointer">Replace</button>
          </div>
        </div>
      )}

      {showGoToLine && (
        <div className="absolute top-10 right-4 bg-[#090e18] border border-slate-800 rounded-lg p-2.5 shadow-2xl z-20 flex flex-col gap-1.5 w-48 select-none" id="gotoline-box">
          <span className="text-[10px] uppercase font-black text-slate-400 tracking-wider">Go To Line</span>
          <div className="flex gap-1.5">
            <input
              type="text"
              id="gotoline-input"
              placeholder="Line..."
              value={targetLine}
              onChange={(e) => setTargetLine(e.target.value)}
              className="flex-1 px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-amber-500"
              onKeyDown={(e) => { if (e.key === 'Enter') handleGoToLine(); }}
              autoFocus
            />
            <button onClick={handleGoToLine} className="px-3 bg-amber-600 hover:bg-amber-500 rounded text-white text-xs font-bold border-none cursor-pointer">Go</button>
          </div>
        </div>
      )}

      {/* Editor Main Content */}
      {activeFile ? (
        <div className="flex-1 flex overflow-hidden relative font-mono text-[13px] leading-[18px]">
          {/* Gutter */}
          <div className="w-12 bg-[#010307]/30 text-slate-600 select-none text-right pr-3.5 pt-4 border-r border-slate-800/40 shrink-0 h-full overflow-hidden">
            {Array.from({ length: lineCount }).map((_, i) => (
              <div key={i} className="h-[18px] text-[11px] font-mono leading-[18px] select-none">{i + 1}</div>
            ))}
          </div>

          {/* Textarea & Highlighter overlay */}
          <div className="flex-1 relative h-full overflow-hidden">
            {/* Highlighter overlay */}
            <pre
              ref={highlighterRef}
              className="absolute inset-0 p-4 m-0 pointer-events-none text-[#cccccc] font-mono overflow-auto scrollbar-none select-none z-0 leading-[18px] bg-transparent"
              aria-hidden="true"
            >
              {highlightCode(content, activeFile.language)}
            </pre>

            {/* Input layer */}
            <textarea
              ref={textareaRef}
              value={content}
              onChange={handleTextareaChange}
              onScroll={handleScroll}
              onKeyDown={handleKeyDown}
              id="embedded-textarea"
              className="absolute inset-0 p-4 m-0 w-full h-full bg-transparent border-none outline-none font-mono text-transparent caret-amber-400 select-text resize-none z-10 leading-[18px] overflow-auto focus:ring-0 scrollbar-thin whitespace-pre"
              spellCheck="false"
              autoFocus
            />
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500 gap-3 select-none">
          <FileCode size={40} className="text-slate-700" />
          <h3 className="text-slate-400 font-bold text-sm">No Active File</h3>
          <p className="text-xs max-w-xs text-slate-600 leading-relaxed">
            Select an Embedded C or header file from the project directory tree to start writing code.
          </p>
        </div>
      )}
    </div>
  );
};
