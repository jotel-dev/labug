import { EvidenceManifestSchema, Sha256Schema } from './schemas.js';
import { SIGNING_DOMAIN } from './version.js';
import type { EvidenceManifest } from './types.js';

export const MAX_CANONICAL_BYTES = 262_144;

/** Restricted RFC 8785 profile: safe integers only, plain dense JSON, bounded size. */
export function canonicalize(value: unknown): string {
  const ancestors = new Set<object>();
  const encoder = new TextEncoder();
  let nodes = 0;
  let bytes = 0;
  const emit = (text: string): string => {
    bytes += encoder.encode(text).length;
    if (bytes > MAX_CANONICAL_BYTES)
      throw new TypeError('Canonical value exceeds byte limit');
    return text;
  };
  const quote = (text: string): string => {
    if (text.length > MAX_CANONICAL_BYTES || !text.isWellFormed())
      throw new TypeError('Invalid or oversized Unicode string');
    return emit(JSON.stringify(text));
  };
  const visit = (item: unknown, depth: number): string => {
    if (++nodes > 10_000 || depth > 64)
      throw new TypeError('Canonical value exceeds structural limits');
    if (item === null) return emit('null');
    if (typeof item === 'string') return quote(item);
    if (typeof item === 'boolean') return emit(item ? 'true' : 'false');
    if (typeof item === 'number') {
      if (!Number.isSafeInteger(item) || Object.is(item, -0))
        throw new TypeError(
          'Only safe integers excluding negative zero are canonical',
        );
      return emit(String(item));
    }
    if (typeof item !== 'object')
      throw new TypeError('Non-JSON value is not canonical');
    if (ancestors.has(item))
      throw new TypeError('Cyclic value is not canonical');
    ancestors.add(item);
    try {
      if (Array.isArray(item)) {
        if (Object.getPrototypeOf(item) !== Array.prototype)
          throw new TypeError('Expected a plain array');
        if (
          item.length > 10_000 ||
          Reflect.ownKeys(item).length !== item.length + 1
        )
          throw new TypeError('Expected a dense plain array');
        const values: string[] = [];
        const opening = emit('[');
        for (let index = 0; index < item.length; index++) {
          const descriptor = Object.getOwnPropertyDescriptor(
            item,
            String(index),
          );
          if (!descriptor || !('value' in descriptor) || !descriptor.enumerable)
            throw new TypeError('Sparse or accessor arrays are forbidden');
          if (index > 0) values.push(emit(','));
          values.push(visit(descriptor.value, depth + 1));
        }
        return opening + values.join('') + emit(']');
      }
      const prototype: unknown = Object.getPrototypeOf(item);
      if (prototype !== Object.prototype && prototype !== null)
        throw new TypeError('Expected a plain JSON object');
      const descriptors = Object.getOwnPropertyDescriptors(item);
      const keys = Reflect.ownKeys(item);
      if (keys.some((key) => typeof key !== 'string'))
        throw new TypeError('Symbol keys are forbidden');
      const opening = emit('{');
      const entries: string[] = [];
      for (const key of Object.keys(descriptors).sort()) {
        const descriptor = descriptors[key];
        if (!descriptor || !descriptor.enumerable || !('value' in descriptor))
          throw new TypeError('Hidden or accessor properties are forbidden');
        if (entries.length > 0) entries.push(emit(','));
        entries.push(
          quote(key) + emit(':') + visit(descriptor.value, depth + 1),
        );
      }
      return opening + entries.join('') + emit('}');
    } finally {
      ancestors.delete(item);
    }
  };
  return visit(value, 0);
}

export function canonicalManifestBytes(value: unknown): Uint8Array {
  return new TextEncoder().encode(
    canonicalize(EvidenceManifestSchema.parse(value)),
  );
}

/** Accept only the exact stored canonical UTF-8 bytes: no BOM, duplicates or newline. */
export function parseCanonicalManifest(bytes: Uint8Array): EvidenceManifest {
  if (
    bytes.length > MAX_CANONICAL_BYTES ||
    (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
  )
    throw new TypeError('Invalid manifest byte envelope');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const value: unknown = JSON.parse(text);
  const manifest = EvidenceManifestSchema.parse(value);
  if (canonicalize(manifest) !== text)
    throw new TypeError('Manifest bytes are not canonical');
  return manifest;
}

/** Pure Ed25519 signs domain bytes followed by the 32 raw digest bytes, not hex text. */
export function evidenceSigningMessage(digestHex: string): Uint8Array {
  Sha256Schema.parse(digestHex);
  const prefix = new TextEncoder().encode(SIGNING_DOMAIN);
  const message = new Uint8Array(prefix.length + 32);
  message.set(prefix);
  for (let index = 0; index < 32; index++)
    message[prefix.length + index] = Number.parseInt(
      digestHex.slice(index * 2, index * 2 + 2),
      16,
    );
  return message;
}
