'use client';
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
export function CopyButton({
  value,
  label = 'Copy value',
}: {
  value: string;
  label?: string;
}) {
  const [feedback, setFeedback] = useState('');
  return (
    <span className="inline-flex shrink-0 items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={label}
        title={label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setFeedback('Copied');
          } catch {
            setFeedback('Copy unavailable; select the text.');
          }
        }}
      >
        {feedback === 'Copied' ? (
          <Check aria-hidden="true" />
        ) : (
          <Copy aria-hidden="true" />
        )}
      </Button>
      <span role="status" className="text-xs text-muted-foreground">
        {feedback}
      </span>
    </span>
  );
}
