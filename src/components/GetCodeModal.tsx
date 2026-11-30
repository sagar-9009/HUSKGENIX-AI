import React, { useState } from 'react';
import {
  X,
  Copy,
  Check,
  Code2,
} from 'lucide-react';
import { AIStudioConfig, ChatMessage, ModelType } from '../types';
import { HighlightedCode } from '../utils/syntaxHighlight';

interface GetCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: AIStudioConfig;
  modelType: ModelType;
  messages: ChatMessage[];
}

export const GetCodeModal: React.FC<GetCodeModalProps> = ({
  isOpen,
  onClose,
  config,
  modelType,
  messages,
}) => {
  const [tab, setTab] = useState<'typescript' | 'python' | 'curl' | 'json'>('typescript');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const validMessages = messages.filter((m) => m.text && m.text.trim().length > 0);
  const lastUserText =
    [...validMessages].reverse().find((m) => m.role === 'user')?.text ||
    'Explain quantum computing in simple terms';

  const getSnippet = () => {
    const conversationTurns =
      validMessages.length > 0
        ? validMessages.map((m) => ({
            role: m.role === 'model' ? 'model' : 'user',
            text: m.text,
          }))
        : [{ role: 'user', text: lastUserText }];

    const payload = {
      modelType,
      customSystemInstruction:
        config.systemInstruction || 'You are HUSKGENIX powered by RIO 9.0.',
      aiStudioConfig: {
        temperature: config.temperature,
        topP: config.topP,
        maxOutputTokens: config.maxOutputTokens,
        responseMimeType: config.responseMimeType,
        enableWebSearch: config.enableWebSearch,
        enableCodeExecution: config.enableCodeExecution,
        stopSequences: config.stopSequences || [],
        fewShotExamples: config.fewShotExamples || [],
        safetyThreshold: config.safetyThreshold,
      },
      messages: conversationTurns,
    };

    if (tab === 'typescript') {
      return `// HUSKGENIX · Creative Studio API — TypeScript / Node.js
const payload = ${JSON.stringify(payload, null, 2)};

async function runHuskgenix() {
  const response = await fetch('https://your-huskgenix-host.example/api/rio/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    process.stdout.write(decoder.decode(value, { stream: true }));
  }
}

runHuskgenix().catch(console.error);`;
    }

    if (tab === 'python') {
      return `# HUSKGENIX · Creative Studio API — Python (requests)
import json
import requests

payload = ${JSON.stringify(payload, null, 2)}

with requests.post(
    "https://your-huskgenix-host.example/api/rio/chat",
    json=payload,
    stream=True,
) as response:
    for line in response.iter_lines(decode_unicode=True):
        if line and line.startswith("data: "):
            data = line[6:]
            if data != "[DONE]":
                print(json.loads(data).get("text", ""), end="", flush=True)`;
    }

    if (tab === 'curl') {
      return `curl "https://your-huskgenix-host.example/api/rio/chat" \\
  -H "Content-Type: application/json" \\
  -X POST \\
  -d '${JSON.stringify(payload, null, 2)}'`;
    }

    return JSON.stringify(payload, null, 2);
  };

  const codeText = getSnippet();

  const handleCopy = () => {
    navigator.clipboard.writeText(codeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto overscroll-contain rounded-2xl sm:rounded-3xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-2xl p-4 sm:p-6 text-[var(--husk-text)] space-y-4 sm:space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--husk-border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-[#438BFF]/15 text-[#438BFF] dark:text-[#62D9FF] shrink-0">
              <Code2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold tracking-tight flex flex-wrap items-center gap-2">
                <span>Creative Studio · Export API Code</span>
              </h2>
              <p className="text-xs text-[var(--husk-text-muted)]">
                Export your prompt, system instructions, and tuned parameters as ready-to-run API code.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="husk-modal-close"
            aria-label="Close Export API Code"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Language Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--husk-border)] pb-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ['typescript', 'TypeScript / Node.js'],
                ['python', 'Python'],
                ['curl', 'cURL (REST)'],
                ['json', 'JSON Config'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3 py-1.5 rounded-xl text-xs transition-colors whitespace-nowrap ${
                  tab === key
                    ? 'husk-btn-primary'
                    : 'font-semibold bg-[var(--husk-surface-2)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] hover:border-[#438BFF]/45 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Copy Snippet</span>
              </>
            )}
          </button>
        </div>

        {/* Code View Area */}
        <div className="relative">
          <pre className="bg-[#09090B] text-[#F5F5F7] p-3.5 sm:p-4 rounded-2xl border border-[#292930] text-xs font-mono overflow-x-auto max-h-[45dvh] leading-relaxed selection:bg-[#438BFF]/30">
            <HighlightedCode code={codeText} />
          </pre>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--husk-border)] text-xs text-[var(--husk-text-muted)]">
          <span>Endpoint: <strong className="text-[#2563EB] dark:text-[#62D9FF] font-mono">/api/rio/chat</strong></span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl husk-btn-secondary text-xs"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
