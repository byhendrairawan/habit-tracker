import { afterEach, beforeAll } from 'vitest';
import { cleanup } from '@testing-library/react';
afterEach(() => {
  cleanup();
  localStorage.clear();
});
// Dialog dimuat terpisah di aplikasi; di sini diambil dulu supaya tampil seketika saat dibuka.
beforeAll(async () => { await (await import('../src/lib/parts')).preloadParts(); });
