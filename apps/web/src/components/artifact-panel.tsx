'use client';
import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import { useResource } from '@/components/use-resource';
import { CodeView } from '@/components/code-view';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/product-ui';
import type { ProductServices } from '@/lib/product-services';
import { checkedArtifact, type Artifact } from '@/lib/browser-evidence';
import { diffSides } from '@/lib/event-view';

export function ArtifactPanel({
  artifact,
  services,
  title,
  diff = false,
}: {
  artifact: Artifact | null;
  services: ProductServices;
  title: string;
  diff?: boolean;
}) {
  const [split, setSplit] = useState(false);
  const load = useCallback(async () => {
    if (!artifact) return null;
    if (artifact.bytes > 1_048_576)
      throw new Error('This artifact exceeds the 1 MiB inline display limit.');
    const bytes = await services.readArtifact(artifact);
    if (!bytes) return null;
    await checkedArtifact(artifact, bytes);
    return artifact.mediaType === 'image/png'
      ? URL.createObjectURL(
          new Blob([new Uint8Array(bytes).buffer], { type: 'image/png' }),
        )
      : new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }, [artifact, services]);
  const { result, retry } = useResource(
    `${title}:${artifact?.sha256 ?? 'none'}`,
    load,
  );
  const objectUrl =
    artifact?.mediaType === 'image/png' && result.state === 'ready'
      ? result.value
      : null;
  useEffect(
    () => () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    },
    [objectUrl],
  );
  if (result.state === 'loading')
    return (
      <p className="py-4 text-xs text-muted-foreground" role="status">
        Loading {title}…
      </p>
    );
  if (result.state === 'error')
    return (
      <div role="alert">
        <Notice>
          Artifact unavailable or its bytes could not be verified. No content is
          displayed.
          <Button className="mt-3" variant="outline" onClick={retry}>
            Retry artifact
          </Button>
        </Notice>
      </div>
    );
  if (result.value === null)
    return (
      <p className="rounded-md border border-dashed p-5 text-sm leading-6 text-muted-foreground">
        {artifact
          ? 'Artifact content is unavailable. Delivery from the trusted evidence store has not been connected.'
          : `${title} was not supplied.`}
      </p>
    );
  if (artifact?.mediaType === 'image/png')
    return (
      <Image
        src={result.value}
        width={1200}
        height={800}
        alt="Reproduction screenshot supplied with the evidence"
        className="h-auto max-w-full rounded-md border object-contain"
        unoptimized
      />
    );
  const sides = diff ? diffSides(result.value) : null;
  return (
    <div className="min-w-0 space-y-3">
      {diff && sides && (
        <Button
          variant="outline"
          size="sm"
          aria-pressed={split}
          onClick={() => setSplit(!split)}
        >
          {split ? 'Unified diff' : 'Before / after'}
        </Button>
      )}
      {split && sides ? (
        <div className="grid min-w-0 gap-4 xl:grid-cols-2">
          <CodeView title="Before — supplied hunk" text={sides.before} />
          <CodeView title="After — supplied hunk" text={sides.after} />
        </div>
      ) : (
        <CodeView title={title} text={result.value} diff={diff} />
      )}
      <p className="break-all font-mono text-[10px] leading-5 text-muted-foreground">
        {artifact?.sha256} · {artifact?.bytes} bytes · content hash checked
      </p>
    </div>
  );
}
