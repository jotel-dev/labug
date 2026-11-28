'use client';
import { useState } from 'react';
import { codeTokens } from '@/lib/code-tokens';
import { CopyButton } from '@/components/copy-button';
import { Button } from '@/components/ui/button';
export function CodeView({
  text,
  title,
  diff = false,
}: {
  text: string;
  title: string;
  diff?: boolean;
}) {
  const [wrap, setWrap] = useState(true);
  return (
    <section
      className="min-w-0 overflow-hidden rounded-md border"
      aria-label={title}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted px-3 py-1">
        <h3 className="break-all font-mono text-xs">{title}</h3>
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setWrap(!wrap)}
            aria-pressed={wrap}
          >
            {wrap ? 'Unwrap lines' : 'Wrap lines'}
          </Button>
          <CopyButton value={text} label={`Copy ${title}`} />
        </div>
      </div>
      <pre
        className={`max-h-[32rem] overflow-auto p-4 font-mono text-xs leading-6 ${wrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'}`}
        tabIndex={0}
        aria-label={`${title} code`}
      >
        <code>
          {text.split('\n').map((line, i) => (
            <span
              className={`block min-h-6 ${diff && line.startsWith('+') && !line.startsWith('+++') ? 'bg-emerald-50 text-emerald-900' : diff && line.startsWith('-') && !line.startsWith('---') ? 'bg-red-50 text-red-900' : ''}`}
              key={i}
            >
              {codeTokens(line).map((token, j) => (
                <span className={token.tone} key={j}>
                  {token.text}
                </span>
              ))}
            </span>
          ))}
        </code>
      </pre>
    </section>
  );
}
