import { expect, test } from '@playwright/test';
test('brand assets and raster social preview are served by the application', async ({
  request,
}) => {
  for (const path of [
    '/brand/symbol.svg',
    '/brand/symbol-dark.svg',
    '/brand/wordmark.svg',
    '/brand/wordmark-dark.svg',
    '/brand/social-preview.svg',
    '/icon.svg',
  ]) {
    const response = await request.get('http://127.0.0.1:3000' + path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()['content-type']).toContain('image/svg');
  }
  const social = await request.get('http://127.0.0.1:3000/opengraph-image');
  expect(social.status()).toBe(200);
  expect(social.headers()['content-type']).toContain('image/png');
  expect((await social.body()).subarray(0, 8).toString('hex')).toBe(
    '89504e470d0a1a0a',
  );
});
