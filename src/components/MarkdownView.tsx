import React, { useState, useMemo } from 'react';
import { marked } from 'marked';
import { ChevronDown, ChevronRight, Brain } from 'lucide-react';
import { InteractiveCodeArtifact } from './InteractiveCodeArtifact';
import { HighlightedCode } from '../utils/syntaxHighlight';
import { RioNeuralThinkingOrb } from './RioNeuralThinkingOrb';
import { copyTextResilient } from '../utils/clipboard';

// Configure marked once at module level
marked.setOptions({
  gfm: true,
  breaks: true,
});

interface MarkdownViewProps {
  content: string;
  isStreaming?: boolean;
  onSaveToProject?: (fileName: string, content: string, language: string) => void;
}

const MarkdownViewComponent: React.FC<MarkdownViewProps> = ({ content, isStreaming, onSaveToProject }) => {
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [showThinking, setShowThinking] = useState(false);

  const handleCopyCode = async (code: string, id: string) => {
    await copyTextResilient(code);
    setCopiedCodeId(id);
    setTimeout(() => setCopiedCodeId(null), 2000);
  };

  const { thinkingContent, mainContent, isActivelyThinking, parts } = useMemo(() => {
    let thinking: string | null = null;
    let bodyText = content;
    let activeThinking = false;

    const closedThinkingMatch = content.match(/<thinking>([\s\S]*?)<\/thinking>/i);
    if (closedThinkingMatch) {
      thinking = closedThinkingMatch[1].trim();
      bodyText = content.replace(/<thinking>[\s\S]*?<\/thinking>/i, '').trim();
    } else if (content.includes('<thinking>')) {
      const startIndex = content.indexOf('<thinking>') + 10;
      thinking = content.slice(startIndex).trim();
      bodyText = '';
      activeThinking = true;
    }

    const renderedParts: Array<
      | { kind: 'html'; key: string; html: string; extraMargin?: boolean }
      | { kind: 'artifact'; key: string; language: string; code: string }
      | { kind: 'streaming-code'; key: string; language: string; code: string }
    > = [];

    const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = codeBlockRegex.exec(bodyText)) !== null) {
      const textBefore = bodyText.slice(lastIndex, match.index);
      if (textBefore.trim()) {
        renderedParts.push({
          kind: 'html',
          key: `text-${lastIndex}`,
          html: marked.parse(textBefore) as string,
          extraMargin: true,
        });
      }

      renderedParts.push({
        kind: 'artifact',
        key: `code-${match.index}`,
        language: match[1] || 'plaintext',
        code: match[2],
      });

      lastIndex = match.index + match[0].length;
    }

    const remainingText = bodyText.slice(lastIndex);
    if (remainingText.trim()) {
      const unclosedMatch = remainingText.match(/```([a-zA-Z0-9_-]*)\n([\s\S]*)$/);
      if (unclosedMatch) {
        const textBeforeUnclosed = remainingText.slice(0, unclosedMatch.index);
        if (textBeforeUnclosed.trim()) {
          renderedParts.push({
            kind: 'html',
            key: 'text-before-unclosed',
            html: marked.parse(textBeforeUnclosed) as string,
            extraMargin: true,
          });
        }
        renderedParts.push({
          kind: 'streaming-code',
          key: 'unclosed-streaming-code',
          language: unclosedMatch[1] || 'code',
          code: unclosedMatch[2],
        });
      } else {
        renderedParts.push({
          kind: 'html',
          key: 'text-end',
          html: marked.parse(remainingText) as string,
        });
      }
    }

    return {
      thinkingContent: thinking,
      mainContent: bodyText,
      isActivelyThinking: activeThinking,
      parts: renderedParts,
    };
  }, [content]);

  return (
    <div className="space-y-2 min-w-0 max-w-full">
      {/* RIO 9.0 Thinking Expander */}
      {thinkingContent !== null && (
        <div className="mb-4 rounded-2xl border border-[var(--husk-border)] bg-[var(--husk-surface)] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowThinking(!showThinking)}
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-[#2563EB] dark:text-[#62D9FF] hover:bg-[#438BFF]/10 transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              {isActivelyThinking && isStreaming ? (
                <RioNeuralThinkingOrb size="sm" variant="compact" statusText="" />
              ) : (
                <Brain className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
              )}
              <span className="truncate">
                {isActivelyThinking && isStreaming
                  ? 'Thinking...'
                  : `RIO 9.0 Thought Process (${thinkingContent.length} chars)`}
              </span>
            </div>
            {showThinking || isActivelyThinking ? (
              <ChevronDown className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
            )}
          </button>

          {(showThinking || isActivelyThinking) && (
            <div className="px-4 py-3 border-t border-[var(--husk-border)] text-xs font-mono text-[var(--husk-text-secondary)] bg-[var(--husk-surface-2)] whitespace-pre-wrap break-words leading-relaxed max-h-80 overflow-y-auto">
              {thinkingContent}
            </div>
          )}
        </div>
      )}

      {/* Main Response Output */}
      {mainContent.trim() ? (
        parts.length > 0 ? (
          parts.map((part) => {
            if (part.kind === 'html') {
              return (
                <div
                  key={part.key}
                  className={`markdown-body ${part.extraMargin ? 'mb-3' : 'mb-2'} text-sm sm:text-[15px] leading-relaxed min-w-0 max-w-full`}
                  dangerouslySetInnerHTML={{ __html: part.html }}
                />
              );
            }
            if (part.kind === 'artifact') {
              return (
                <InteractiveCodeArtifact
                  key={part.key}
                  language={part.language}
                  code={part.code}
                  codeId={part.key}
                  copied={copiedCodeId === part.key}
                  onCopy={() => handleCopyCode(part.code, part.key)}
                  isStreaming={isStreaming}
                  onSaveToProject={onSaveToProject}
                />
              );
            }
            return (
              <div
                key={part.key}
                className="my-4 rounded-2xl border border-[#292930] bg-[#0D0D10] overflow-hidden text-sm shadow-lg w-full max-w-full min-w-0"
              >
                <div className="flex items-center justify-between px-3.5 py-2 bg-[#18181D] border-b border-[#292930] text-xs text-[#A1A1AA]">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[#62D9FF]">
                    {part.language}
                  </span>
                  <span className="text-[#438BFF] text-xs font-medium flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#62D9FF] husk-typing-dot" />
                    <span>Streaming code...</span>
                  </span>
                </div>
                <pre className="p-4 overflow-x-auto text-[#F5F5F7] font-mono text-[13px] leading-relaxed max-h-[450px]">
                  <HighlightedCode code={part.code} />
                </pre>
              </div>
            );
          })
        ) : (
          <div
            className="markdown-body text-sm sm:text-[15px] leading-relaxed min-w-0 max-w-full"
            dangerouslySetInnerHTML={{ __html: marked.parse(mainContent) as string }}
          />
        )
      ) : isActivelyThinking && isStreaming ? (
        <div className="py-1.5">
          <RioNeuralThinkingOrb size="md" phase="thinking" statusText="Thinking..." />
        </div>
      ) : null}
    </div>
  );
};

export const MarkdownView = React.memo(MarkdownViewComponent);
