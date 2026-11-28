'use client';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
export function DownloadButton({
  bytes,
  filename,
  label = 'Download manifest',
}: {
  bytes: Uint8Array;
  filename: string;
  label?: string;
}) {
  const [message, setMessage] = useState('');
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        onClick={() => {
          try {
            const url = URL.createObjectURL(
              new Blob([new Uint8Array(bytes).buffer], {
                type: 'application/json',
              }),
            );
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = filename;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setMessage('Download prepared');
          } catch {
            setMessage('Download unavailable');
          }
        }}
      >
        <Download aria-hidden="true" />
        {label}
      </Button>
      <span role="status" className="text-xs text-muted-foreground">
        {message}
      </span>
    </span>
  );
}
