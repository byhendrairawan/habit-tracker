import { defineConfig } from 'tsup';

export default defineConfig({
  // index: server biasa (Docker/VPS); vercel: handler fungsi serverless.
  entry: ['src/index.ts', 'src/vercel.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  outDir: 'dist',
  clean: true,
  // @habit/core berupa source TypeScript, jadi dibundel ke dalam server.
  noExternal: ['@habit/core'],
  // node:sqlite hanya tersedia dengan prefix node:
  removeNodeProtocol: false,
});
