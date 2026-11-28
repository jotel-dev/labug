import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
export const alt =
  'Labug — Find it. Fix it. Prove it. Independent testing and reproducible evidence.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export default async function SocialImage() {
  const font = new Uint8Array(
    await readFile(
      join(
        process.cwd(),
        'node_modules/geist/dist/fonts/geist-sans/Geist-SemiBold.ttf',
      ),
    ),
  ).buffer;
  return new ImageResponse(
    <div
      style={{
        background: 'white',
        color: '#181b22',
        display: 'flex',
        flexDirection: 'column',
        padding: 64,
        width: '100%',
        height: '100%',
        fontFamily: 'Geist',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          fontSize: 32,
          color: '#1d4ed8',
        }}
      >
        <svg
          width="42"
          height="42"
          viewBox="0 0 32 32"
          fill="none"
          stroke="#1d4ed8"
          strokeWidth="2.6"
        >
          <path d="M11 5H5V27H11M21 5H27V27H21M10 21H15V12H22M19 9H24V14" />
        </svg>
        <span>labug</span>
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          marginTop: 70,
          fontSize: 78,
          letterSpacing: '-4px',
          lineHeight: 1.12,
        }}
      >
        <span>Find it. Fix it.</span>
        <span style={{ color: '#1d4ed8' }}>Prove it.</span>
      </div>
      <div
        style={{
          display: 'flex',
          marginTop: 28,
          fontSize: 25,
          color: '#5b6474',
        }}
      >
        Independent testing. Reproducible evidence. Human-reviewed fixes.
      </div>
      <div
        style={{
          display: 'flex',
          marginTop: 'auto',
          paddingTop: 25,
          borderTop: '1px solid #e2e5eb',
          fontSize: 18,
          color: '#5b6474',
        }}
      >
        Evidence integrity on Stellar testnet. Tests and human review establish
        the limits.
      </div>
    </div>,
    { ...size, fonts: [{ name: 'Geist', data: font, weight: 600 }] },
  );
}
