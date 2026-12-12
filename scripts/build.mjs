// Gera: dist/cli.js (executável do Node) e docs/ (playground pro GitHub Pages).
import { build } from 'esbuild';
import { chmodSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

mkdirSync('dist', { recursive: true });

// 1) CLI num arquivo só
await build({
  entryPoints: ['src/cli.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  outfile: 'dist/cli.js',
  banner: { js: '#!/usr/bin/env node' },
});
chmodSync('dist/cli.js', 0o755);

// 2) a linguagem inteira pro navegador (window.TaLigado)
await build({
  entryPoints: ['src/web.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'TaLigado',
  target: 'es2020',
  minify: true,
  outfile: 'docs/taligado.js',
});

// 3) os exemplos da pasta examples/ viram o menu do playground
const examples = Object.fromEntries(
  readdirSync('examples')
    .filter((f) => f.endsWith('.tl'))
    .sort()
    .map((f) => [f.slice(0, -3), readFileSync(`examples/${f}`, 'utf8')]),
);
writeFileSync('docs/examples.js', `window.TA_EXAMPLES = ${JSON.stringify(examples, null, 1)};\n`);

console.log('build ok: dist/cli.js, docs/taligado.js, docs/examples.js');
