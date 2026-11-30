import React from 'react';

interface Token {
  type: 'plain' | 'keyword' | 'string' | 'comment' | 'number' | 'tag' | 'function';
  value: string;
}

const KEYWORDS = new Set([
  'import', 'export', 'from', 'default', 'const', 'let', 'var', 'function', 'return',
  'async', 'await', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue',
  'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends', 'implements', 'interface',
  'type', 'enum', 'public', 'private', 'protected', 'readonly', 'static', 'true', 'false',
  'null', 'undefined', 'void', 'typeof', 'instanceof', 'in', 'of', 'def', 'elif', 'pass',
  'None', 'True', 'False', 'print', 'struct', 'template', 'typename', 'virtual', 'override',
  'nullptr', 'auto', 'include', 'pragma', 'once', 'namespace', 'using', 'select', 'where',
]);

const TOKEN_REGEX =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|<\/?[a-zA-Z0-9-]+(?:\s|>|\/)|[0-9]+(?:\.[0-9]+)?|\b[A-Za-z_$][A-Za-z0-9_$]*\b(?=\s*\()|\b[A-Za-z_$][A-Za-z0-9_$]*\b)/g;

export function tokenizeCode(code: string): Token[] {
  const tokens: Token[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  TOKEN_REGEX.lastIndex = 0;

  while ((match = TOKEN_REGEX.exec(code)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'plain', value: code.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    let type: Token['type'] = 'plain';

    if (raw.startsWith('//') || raw.startsWith('/*') || raw.startsWith('#')) {
      type = 'comment';
    } else if (raw.startsWith('"') || raw.startsWith("'") || raw.startsWith('`')) {
      type = 'string';
    } else if (raw.startsWith('<')) {
      type = 'tag';
    } else if (/^[0-9]/.test(raw)) {
      type = 'number';
    } else if (KEYWORDS.has(raw)) {
      type = 'keyword';
    } else if (code.slice(match.index + raw.length).trimStart().startsWith('(')) {
      type = 'function';
    }

    tokens.push({ type, value: raw });
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < code.length) {
    tokens.push({ type: 'plain', value: code.slice(lastIndex) });
  }

  return tokens;
}

const TOKEN_CLASSES: Record<Token['type'], string> = {
  plain: 'text-[#F5F5F7]',
  keyword: 'text-[#62D9FF] font-medium',
  string: 'text-[#6EE7B7]',
  comment: 'text-[#71717A] italic',
  number: 'text-[#FDE68A]',
  tag: 'text-[#438BFF]',
  function: 'text-[#93C5FD]',
};

export const HighlightedCode: React.FC<{ code: string }> = ({ code }) => {
  const isTooLarge = code.length > 24000;
  const tokens = React.useMemo(() => (isTooLarge ? [] : tokenizeCode(code)), [code, isTooLarge]);

  if (isTooLarge) {
    return <code className="text-[#F5F5F7]">{code}</code>;
  }

  return (
    <code>
      {tokens.map((tok, i) =>
        tok.type === 'plain' ? (
          <React.Fragment key={i}>{tok.value}</React.Fragment>
        ) : (
          <span key={i} className={TOKEN_CLASSES[tok.type]}>
            {tok.value}
          </span>
        )
      )}
    </code>
  );
};
