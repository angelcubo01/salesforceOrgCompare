#!/usr/bin/env node
// Copies the marked ESM build (MIT) into vendor/marked for the Logi chat renderer.
// The bundle uses no eval / new Function, so it is compatible with script-src 'self'.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'node_modules', 'marked');
const destination = resolve(root, 'vendor', 'marked');

await mkdir(destination, { recursive: true });
await copyFile(resolve(source, 'LICENSE'), resolve(destination, 'LICENSE'));

const bundle = await readFile(resolve(source, 'lib', 'marked.esm.js'), 'utf8');
if (/\beval\s*\(|new\s+Function\s*\(/.test(bundle)) {
  throw new Error('marked usa eval/new Function: incompatible con la CSP de la extension. Revisa la version antes de empaquetar.');
}
// The .map file is not shipped; drop the dangling reference so DevTools does not request it.
const cleaned = bundle.replace(/\n?\/\/# sourceMappingURL=.*\s*$/, '\n');
await writeFile(resolve(destination, 'marked.esm.js'), cleaned, 'utf8');

console.log('[SFOC] marked sincronizado en vendor/marked.');
