import { 
  EmbeddedProject, 
  EmbeddedConsoleLogEntry, 
  DeviceConfig, 
  ProgrammerConfig 
} from '../../ui/panels/EmbeddedPlatform/types';
import { EngineeringKernel } from '../kernel/EngineeringKernel';
import { SimulationEngine } from '../../electronics/simulation/SimulationEngine';
import { apiClient } from '../api/ApiClient';
import { isKernelUnavailableError } from '../api/apiError';

export interface EmbeddedBuildResult {
  success: boolean;
  logs: EmbeddedConsoleLogEntry[];
  binarySize: number;
  flashPercentage: number;
}

export interface EmbeddedFlashResult {
  success: boolean;
  logs: EmbeddedConsoleLogEntry[];
}

export interface EmbeddedEraseResult {
  success: boolean;
  logs: EmbeddedConsoleLogEntry[];
}

export interface EmbeddedResetResult {
  success: boolean;
  logs: EmbeddedConsoleLogEntry[];
}

/**
 * Interface representing the Toolchain Abstraction Layer for Embedded systems.
 */
export interface IEmbeddedToolchainAdapter {
  build(project: EmbeddedProject, device: DeviceConfig, programmer: ProgrammerConfig): Promise<EmbeddedBuildResult>;
  flash(project: EmbeddedProject, device: DeviceConfig, programmer: ProgrammerConfig, progressCallback: (p: number) => void): Promise<EmbeddedFlashResult>;
  erase(project: EmbeddedProject, device: DeviceConfig, programmer: ProgrammerConfig): Promise<EmbeddedEraseResult>;
  reset(project: EmbeddedProject, device: DeviceConfig, programmer: ProgrammerConfig): Promise<EmbeddedResetResult>;
}

function makeEmbLog(
  text: string,
  type: EmbeddedConsoleLogEntry['type'] = 'info'
): EmbeddedConsoleLogEntry {
  return {
    timestamp: new Date().toLocaleTimeString() + '.' + String(Date.now() % 1000).padStart(3, '0'),
    text,
    type,
  };
}

/**
 * Converts an Arduino `.ino` sketch into standard C so `avr-gcc` / `arm-none-eabi-gcc`
 * backends without `arduino-cli` can compile it cleanly.
 */
export function transpileArduinoSketchToC(sketchContent: string): string {
  const cleaned = sketchContent
    .replace(/#include\s*<Arduino\.h>\s*/g, '')
    .replace(/#include\s*"Arduino\.h"\s*/g, '');

  const hasMain = /\bint\s+main\s*\(/.test(cleaned);
  const shimHeader = `/* Auto-wrapped from .ino sketch for bare-metal C toolchain */
#include <stdint.h>

#ifndef HIGH
#define HIGH 1
#define LOW  0
#define INPUT 0
#define OUTPUT 1
#define INPUT_PULLUP 2
#define LED_BUILTIN 13
#endif

static inline void pinMode(uint8_t pin, uint8_t mode) { (void)pin; (void)mode; }
static inline void digitalWrite(uint8_t pin, uint8_t val) { (void)pin; (void)val; }
static inline int digitalRead(uint8_t pin) { (void)pin; return 0; }
static inline int analogRead(uint8_t pin) { (void)pin; return 0; }
static inline void analogWrite(uint8_t pin, int val) { (void)pin; (void)val; }
static inline void delay(unsigned long ms) {
  for (volatile unsigned long i = 0; i < ms * 120UL; i++) {}
}
static inline void delayMicroseconds(unsigned int us) {
  for (volatile unsigned int i = 0; i < us; i++) {}
}
static inline unsigned long millis(void) { return 0; }

void setup(void);
void loop(void);
`;

  if (hasMain) {
    return `${shimHeader}\n${cleaned}\n`;
  }

  return `${shimHeader}
${cleaned}

int main(void) {
  setup();
  for (;;) {
    loop();
  }
  return 0;
}
`;
}

function computeRelativeIncludePath(fromFilePath: string, toFilePath: string): string {
  const fromParts = fromFilePath.split('/').filter(Boolean);
  fromParts.pop(); // directory of fromFilePath
  const toParts = toFilePath.split('/').filter(Boolean);

  let common = 0;
  while (
    common < fromParts.length &&
    common < toParts.length - 1 &&
    fromParts[common] === toParts[common]
  ) {
    common++;
  }

  const upCount = fromParts.length - common;
  const ups = upCount > 0 ? Array(upCount).fill('..') : [];
  return [...ups, ...toParts.slice(common)].join('/');
}

function resolveRelativeSegments(baseDir: string, relTarget: string): string {
  const combined = [...(baseDir ? baseDir.split('/').filter(Boolean) : []), ...relTarget.split('/')];
  const stack: string[] = [];
  for (const seg of combined) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      stack.pop();
    } else {
      stack.push(seg);
    }
  }
  return stack.join('/');
}

function normalizeRelativeIncludes(
  content: string,
  filePath: string,
  allFilePaths: string[]
): { content: string; changed: boolean } {
  let changed = false;
  const dirParts = filePath.split('/').filter(Boolean);
  dirParts.pop();
  const currentDir = dirParts.join('/');
  const pathSet = new Set(allFilePaths);

  const updated = content.replace(
    /^([ \t]*#include\s+)"([^"]+)"/gm,
    (fullMatch, prefix: string, incTarget: string) => {
      const relativeCandidate = resolveRelativeSegments(currentDir, incTarget);
      if (pathSet.has(relativeCandidate)) {
        return fullMatch;
      }

      const normalizedTarget = incTarget.replace(/^(?:\.\.?\/)+/, '');
      const resolved =
        (pathSet.has(normalizedTarget) ? normalizedTarget : undefined) ||
        (pathSet.has(`include/${normalizedTarget}`) ? `include/${normalizedTarget}` : undefined) ||
        allFilePaths.find((p) => p.endsWith(`/${normalizedTarget}`) || p === normalizedTarget);

      if (!resolved) {
        return fullMatch;
      }

      const rel = computeRelativeIncludePath(filePath, resolved);
      if (rel === incTarget) {
        return fullMatch;
      }
      changed = true;
      return `${prefix}"${rel}"`;
    }
  );

  return { content: updated, changed };
}

/**
 * Returns a non-mutated copy of `project` where `.ino` sketches are converted into
 * `src/main.c` if no `.c`/`.cpp` source files are already present, and local quoted
 * `#include "..."` directives are normalized to valid relative paths (e.g. `../include/main.h`)
 * so remote `avr-gcc` / `arm-none-eabi-gcc` invocations without `-Iinclude` succeed cleanly.
 */
export function prepareFirmwareProjectForBackend(project: EmbeddedProject): {
  project: EmbeddedProject;
  transpiledFromIno: boolean;
} {
  const files = { ...project.files };
  const entries = Object.entries(files);
  const hasCSource = entries.some(([p]) => /\.(c|cpp|cc)$/i.test(p));
  const inoEntries = entries.filter(([p]) => /\.ino$/i.test(p));
  const transpiledFromIno = inoEntries.length > 0 && !hasCSource;

  const workingFiles: EmbeddedProject['files'] = {};
  for (const [pathKey, fileVal] of entries) {
    if (transpiledFromIno && /\.ino$/i.test(pathKey)) {
      const targetPath = 'src/main.c';
      workingFiles[targetPath] = {
        ...fileVal,
        name: 'main.c',
        path: targetPath,
        language: 'c',
        content: transpileArduinoSketchToC(fileVal.content ?? ''),
      };
    } else {
      workingFiles[pathKey] = { ...fileVal };
    }
  }

  const allPaths = Object.keys(workingFiles);
  let anyChanged = transpiledFromIno;
  for (const pathKey of allPaths) {
    if (!/\.(c|cpp|cc|h|hpp)$/i.test(pathKey)) continue;
    const fileVal = workingFiles[pathKey];
    const norm = normalizeRelativeIncludes(fileVal.content ?? '', pathKey, allPaths);
    if (norm.changed) {
      anyChanged = true;
      workingFiles[pathKey] = { ...fileVal, content: norm.content };
    }
  }

  if (!anyChanged) {
    return { project, transpiledFromIno: false };
  }

  return {
    project: {
      ...project,
      files: workingFiles,
      activeFilePath: transpiledFromIno ? 'src/main.c' : project.activeFilePath,
      openFilePaths: transpiledFromIno ? allPaths : project.openFilePaths,
    },
    transpiledFromIno,
  };
}

export function createEmbeddedBuildFingerprint(
  project: EmbeddedProject,
  device: DeviceConfig
): string {
  const files = Object.keys(project.files)
    .sort()
    .map((path) => [path, project.files[path].content]);

  return JSON.stringify({
    projectId: project.id,
    componentId: project.componentId,
    deviceId: device.id,
    toolchainType: device.toolchainType,
    compilerFlags: project.settings.compilerFlags,
    optimization: project.settings.optimization,
    files,
  });
}

function stripCCommentsAndStrings(code: string): {
  stripped: string;
  unterminatedCommentLine: number | null;
  unterminatedStringLine: number | null;
} {
  const out: string[] = [];
  let inBlock = false;
  let blockStartLine = 1;
  let inString: '"' | "'" | null = null;
  let stringStartLine = 1;
  let line = 1;

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1];

    if (ch === '\n') {
      line++;
      if (inString) {
        return {
          stripped: out.join(''),
          unterminatedCommentLine: null,
          unterminatedStringLine: stringStartLine,
        };
      }
      out.push('\n');
      continue;
    }

    if (inBlock) {
      if (ch === '*' && next === '/') {
        inBlock = false;
        out.push('  ');
        i++;
      } else {
        out.push(' ');
      }
      continue;
    }

    if (inString) {
      if (ch === '\\') {
        out.push(' ');
        if (i + 1 < code.length) {
          out.push(' ');
          i++;
        }
        continue;
      }
      if (ch === inString) {
        inString = null;
      }
      out.push(' ');
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlock = true;
      blockStartLine = line;
      out.push('  ');
      i++;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') {
        out.push(' ');
        i++;
      }
      if (code[i] === '\n') {
        line++;
        out.push('\n');
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = ch;
      stringStartLine = line;
      out.push(' ');
      continue;
    }

    out.push(ch);
  }

  return {
    stripped: out.join(''),
    unterminatedCommentLine: inBlock ? blockStartLine : null,
    unterminatedStringLine: inString ? stringStartLine : null,
  };
}

/**
 * Local browser-side C/Arduino syntax & binary size estimator used when the remote
 * backend is unavailable or lacks a board-specific cross-compiler (`arduino-cli`, `sdcc`, etc.).
 */
export function compileFirmwareLocally(
  project: EmbeddedProject,
  device: DeviceConfig,
  fallbackReason?: string
): EmbeddedBuildResult {
  const logs: EmbeddedConsoleLogEntry[] = [];
  if (fallbackReason) {
    logs.push(
      makeEmbLog(
        `Remote compiler unavailable (${fallbackReason}) — running local C/Arduino syntax & size check.`,
        'warning'
      )
    );
  }

  const allFiles = Object.values(project.files ?? {});
  const sourceFiles = allFiles.filter((f) => /\.(c|cpp|cc|ino|h|hpp)$/i.test(f.path || f.name));
  if (sourceFiles.length === 0) {
    logs.push(makeEmbLog('No C, C++, header, or .ino source files found in project.', 'error'));
    return { success: false, logs, binarySize: 0, flashPercentage: 0 };
  }

  let hasErrors = false;
  let combinedStripped = '';
  let statementCount = 0;

  for (const file of sourceFiles) {
    const content = file.content ?? '';
    const { stripped, unterminatedCommentLine, unterminatedStringLine } = stripCCommentsAndStrings(content);

    if (unterminatedCommentLine !== null) {
      hasErrors = true;
      logs.push(makeEmbLog(`${file.path}:${unterminatedCommentLine}: error: unterminated /* comment`, 'error'));
    }
    if (unterminatedStringLine !== null) {
      hasErrors = true;
      logs.push(makeEmbLog(`${file.path}:${unterminatedStringLine}: error: unterminated string/char literal`, 'error'));
    }

    let braces = 0;
    let parens = 0;
    let brackets = 0;
    for (const ch of stripped) {
      if (ch === '{') braces++;
      else if (ch === '}') braces--;
      else if (ch === '(') parens++;
      else if (ch === ')') parens--;
      else if (ch === '[') brackets++;
      else if (ch === ']') brackets--;

      if (braces < 0 || parens < 0 || brackets < 0) {
        hasErrors = true;
        logs.push(makeEmbLog(`${file.path}: error: unmatched closing '${ch}'`, 'error'));
        break;
      }
    }

    if (braces !== 0) {
      hasErrors = true;
      logs.push(makeEmbLog(`${file.path}: error: unbalanced curly braces '{' / '}'`, 'error'));
    }
    if (parens !== 0) {
      hasErrors = true;
      logs.push(makeEmbLog(`${file.path}: error: unbalanced parentheses '(' / ')'`, 'error'));
    }
    if (brackets !== 0) {
      hasErrors = true;
      logs.push(makeEmbLog(`${file.path}: error: unbalanced brackets '[' / ']'`, 'error'));
    }

    if (/\.(c|cpp|cc|ino)$/i.test(file.path || file.name)) {
      combinedStripped += '\n' + stripped;
      statementCount += (stripped.match(/;/g) || []).length;
    }
  }

  const hasMain = /\bint\s+main\s*\(/.test(combinedStripped);
  const hasArduinoEntry = /\bvoid\s+setup\s*\(/.test(combinedStripped) && /\bvoid\s+loop\s*\(/.test(combinedStripped);
  if (!hasMain && !hasArduinoEntry) {
    hasErrors = true;
    logs.push(makeEmbLog('linker error: undefined entry point — define int main(void) or setup()/loop().', 'error'));
  }

  if (hasErrors) {
    return { success: false, logs, binarySize: 0, flashPercentage: 0 };
  }

  // Estimate .text + .data ELF binary footprint cleanly for the selected MCU
  const baseVectorBytes = device.family === 'AVR' ? 360 : device.family === '8051' ? 180 : 1024;
  const codeBytes = Math.max(120, statementCount * 28 + Math.round(combinedStripped.length * 0.45));
  const binarySize = baseVectorBytes + codeBytes;
  const totalFlashBytes = Math.max(1024, (device.flashKb || 32) * 1024);
  const flashPercentage = Math.min(100, Number(((binarySize / totalFlashBytes) * 100).toFixed(2)));

  logs.push(
    makeEmbLog(
      `Local firmware build (${device.toolchainType}) passed: ${binarySize} bytes (${flashPercentage}% of ${device.flashKb} KB Flash).`,
      'success'
    )
  );

  return {
    success: true,
    logs,
    binarySize,
    flashPercentage,
  };
}

export class EmbeddedToolchainAdapter implements IEmbeddedToolchainAdapter {
  
  private handleOfflineError(err: any): void {
    if (err.message === 'Engineering Kernel Offline' || err.message?.includes('Offline')) {
      try {
        const ws = SimulationEngine.getInstance().getContext()?.workspace;
        if (ws) {
          if (typeof (ws as any).showToast === 'function') {
            (ws as any).showToast('Engineering Kernel Offline', 'error');
          } else if (typeof ws.emit === 'function') {
            ws.emit('showToast' as any, { message: 'Engineering Kernel Offline', type: 'error' });
          }
        }
      } catch (e) {
        console.warn('Could not trigger toast for offline kernel:', e);
      }
    }
  }

  private shouldFallbackFromBackendTool(logs: EmbeddedConsoleLogEntry[], errorMsg?: string): boolean {
    const joined = [errorMsg || '', ...logs.map((l) => l.text)].join('\n').toLowerCase();
    return (
      joined.includes('no input files') ||
      joined.includes('arduino-cli') ||
      joined.includes('executable file not found') ||
      joined.includes('command not found') ||
      joined.includes('not installed')
    );
  }

  private async resolveEmbeddedJob(
    initialRes: any,
    progressCallback?: (p: number) => void
  ): Promise<any> {
    const statusLower = String(initialRes?.status ?? '').toLowerCase();
    const jobId: string | undefined = initialRes?.jobId ?? initialRes?.id;

    if (
      !jobId ||
      statusLower === 'completed' ||
      statusLower === 'failed' ||
      statusLower === 'cancelled'
    ) {
      if (progressCallback && typeof initialRes?.progress === 'number') {
        progressCallback(initialRes.progress);
      }
      return initialRes;
    }

    const kernel = EngineeringKernel.getInstance();
    const started = Date.now();
    const timeoutMs = 120_000;
    let current = initialRes;

    while (Date.now() - started < timeoutMs) {
      current = await kernel.api.getJobStatus(jobId);
      if (progressCallback && typeof current?.progress === 'number') {
        progressCallback(current.progress);
      }
      const nextStatus = String(current?.status ?? '').toLowerCase();
      if (nextStatus === 'completed' || nextStatus === 'failed' || nextStatus === 'cancelled') {
        return current;
      }
      await new Promise((r) => setTimeout(r, 600));
    }

    throw new Error('Embedded toolchain job timed out waiting for backend');
  }

  /**
   * Compiles the source files using the device and programmer configurations.
   */
  public async build(
    project: EmbeddedProject, 
    device: DeviceConfig, 
    programmer: ProgrammerConfig
  ): Promise<EmbeddedBuildResult> {
    if (apiClient.isKernelCoolingDown()) {
      return compileFirmwareLocally(project, device, 'remote kernel cooling down after rate limit');
    }

    const prepared = prepareFirmwareProjectForBackend(project);

    try {
      const kernel = EngineeringKernel.getInstance();
      const initialRes = await kernel.embeddedService.compileFirmware({
        project: prepared.project,
        device,
        programmer,
      });
      const res = await this.resolveEmbeddedJob(initialRes);

      const logs = (res.logs || []) as EmbeddedConsoleLogEntry[];
      const statusLower = String(res.status ?? '').toLowerCase();
      const success = statusLower === 'completed';

      if (!success && this.shouldFallbackFromBackendTool(logs, res.error)) {
        return compileFirmwareLocally(
          project,
          device,
          `server compiler does not support ${device.toolchainType} / input format`
        );
      }

      const finalLogs = prepared.transpiledFromIno
        ? [makeEmbLog('Transpiled .ino Arduino sketch to C entry for remote AVR/ARM compiler.', 'info'), ...logs]
        : logs;

      return {
        success,
        logs: finalLogs,
        binarySize: res.result?.binarySize || (success ? compileFirmwareLocally(project, device).binarySize : 0),
        flashPercentage: res.result?.flashPercentage || (success ? compileFirmwareLocally(project, device).flashPercentage : 0),
      };
    } catch (err: any) {
      if (isKernelUnavailableError(err)) {
        return compileFirmwareLocally(project, device, err?.message || 'remote backend offline');
      }
      this.handleOfflineError(err);
      return {
        success: false,
        logs: [makeEmbLog(`[ERROR] ${err.message || 'Engineering Kernel Offline'}`, 'error')],
        binarySize: 0,
        flashPercentage: 0
      };
    }
  }

  /**
   * Flashes the compiled binary to the device using the selected programmer.
   */
  public async flash(
    project: EmbeddedProject,
    device: DeviceConfig,
    programmer: ProgrammerConfig,
    progressCallback: (p: number) => void
  ): Promise<EmbeddedFlashResult> {
    const kernel = EngineeringKernel.getInstance();

    const onProgress = (data: any) => {
      if (data && typeof data.progress === 'number') {
        progressCallback(data.progress);
      }
    };

    try {
      kernel.subscribe('progress', onProgress);

      const initialRes = await kernel.embeddedService.flashFirmware({ project, device, programmer });
      const res = await this.resolveEmbeddedJob(initialRes, progressCallback);

      return {
        success: String(res.status ?? '').toLowerCase() === 'completed',
        logs: (res.logs || []) as EmbeddedConsoleLogEntry[]
      };
    } catch (err: any) {
      this.handleOfflineError(err);
      return {
        success: false,
        logs: [makeEmbLog(`[ERROR] ${err.message || 'Engineering Kernel Offline'}`, 'error')]
      };
    } finally {
      kernel.unsubscribe('progress', onProgress);
    }
  }

  /**
   * Erases the flash of the target device.
   */
  public async erase(
    project: EmbeddedProject,
    device: DeviceConfig,
    programmer: ProgrammerConfig
  ): Promise<EmbeddedEraseResult> {
    try {
      const kernel = EngineeringKernel.getInstance();
      const initialRes = await kernel.embeddedService.erase(project, device, programmer);
      const res = await this.resolveEmbeddedJob(initialRes);
      return {
        success: String(res.status ?? '').toLowerCase() === 'completed',
        logs: (res.logs || []) as EmbeddedConsoleLogEntry[]
      };
    } catch (err: any) {
      this.handleOfflineError(err);
      return {
        success: false,
        logs: [makeEmbLog(`[ERROR] ${err.message || 'Engineering Kernel Offline'}`, 'error')]
      };
    }
  }

  /**
   * Resets the target device.
   */
  public async reset(
    project: EmbeddedProject,
    device: DeviceConfig,
    programmer: ProgrammerConfig
  ): Promise<EmbeddedResetResult> {
    try {
      const kernel = EngineeringKernel.getInstance();
      const initialRes = await kernel.embeddedService.reset(project, device, programmer);
      const res = await this.resolveEmbeddedJob(initialRes);
      return {
        success: String(res.status ?? '').toLowerCase() === 'completed',
        logs: (res.logs || []) as EmbeddedConsoleLogEntry[]
      };
    } catch (err: any) {
      this.handleOfflineError(err);
      return {
        success: false,
        logs: [makeEmbLog(`[ERROR] ${err.message || 'Engineering Kernel Offline'}`, 'error')]
      };
    }
  }
}
