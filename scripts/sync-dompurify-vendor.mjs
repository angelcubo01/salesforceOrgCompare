#!/usr/bin/env node
// Copies the DOMPurify ESM build (MPL-2.0 OR Apache-2.0) into vendor/dompurify for the Logi chat renderer.
// The bundle uses no eval / new Function, so it is compatible with script-src 'self'.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'node_modules', 'dompurify');
const destination = resolve(root, 'vendor', 'dompurify');

await mkdir(destination, { recursive: true });
await Promise.all([
  copyFile(resolve(source, 'LICENSE'), resolve(destination, 'LICENSE')),
  copyFile(resolve(source, 'LICENSE-MPL'), resolve(destination, 'LICENSE-MPL'))
]);

const bundle = await readFile(resolve(source, 'dist', 'purify.es.mjs'), 'utf8');
if (/\beval\s*\(|new\s+Function\s*\(/.test(bundle)) {
  throw new Error('DOMPurify usa eval/new Function: incompatible con la CSP de la extension. Revisa la version antes de empaquetar.');
}
const cleaned = bundle.replace(/\n?\/\/# sourceMappingURL=.*\s*$/, '\n');
await writeFile(resolve(destination, 'purify.es.mjs'), cleaned, 'utf8');

console.log('[SFOC] DOMPurify sincronizado en vendor/dompurify.');
