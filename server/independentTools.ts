import express from 'express';
import type { Request, Response } from 'express';
import vm from 'node:vm';
import fs from 'fs';
import {
  normalizeProviderPref,
  type UniversalWebEngine,
} from './webEngine';

export interface IndependentToolsDeps {
  ensureDataDir: () => void;
  getSafeDataPath: (filename: string) => string;
  resolveScope: (req: Request) => Promise<string>;
  webEngine: UniversalWebEngine;
}

// ==========================================
// 1. Safe Recursive-Descent Math Evaluator
// ==========================================
const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
  phi: (1 + Math.sqrt(5)) / 2,
};

const MATH_FUNCS: Record<string, (...args: number[]) => number> = {
  sqrt: (x) => Math.sqrt(x),
  abs: (x) => Math.abs(x),
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  asin: (x) => Math.asin(x),
  acos: (x) => Math.acos(x),
  atan: (x) => Math.atan(x),
  log: (x) => Math.log10(x),
  ln: (x) => Math.log(x),
  log2: (x) => Math.log2(x),
  exp: (x) => Math.exp(x),
  round: (x) => Math.round(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  min: (...xs) => Math.min(...xs),
  max: (...xs) => Math.max(...xs),
  pow: (a, b) => Math.pow(a, b),
};

const UNIT_FACTORS: Record<string, { group: string; toBase: (v: number) => number; fromBase: (v: number) => number }> = {
  km: { group: 'length', toBase: (v) => v * 1000, fromBase: (v) => v / 1000 },
  m: { group: 'length', toBase: (v) => v, fromBase: (v) => v },
  cm: { group: 'length', toBase: (v) => v / 100, fromBase: (v) => v * 100 },
  mi: { group: 'length', toBase: (v) => v * 1609.344, fromBase: (v) => v / 1609.344 },
  ft: { group: 'length', toBase: (v) => v * 0.3048, fromBase: (v) => v / 0.3048 },
  kg: { group: 'mass', toBase: (v) => v, fromBase: (v) => v },
  g: { group: 'mass', toBase: (v) => v / 1000, fromBase: (v) => v * 1000 },
  lb: { group: 'mass', toBase: (v) => v * 0.45359237, fromBase: (v) => v / 0.45359237 },
  c: { group: 'temp', toBase: (v) => v, fromBase: (v) => v },
  f: { group: 'temp', toBase: (v) => ((v - 32) * 5) / 9, fromBase: (v) => (v * 9) / 5 + 32 },
  k: { group: 'temp', toBase: (v) => v - 273.15, fromBase: (v) => v + 273.15 },
  gb: { group: 'data', toBase: (v) => v * 1024, fromBase: (v) => v / 1024 },
  mb: { group: 'data', toBase: (v) => v, fromBase: (v) => v },
  tb: { group: 'data', toBase: (v) => v * 1024 * 1024, fromBase: (v) => v / (1024 * 1024) },
  kb: { group: 'data', toBase: (v) => v / 1024, fromBase: (v) => v * 1024 },
};

type Token =
  | { type: 'num'; val: number }
  | { type: 'id'; val: string }
  | { type: 'op'; val: string }
  | { type: 'paren'; val: '(' | ')' }
  | { type: 'comma' };

function tokenizeMath(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < expr.length && /[0-9.eE]/.test(expr[i])) {
        if ((expr[i] === 'e' || expr[i] === 'E') && (expr[i + 1] === '+' || expr[i + 1] === '-')) {
          numStr += expr[i] + expr[i + 1];
          i += 2;
          continue;
        }
        if (expr[i] === 'e' && !/[0-9+-]/.test(expr[i + 1] || '')) break;
        numStr += expr[i++];
      }
      const parsed = Number(numStr);
      if (!Number.isFinite(parsed)) throw new Error(`Invalid number literal: ${numStr}`);
      tokens.push({ type: 'num', val: parsed });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) id += expr[i++];
      tokens.push({ type: 'id', val: id.toLowerCase() });
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', val: ch });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i += 1;
      continue;
    }
    if (ch === '*' && expr[i + 1] === '*') {
      tokens.push({ type: 'op', val: '^' });
      i += 2;
      continue;
    }
    if ('+-*/%^!'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i += 1;
      continue;
    }
    throw new Error(`Unsupported character "${ch}" in expression`);
  }
  return tokens;
}

export function evaluateMathExpression(rawInput: string): {
  expression: string;
  result: number;
  formatted: string;
  unitConversion?: { from: string; to: string; value: number };
} {
  const cleaned = (rawInput || '').trim();
  if (!cleaned || cleaned.length > 300) {
    throw new Error('Provide a mathematical expression (max 300 characters).');
  }

  // Support unit conversions like "100 km to mi" or "72 f in c"
  const convMatch = cleaned.match(/^(.+?)\s+([a-zA-Z]+)\s+(?:to|in|->)\s+([a-zA-Z]+)$/i);
  if (convMatch) {
    const [, exprPart, fromUnitRaw, toUnitRaw] = convMatch;
    const fromU = UNIT_FACTORS[fromUnitRaw.toLowerCase()];
    const toU = UNIT_FACTORS[toUnitRaw.toLowerCase()];
    if (fromU && toU && fromU.group === toU.group) {
      const baseInput = evaluateMathExpression(exprPart).result;
      const converted = toU.fromBase(fromU.toBase(baseInput));
      const rounded = Number(converted.toFixed(6));
      return {
        expression: cleaned,
        result: rounded,
        formatted: `${rounded} ${toUnitRaw.toLowerCase()}`,
        unitConversion: { from: fromUnitRaw.toLowerCase(), to: toUnitRaw.toLowerCase(), value: rounded },
      };
    }
  }

  const tokens = tokenizeMath(cleaned);
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as any).val.match(/^[+-]$/)) {
      const op = (consume() as any).val;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek()?.type === 'op' && ['*', '/', '%'].includes((peek() as any).val)) {
      const op = (consume() as any).val;
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      } else {
        if (right === 0) throw new Error('Modulo by zero');
        left %= right;
      }
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as any).val === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && ((peek() as any).val === '-' || (peek() as any).val === '+')) {
      const op = (consume() as any).val;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePostfix();
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (peek()?.type === 'op' && (peek() as any).val === '!') {
      consume();
      if (!Number.isInteger(val) || val < 0 || val > 170) {
        throw new Error('Factorial supports integers from 0 to 170');
      }
      let acc = 1;
      for (let k = 2; k <= val; k++) acc *= k;
      val = acc;
    }
    return val;
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');
    if (tok.type === 'num') {
      consume();
      return tok.val;
    }
    if (tok.type === 'paren' && tok.val === '(') {
      consume();
      const inside = parseExpression();
      const closing = consume();
      if (!closing || closing.type !== 'paren' || closing.val !== ')') {
        throw new Error('Missing closing parenthesis ")"');
      }
      return inside;
    }
    if (tok.type === 'id') {
      consume();
      if (peek()?.type === 'paren' && (peek() as any).val === '(') {
        const fn = MATH_FUNCS[tok.val];
        if (!fn) throw new Error(`Unknown function "${tok.val}"`);
        consume(); // '('
        const args: number[] = [];
        if (!(peek()?.type === 'paren' && (peek() as any).val === ')')) {
          args.push(parseExpression());
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseExpression());
          }
        }
        const closing = consume();
        if (!closing || closing.type !== 'paren' || closing.val !== ')') {
          throw new Error(`Missing closing ")" after function ${tok.val}`);
        }
        return fn(...args);
      }
      if (tok.val in MATH_CONSTANTS) {
        return MATH_CONSTANTS[tok.val];
      }
      throw new Error(`Unknown identifier "${tok.val}"`);
    }
    throw new Error('Unexpected syntax in math expression');
  }

  const val = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing tokens in expression');
  }
  if (!Number.isFinite(val)) {
    throw new Error('Result is not a finite number');
  }
  const normalized = Number(Math.abs(val) < 1e-12 ? 0 : val.toPrecision(12));
  return {
    expression: cleaned,
    result: normalized,
    formatted: String(normalized),
  };
}

// ==========================================
// 2. Isolated Code Sandbox (Node VM, no FS/net/process)
// ==========================================
function createDomMockBindings(pushLog: (level: string, ...args: unknown[]) => void) {
  const noop = () => {};
  const makeEl = (tag = 'div'): any => {
    const el: any = {
      tagName: String(tag).toUpperCase(),
      id: '',
      className: '',
      innerHTML: '',
      innerText: '',
      textContent: '',
      value: '',
      width: 800,
      height: 600,
      style: new Proxy({}, { set: () => true, get: () => '' }),
      dataset: {},
      children: [],
      classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
      addEventListener: noop,
      removeEventListener: noop,
      appendChild: (child: any) => {
        el.children.push(child);
        return child;
      },
      remove: noop,
      setAttribute: noop,
      getAttribute: () => null,
      querySelector: () => makeEl('div'),
      querySelectorAll: () => [],
      getBoundingClientRect: () => ({ top: 0, left: 0, width: 800, height: 600, right: 800, bottom: 600 }),
      getContext: () => ({
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        fillRect: noop,
        clearRect: noop,
        strokeRect: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        arc: noop,
        fill: noop,
        stroke: noop,
        fillText: noop,
        save: noop,
        restore: noop,
        translate: noop,
        rotate: noop,
        scale: noop,
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
      }),
    };
    return el;
  };

  const docMock = {
    createElement: (tag: string) => makeEl(tag),
    createTextNode: (t: string) => ({ textContent: t }),
    getElementById: () => makeEl('div'),
    querySelector: () => makeEl('div'),
    querySelectorAll: () => [],
    addEventListener: noop,
    removeEventListener: noop,
    body: makeEl('body'),
    head: makeEl('head'),
    documentElement: makeEl('html'),
  };

  const storageMap = new Map<string, string>();
  const storageMock = {
    getItem: (k: string) => storageMap.get(String(k)) ?? null,
    setItem: (k: string, v: string) => {
      storageMap.set(String(k), String(v));
    },
    removeItem: (k: string) => storageMap.delete(String(k)),
    clear: () => storageMap.clear(),
  };

  const winMock: any = {
    document: docMock,
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    addEventListener: noop,
    removeEventListener: noop,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop,
    setTimeout: () => 1,
    clearTimeout: noop,
    setInterval: () => 1,
    clearInterval: noop,
    localStorage: storageMock,
    sessionStorage: storageMock,
    performance: { now: () => Date.now() },
    navigator: { userAgent: 'Husk9Sandbox/1.0' },
    matchMedia: () => ({ matches: true, addEventListener: noop, removeEventListener: noop }),
    AudioContext: function AudioContextMock() {
      return {
        currentTime: 0,
        destination: {},
        createOscillator: () => ({
          type: 'sine',
          frequency: { setValueAtTime: noop, exponentialRampToValueAtTime: noop },
          connect: noop,
          start: noop,
          stop: noop,
        }),
        createGain: () => ({
          gain: { setValueAtTime: noop, exponentialRampToValueAtTime: noop },
          connect: noop,
        }),
      };
    },
    webkitAudioContext: undefined,
    console: undefined,
    location: { href: 'https://sandbox.husk9.local/', origin: 'https://sandbox.husk9.local' },
  };
  winMock.webkitAudioContext = winMock.AudioContext;
  winMock.window = winMock;
  winMock.self = winMock;
  winMock.globalThis = winMock;
  winMock.log = (...args: unknown[]) => pushLog('log', ...args);
  return { winMock, docMock, storageMock };
}

export function executeSandboxedJavaScript(
  code: string,
  options?: { domMock?: boolean; maxChars?: number }
): {
  ok: boolean;
  logs: string[];
  returnValue: string;
  durationMs: number;
  error?: string;
} {
  if (typeof code !== 'string' || !code.trim()) {
    return { ok: false, logs: [], returnValue: '', durationMs: 0, error: 'Code input is required.' };
  }
  const maxChars = options?.maxChars ?? 16000;
  if (code.length > maxChars) {
    return {
      ok: false,
      logs: [],
      returnValue: '',
      durationMs: 0,
      error: `Code exceeds ${maxChars.toLocaleString()} character sandbox limit.`,
    };
  }

  const logs: string[] = [];
  const formatVal = (val: unknown): string => {
    if (val === undefined) return 'undefined';
    if (val === null) return 'null';
    if (typeof val === 'string') return val;
    try {
      return JSON.stringify(val, null, 2);
    } catch {
      return String(val);
    }
  };

  const pushLog = (level: string, ...args: unknown[]) => {
    if (logs.length >= 60) return;
    const line = args.map(formatVal).join(' ').slice(0, 600);
    logs.push(level === 'log' ? line : `[${level}] ${line}`);
  };

  const safeConsole = Object.freeze({
    log: (...args: unknown[]) => pushLog('log', ...args),
    info: (...args: unknown[]) => pushLog('info', ...args),
    warn: (...args: unknown[]) => pushLog('warn', ...args),
    error: (...args: unknown[]) => pushLog('error', ...args),
  });

  const sandbox = Object.create(null);
  sandbox.console = safeConsole;
  sandbox.Math = Math;
  sandbox.JSON = JSON;
  sandbox.Date = Date;
  sandbox.Array = Array;
  sandbox.Object = Object;
  sandbox.Number = Number;
  sandbox.String = String;
  sandbox.Boolean = Boolean;
  sandbox.Map = Map;
  sandbox.Set = Set;
  sandbox.RegExp = RegExp;
  sandbox.Error = Error;
  sandbox.parseInt = parseInt;
  sandbox.parseFloat = parseFloat;
  sandbox.isNaN = isNaN;
  sandbox.isFinite = isFinite;

  if (options?.domMock) {
    const { winMock, docMock, storageMock } = createDomMockBindings(pushLog);
    sandbox.window = winMock;
    sandbox.self = winMock;
    sandbox.document = docMock;
    sandbox.localStorage = storageMock;
    sandbox.sessionStorage = storageMock;
    sandbox.innerWidth = winMock.innerWidth;
    sandbox.innerHeight = winMock.innerHeight;
    sandbox.requestAnimationFrame = winMock.requestAnimationFrame;
    sandbox.cancelAnimationFrame = winMock.cancelAnimationFrame;
    sandbox.setTimeout = winMock.setTimeout;
    sandbox.clearTimeout = winMock.clearTimeout;
    sandbox.setInterval = winMock.setInterval;
    sandbox.clearInterval = winMock.clearInterval;
    sandbox.addEventListener = winMock.addEventListener;
    sandbox.removeEventListener = winMock.removeEventListener;
    sandbox.performance = winMock.performance;
    sandbox.navigator = winMock.navigator;
    sandbox.AudioContext = winMock.AudioContext;
    sandbox.webkitAudioContext = winMock.webkitAudioContext;
  }

  const context = vm.createContext(sandbox, {
    name: 'Husk9IndependentSandbox',
    codeGeneration: { strings: false, wasm: false },
  });

  const start = Date.now();
  try {
    const wrapped = `"use strict";\n${code}`;
    const script = new vm.Script(wrapped, { filename: 'husk9-sandbox.js' });
    const rawResult = script.runInContext(context, { timeout: 400 });
    return {
      ok: true,
      logs,
      returnValue: formatVal(rawResult).slice(0, 4000),
      durationMs: Date.now() - start,
    };
  } catch (err: any) {
    return {
      ok: false,
      logs,
      returnValue: '',
      durationMs: Date.now() - start,
      error: err?.message || 'Sandbox execution failed',
    };
  }
}

export interface ProjectFileExecutionCheck {
  file: string;
  language: string;
  ok: boolean;
  skipped?: boolean;
  logs: string[];
  returnValue?: string;
  durationMs: number;
  error?: string;
}

export interface ProjectExecutionReport {
  ok: boolean;
  totalDurationMs: number;
  checks: ProjectFileExecutionCheck[];
  logs: string[];
  summaryError?: string;
}

export function validateAndExecuteProjectFiles(
  files: Array<{ name: string; language?: string; content: string }>
): ProjectExecutionReport {
  const checks: ProjectFileExecutionCheck[] = [];
  const allLogs: string[] = [];
  const totalStart = Date.now();

  for (const file of files) {
    const name = String(file.name || 'untitled');
    const lower = name.toLowerCase();
    const lang = (file.language || '').toLowerCase();
    const content = String(file.content || '');
    const t0 = Date.now();

    if (lower.endsWith('.json') || lang === 'json') {
      try {
        JSON.parse(content);
        checks.push({
          file: name,
          language: 'json',
          ok: true,
          logs: [`JSON syntax parsed (${content.length} chars)`],
          durationMs: Date.now() - t0,
        });
      } catch (err: any) {
        const msg = err?.message || 'Invalid JSON syntax';
        checks.push({
          file: name,
          language: 'json',
          ok: false,
          logs: [],
          durationMs: Date.now() - t0,
          error: msg,
        });
        allLogs.push(`[ERROR ${name}] ${msg}`);
      }
      continue;
    }

    if (lower.endsWith('.jsx') || lower.endsWith('.tsx') || lang === 'jsx' || lang === 'tsx') {
      const msg = 'JSX/TSX execution not performed in Node VM (requires browser Babel runtime in Live Preview)';
      checks.push({
        file: name,
        language: lower.endsWith('.tsx') || lang === 'tsx' ? 'tsx' : 'jsx',
        ok: true,
        skipped: true,
        logs: [msg],
        durationMs: Date.now() - t0,
      });
      allLogs.push(`[SKIPPED ${name}] ${msg}`);
      continue;
    }

    if (lower.endsWith('.js') || lower.endsWith('.mjs') || lang === 'javascript' || lang === 'js') {
      // Strip ESM import/export lines only for pure syntax/runtime check if ESM keywords appear
      const hasEsm = /^\s*(import|export)\s/m.test(content);
      if (hasEsm) {
        const stripped = content
          .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
          .replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, '')
          .replace(/^\s*export\s+default\s+/gm, '')
          .replace(/^\s*export\s+(?=(?:const|let|var|function|class|async)\b)/gm, '');
        const runOut = executeSandboxedJavaScript(stripped, { domMock: true, maxChars: 64000 });
        checks.push({
          file: name,
          language: 'javascript',
          ok: runOut.ok,
          logs: runOut.logs,
          returnValue: runOut.returnValue,
          durationMs: runOut.durationMs,
          error: runOut.error,
        });
        if (!runOut.ok && runOut.error) {
          allLogs.push(`[ERROR ${name}] ${runOut.error}`);
        } else {
          for (const l of runOut.logs) allLogs.push(`[${name}] ${l}`);
        }
      } else {
        const runOut = executeSandboxedJavaScript(content, { domMock: true, maxChars: 64000 });
        checks.push({
          file: name,
          language: 'javascript',
          ok: runOut.ok,
          logs: runOut.logs,
          returnValue: runOut.returnValue,
          durationMs: runOut.durationMs,
          error: runOut.error,
        });
        if (!runOut.ok && runOut.error) {
          allLogs.push(`[ERROR ${name}] ${runOut.error}`);
        } else {
          for (const l of runOut.logs) allLogs.push(`[${name}] ${l}`);
        }
      }
      continue;
    }

    if (lower.endsWith('.html') || lower.endsWith('.htm') || lang === 'html') {
      const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
      let match: RegExpExecArray | null;
      let scriptIdx = 0;
      let skippedBabel = 0;
      let htmlErr: string | undefined;
      const htmlLogs: string[] = [];

      while ((match = scriptRegex.exec(content)) !== null) {
        const attrs = (match[1] || '').toLowerCase();
        const inlineCode = (match[2] || '').trim();
        if (!inlineCode || attrs.includes('src=') || attrs.includes('application/json') || attrs.includes('importmap')) {
          continue;
        }
        scriptIdx += 1;
        // Skip JSX/Babel inline script blocks from direct JS VM execution (compiled by Babel in browser preview)
        if (attrs.includes('text/babel') || /<[A-Z][A-Za-z0-9]*/.test(inlineCode)) {
          skippedBabel += 1;
          htmlLogs.push(`Script #${scriptIdx}: JSX/Babel block skipped in Node VM (requires browser Live Preview)`);
          continue;
        }
        const out = executeSandboxedJavaScript(inlineCode, { domMock: true, maxChars: 64000 });
        for (const l of out.logs) {
          htmlLogs.push(l);
          allLogs.push(`[${name} #${scriptIdx}] ${l}`);
        }
        if (!out.ok) {
          htmlErr = `Inline <script> #${scriptIdx}: ${out.error}`;
          allLogs.push(`[ERROR ${name}] ${htmlErr}`);
          break;
        }
      }

      const onlyBabel = scriptIdx > 0 && skippedBabel === scriptIdx && !htmlErr;
      checks.push({
        file: name,
        language: 'html',
        ok: !htmlErr,
        skipped: onlyBabel || scriptIdx === 0,
        logs: htmlErr
          ? htmlLogs
          : htmlLogs.length > 0
          ? htmlLogs
          : [`HTML markup inspected (${scriptIdx} inline script block${scriptIdx === 1 ? '' : 's'}; DOM rendering not executed in Node VM)`],
        durationMs: Date.now() - t0,
        error: htmlErr,
      });
      continue;
    }

    if (lower.endsWith('.css') || lang === 'css') {
      const stripped = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:\\.|[^"])*"|'(?:\\.|[^'])*'/g, '');
      const openCount = (stripped.match(/\{/g) || []).length;
      const closeCount = (stripped.match(/\}/g) || []).length;
      const balanced = openCount === closeCount;
      checks.push({
        file: name,
        language: 'css',
        ok: balanced,
        logs: balanced ? [`CSS brace balance passed (${openCount} rule block${openCount === 1 ? '' : 's'})`] : [],
        durationMs: Date.now() - t0,
        error: balanced ? undefined : `Unbalanced CSS braces: ${openCount} '{' vs ${closeCount} '}'`,
      });
      if (!balanced) {
        allLogs.push(`[ERROR ${name}] Unbalanced CSS braces: ${openCount} '{' vs ${closeCount} '}'`);
      }
      continue;
    }

    checks.push({
      file: name,
      language: lang || 'text',
      ok: true,
      skipped: true,
      logs: [`Static file stored (${content.length} chars; not executed in Node VM)`],
      durationMs: Date.now() - t0,
    });
  }

  const failing = checks.filter((c) => !c.ok);
  return {
    ok: failing.length === 0,
    totalDurationMs: Date.now() - totalStart,
    checks,
    logs: allLogs,
    summaryError: failing.map((f) => `${f.file}: ${f.error}`).join('\n') || undefined,
  };
}

// ==========================================
// 3. Deterministic Document Processor (No LLM needed)
// ==========================================
const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'you', 'your', 'can', 'will', 'all',
  'into', 'about', 'more', 'when', 'what', 'which', 'their', 'there', 'than',
  'also', 'been', 'being', 'such', 'only', 'then', 'some', 'use', 'used',
]);

export function processDocumentDeterministic(opts: {
  text: string;
  query?: string;
  chunkSize?: number;
}) {
  const raw = (opts.text || '').trim();
  if (!raw) {
    throw new Error('Document text is required.');
  }
  const chunkSize = Math.max(200, Math.min(2000, opts.chunkSize || 600));
  const lines = raw.split(/\r?\n/);
  const words = raw.match(/\b[\p{L}\p{N}_-]+\b/gu) || [];
  const sentences = raw.split(/(?<=[.!?।])\s+/).filter((s) => s.trim().length > 0);
  const headings = lines
    .map((l, idx) => ({ match: l.match(/^(#{1,4})\s+(.+)$/), line: idx + 1 }))
    .filter((item) => Boolean(item.match))
    .map((item) => ({ level: item.match![1].length, text: item.match![2].trim(), line: item.line }));
  const codeBlockCount = Math.floor((raw.match(/```/g) || []).length / 2);
  const paragraphs = raw.split(/\r?\n\s*\r?\n/).filter((p) => p.trim().length > 0).length;

  // Keyword frequency
  const freq = new Map<string, number>();
  for (const w of words) {
    const low = w.toLowerCase();
    if (low.length < 3 || STOP_WORDS.has(low) || /^\d+$/.test(low)) continue;
    freq.set(low, (freq.get(low) || 0) + 1);
  }
  const topKeywords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([keyword, count]) => ({ word: keyword, keyword, count }));

  // Sliding chunks
  const chunks: Array<{ index: number; preview: string; chars: number; score: number }> = [];
  const queryTerms = (opts.query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 1);

  for (let offset = 0; offset < raw.length; offset += Math.max(120, chunkSize - 80)) {
    const slice = raw.slice(offset, offset + chunkSize).trim();
    if (!slice) continue;
    const low = slice.toLowerCase();
    const score =
      queryTerms.length > 0
        ? queryTerms.reduce((acc, q) => acc + (low.includes(q) ? 1 : 0), 0)
        : 0;
    chunks.push({
      index: chunks.length + 1,
      preview: slice,
      chars: slice.length,
      score,
    });
    if (offset + chunkSize >= raw.length || chunks.length >= 40) break;
  }

  const matchedChunks =
    queryTerms.length > 0
      ? [...chunks].filter((c) => c.score > 0).sort((a, b) => b.score - a.score).slice(0, 8)
      : chunks.slice(0, 6);

  const readingMinutes = Math.max(1, Math.ceil(words.length / 220));
  const estimatedTokens = Math.max(1, Math.ceil(raw.length / 4));

  return {
    metrics: {
      characters: raw.length,
      words: words.length,
      lines: lines.length,
      paragraphs,
      sentences: sentences.length,
      estimatedTokens,
      readingMinutes,
      readingTimeMinutes: readingMinutes,
      codeBlocks: codeBlockCount,
      chunkCount: chunks.length,
    },
    headings,
    topKeywords,
    chunks: matchedChunks,
  };
}

export function createIndependentToolsRouter(deps: IndependentToolsDeps) {
  const router = express.Router();

  router.post('/api/tools/calculate', (req: Request, res: Response) => {
    try {
      const expr = String(req.body?.expression || '');
      const result = evaluateMathExpression(expr);
      res.json({ ok: true, mode: 'deterministic', ...result });
    } catch (err: any) {
      res.status(400).json({ ok: false, error: err?.message || 'Calculation failed' });
    }
  });

  router.post('/api/tools/execute', (req: Request, res: Response) => {
    const incomingFiles = Array.isArray(req.body?.files) ? req.body.files : null;
    if (incomingFiles && incomingFiles.length > 0) {
      const report = validateAndExecuteProjectFiles(incomingFiles);
      res.status(report.ok ? 200 : 400).json({
        mode: 'project-sandbox-vm',
        ok: report.ok,
        logs: report.logs,
        checks: report.checks,
        durationMs: report.totalDurationMs,
        error: report.summaryError,
        returnValue: report.ok ? `Verified ${report.checks.length} file(s)` : '',
      });
      return;
    }
    const code = String(req.body?.code || '');
    const domMock = Boolean(req.body?.domMock);
    const out = executeSandboxedJavaScript(code, domMock ? { domMock: true, maxChars: 64000 } : undefined);
    res.status(out.ok ? 200 : 400).json({ mode: 'sandbox-vm', ...out });
  });

  router.post('/api/tools/document', (req: Request, res: Response) => {
    try {
      const text = String(req.body?.text || '');
      const query = typeof req.body?.query === 'string' ? req.body.query : undefined;
      const chunkSize = typeof req.body?.chunkSize === 'number' ? req.body.chunkSize : undefined;
      const analysis = processDocumentDeterministic({ text, query, chunkSize });
      res.json({ ok: true, mode: 'deterministic', ...analysis });
    } catch (err: any) {
      res.status(400).json({ ok: false, error: err?.message || 'Document processing failed' });
    }
  });

  router.post('/api/tools/memory-search', async (req: Request, res: Response) => {
    try {
      const scope = await deps.resolveScope(req);
      const query = String(req.body?.query || '').trim().toLowerCase();
      deps.ensureDataDir();
      const wsPath = deps.getSafeDataPath(`workspace_${scope}.json`);
      let state: any = {};
      try {
        state = JSON.parse(await fs.promises.readFile(wsPath, 'utf-8'));
      } catch {
        state = {};
      }

      const terms = query.split(/\s+/).filter((t) => t.length > 1);
      const scoreItem = (hay: string) =>
        terms.length === 0 ? 1 : terms.reduce((acc, t) => acc + (hay.toLowerCase().includes(t) ? 1 : 0), 0);

      const vaultMatches = (Array.isArray(state.knowledgeVault) ? state.knowledgeVault : [])
        .map((k: any) => ({
          type: 'knowledge',
          id: k.id,
          title: k.title,
          content: k.content,
          tags: k.tags || [],
          score: scoreItem(`${k.title || ''} ${k.content || ''} ${(k.tags || []).join(' ')}`),
        }))
        .filter((x: any) => terms.length === 0 || x.score > 0);

      const memoryMatches = (Array.isArray(state.memories) ? state.memories : [])
        .map((m: any) => ({
          type: 'memory',
          id: m.id,
          title: m.title,
          content: m.content,
          category: m.category,
          score: scoreItem(`${m.title || ''} ${m.content || ''} ${m.category || ''}`),
        }))
        .filter((x: any) => terms.length === 0 || x.score > 0);

      const projectMatches = (Array.isArray(state.projects) ? state.projects : [])
        .map((p: any) => ({
          type: 'project',
          id: p.id,
          title: p.name,
          description: p.description,
          kind: p.kind,
          fileCount: Array.isArray(p.files) ? p.files.length : 0,
          score: scoreItem(
            `${p.name || ''} ${p.description || ''} ${(p.files || []).map((f: any) => `${f.name} ${f.content}`).join(' ')}`
          ),
        }))
        .filter((x: any) => terms.length === 0 || x.score > 0);

      const sortedVault = vaultMatches.sort((a: any, b: any) => b.score - a.score).slice(0, 12);
      const sortedMem = memoryMatches.sort((a: any, b: any) => b.score - a.score).slice(0, 12);
      const sortedProjects = projectMatches.sort((a: any, b: any) => b.score - a.score).slice(0, 12);

      const matches = [
        ...sortedMem.map((m: any) => ({
          source: 'memory' as const,
          id: String(m.id || ''),
          title: String(m.title || 'Memory'),
          snippet: String(m.content || '').slice(0, 320),
          score: Number(m.score || 1),
          tags: m.category ? [String(m.category)] : [],
        })),
        ...sortedVault.map((k: any) => ({
          source: 'vault' as const,
          id: String(k.id || ''),
          title: String(k.title || 'Vault Note'),
          snippet: String(k.content || '').slice(0, 320),
          score: Number(k.score || 1),
          tags: Array.isArray(k.tags) ? k.tags : [],
        })),
        ...sortedProjects.map((p: any) => ({
          source: 'project' as const,
          id: String(p.id || ''),
          title: String(p.title || 'Project'),
          snippet: String(p.description || `${p.fileCount || 0} file(s)`).slice(0, 320),
          score: Number(p.score || 1),
          tags: p.kind ? [String(p.kind)] : [],
        })),
      ]
        .sort((a, b) => b.score - a.score)
        .slice(0, 20);

      res.json({
        ok: true,
        mode: 'local-index',
        query,
        totalMatches: matches.length,
        matches,
        vaultMatches: sortedVault,
        memoryMatches: sortedMem,
        projectMatches: sortedProjects,
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Memory search failed' });
    }
  });

  router.post('/api/tools/web-search', async (req: Request, res: Response) => {
    try {
      const scope = await deps.resolveScope(req);
      const query = String(req.body?.query || '').trim();
      if (!query) {
        res.status(400).json({ ok: false, error: 'Search query is required.' });
        return;
      }
      const providerPref = normalizeProviderPref(req.body?.providerPref, 'auto');
      const result = await deps.webEngine.executeSearch({
        scope,
        query,
        mode: 'force',
        providerPref,
        extractTopPages: true,
      });
      res.json({ mode: 'web-engine', ...result });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Web search failed' });
    }
  });

  return { router };
}
