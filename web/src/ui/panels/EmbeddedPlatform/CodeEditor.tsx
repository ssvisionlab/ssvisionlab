import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Search, 
  Undo, 
  Redo, 
  FileCode,
  Hash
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

  // Syntax highlighting for Embedded C, headers, and JSON using a single-pass tokenizer
  // so earlier token styles are never re-matched by later patterns.
  const highlightCode = (code: string, type: string): React.ReactNode => {
    if (!code) return <span className="text-slate-500">// Select or write code...</span>;

    if (type === 'json') {
      const jsonTokenRegex = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|\b(-?\d+(?:\.\d+)?)\b/g;
      const nodes: React.ReactNode[] = [];
      let lastIndex = 0;
      let match: RegExpExecArray | null;
      let key = 0;

      while ((match = jsonTokenRegex.exec(code)) !== null) {
        if (match.index > lastIndex) {
          nodes.push(code.slice(lastIndex, match.index));
        }
        const [full, str, colon, literal, num] = match;
        if (str !== undefined) {
          nodes.push(
            <span key={key++} className={colon ? 'text-sky-300' : 'text-teal-300'}>
              {str}
            </span>
          );
          if (colon) nodes.push(colon);
        } else if (literal !== undefined) {
          nodes.push(
            <span key={key++} className="text-amber-400 font-semibold">
              {full}
            </span>
          );
        } else if (num !== undefined) {
          nodes.push(
            <span key={key++} className="text-rose-400">
              {full}
            </span>
          );
        }
        lastIndex = jsonTokenRegex.lastIndex;
      }

      if (lastIndex < code.length) {
        nodes.push(code.slice(lastIndex));
      }
      return nodes;
    }

    const cTokenRegex = new RegExp(
      [
        '(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)', // 1: comments
        '("(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])*\')', // 2: strings & chars
        '(#[ \\t]*(?:include|define|ifndef|ifdef|endif|if|elif|else|pragma)\\b)', // 3: preprocessor
        '\\b(0x[0-9a-fA-F]+|\\d+(?:\\.\\d+)?[uUlLfF]*)\\b', // 4: numbers
        '\\b(int|float|double|char|void|short|long|unsigned|signed|struct|union|enum|typedef|sizeof|if|else|while|do|for|switch|case|default|break|continue|return|volatile|register|static|extern|const|inline|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|bool|true|false)\\b', // 5: keywords
        '\\b(printf|scanf|malloc|free|memset|memcpy|delay_ms|gpio_init|gpio_write|serial_init|sys_clock_init)\\b', // 6: std functions
      ].join('|'),
      'g'
    );

    const nodes: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let key = 0;

    while ((match = cTokenRegex.exec(code)) !== null) {
      if (match.index > lastIndex) {
        nodes.push(code.slice(lastIndex, match.index));
      }
      const text = match[0];
      if (match[1] !== undefined) {
        nodes.push(
          <span key={key++} className="text-slate-500 italic">
            {text}
          </span>
        );
      } else if (match[2] !== undefined) {
        nodes.push(
          <span key={key++} className="text-teal-300">
            {text}
          </span>
        );
      } else if (match[3] !== undefined) {
        nodes.push(
          <span key={key++} className="text-rose-400 font-medium">
            {text}
          </span>
        );
      } else if (match[4] !== undefined) {
        nodes.push(
          <span key={key++} className="text-rose-400">
            {text}
          </span>
        );
      } else if (match[5] !== undefined) {
        nodes.push(
          <span key={key++} className="text-amber-400 font-bold">
            {text}
          </span>
        );
      } else if (match[6] !== undefined) {
        nodes.push(
          <span key={key++} className="text-sky-300">
            {text}
          </span>
        );
      }
      lastIndex = cTokenRegex.lastIndex;
    }

    if (lastIndex < code.length) {
      nodes.push(code.slice(lastIndex));
    }

    return nodes;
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
    <div className="flex-1 flex flex-col bg-[#03060d] relative overflow-hidden h-full min-w-0" id="embedded-code-editor">
      {/* Editor Tab bar */}
      <div className="h-10 sm:h-9 bg-[#010307] border-b border-slate-800 flex items-center justify-between px-1.5 gap-1.5 shrink-0 select-none">
        <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto scrollbar-none h-full">
          {project.openFilePaths.filter((path, idx) => project.openFilePaths.indexOf(path) === idx).map(path => {
            const file = project.files[path];
            if (!file) return null;
            const isActive = project.activeFilePath === path;

            return (
              <div
                key={path}
                id={`editor-tab-${file.name}`}
                className={`h-full px-2.5 sm:px-3 flex items-center gap-1.5 border-r border-slate-800/80 cursor-pointer text-xs whitespace-nowrap shrink-0 transition-colors ${isActive ? 'bg-[#03060d] text-amber-400 border-t-2 border-t-amber-500 font-semibold' : 'text-slate-500 hover:text-slate-300 hover:bg-slate-900/40'}`}
                onClick={() => onSelectFile(path)}
              >
                <FileCode size={13} className={isActive ? 'text-amber-400 shrink-0' : 'text-slate-500 shrink-0'} />
                <span className="flex items-center gap-1">
                  {file.name}
                  {file.isDirty && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" title="Modified" />
                  )}
                </span>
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

        {/* Icon Action Bar */}
        {activeFile && (
          <div className="flex items-center gap-0.5 text-slate-400 shrink-0">
            <button
              onClick={() => { setSearchOpen(!searchOpen); setShowGoToLine(false); }}
              id="btn-editor-search"
              className={`w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer ${searchOpen ? 'bg-slate-800 text-amber-400' : ''}`}
              title="Find & replace"
              aria-label="Find and replace"
            >
              <Search size={14} />
            </button>
            <button
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              id="btn-editor-undo"
              className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 border-none bg-transparent cursor-pointer"
              title="Undo"
              aria-label="Undo"
            >
              <Undo size={14} />
            </button>
            <button
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              id="btn-editor-redo"
              className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 border-none bg-transparent cursor-pointer"
              title="Redo"
              aria-label="Redo"
            >
              <Redo size={14} />
            </button>
            <button
              onClick={() => { setShowGoToLine(!showGoToLine); setSearchOpen(false); }}
              id="btn-editor-gotoline"
              className={`w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer ${showGoToLine ? 'bg-slate-800 text-amber-400' : ''}`}
              title="Go to line"
              aria-label="Go to line"
            >
              <Hash size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Search Overlay */}
      {searchOpen && (
        <div className="absolute top-11 right-2 bg-[#090e18] border border-slate-800 rounded-lg p-2.5 shadow-2xl z-20 flex flex-col gap-2 w-64 max-w-[calc(100%-1rem)] select-none" id="search-box">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Find</span>
            <button onClick={() => setSearchOpen(false)} aria-label="Close find" className="p-0.5 text-slate-500 hover:text-white bg-transparent border-none cursor-pointer"><X size={13} /></button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              id="search-input"
              placeholder="Find..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 px-2 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-amber-500"
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
            />
            <button onClick={handleSearch} aria-label="Find next" className="px-2.5 bg-amber-600 hover:bg-amber-500 rounded text-white text-xs border-none cursor-pointer"><Search size={13} /></button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              id="replace-input"
              placeholder="Replace..."
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              className="flex-1 px-2 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-amber-500"
            />
            <button onClick={handleReplace} className="px-2.5 bg-emerald-600 hover:bg-emerald-500 rounded text-white text-xs font-semibold border-none cursor-pointer">All</button>
          </div>
        </div>
      )}

      {showGoToLine && (
        <div className="absolute top-11 right-2 bg-[#090e18] border border-slate-800 rounded-lg p-2.5 shadow-2xl z-20 flex flex-col gap-1.5 w-48 max-w-[calc(100%-1rem)] select-none" id="gotoline-box">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Line</span>
            <button onClick={() => setShowGoToLine(false)} aria-label="Close go to line" className="p-0.5 text-slate-500 hover:text-white bg-transparent border-none cursor-pointer"><X size={13} /></button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              id="gotoline-input"
              placeholder="#"
              value={targetLine}
              onChange={(e) => setTargetLine(e.target.value)}
              className="flex-1 px-2 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-amber-500 font-mono"
              onKeyDown={(e) => { if (e.key === 'Enter') handleGoToLine(); }}
              autoFocus
            />
            <button onClick={handleGoToLine} className="px-3 bg-amber-600 hover:bg-amber-500 rounded text-white text-xs font-bold border-none cursor-pointer">Go</button>
          </div>
        </div>
      )}

      {/* Editor Main Content */}
      {activeFile ? (
        <div className="flex-1 flex overflow-hidden relative font-mono text-[13px] leading-[18px] min-h-0">
          {/* Gutter */}
          <div className="w-10 sm:w-12 bg-[#010307]/30 text-slate-600 select-none text-right pr-2.5 sm:pr-3.5 pt-4 border-r border-slate-800/40 shrink-0 h-full overflow-hidden tabular-nums">
            {Array.from({ length: lineCount }).map((_, i) => (
              <div key={i} className="h-[18px] text-[11px] font-mono leading-[18px] select-none">{i + 1}</div>
            ))}
          </div>

          {/* Textarea & Highlighter overlay */}
          <div className="flex-1 relative h-full overflow-hidden min-w-0">
            <pre
              ref={highlighterRef}
              className="absolute inset-0 p-4 m-0 pointer-events-none text-[#cccccc] font-mono overflow-auto scrollbar-none select-none z-0 leading-[18px] bg-transparent"
              aria-hidden="true"
            >
              {highlightCode(content, activeFile.language)}
            </pre>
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
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-500 gap-2 select-none">
          <FileCode size={36} strokeWidth={1.25} className="text-slate-700" />
          <span className="text-slate-400 font-semibold text-xs">Pick a file</span>
        </div>
      )}
    </div>
  );
};
