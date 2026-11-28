'use client';
import { useEffect, useState } from 'react';
export type Resource<T> =
  | { state: 'loading' }
  | { state: 'ready'; value: T }
  | { state: 'error'; error: unknown };
export function useResource<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
) {
  const [result, setResult] = useState<{ key: string; data: Resource<T> }>({
    key,
    data: { state: 'loading' },
  });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    load(controller.signal).then(
      (value) => {
        if (active) setResult({ key, data: { state: 'ready', value } });
      },
      (error: unknown) => {
        if (active) setResult({ key, data: { state: 'error', error } });
      },
    );
    return () => {
      active = false;
      controller.abort();
    };
  }, [key, load, revision]);
  return {
    result:
      result.key === key ? result.data : ({ state: 'loading' } as Resource<T>),
    retry: () => {
      setResult({ key, data: { state: 'loading' } });
      setRevision((value) => value + 1);
    },
  };
}
