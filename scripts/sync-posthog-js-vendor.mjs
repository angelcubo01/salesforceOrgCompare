#!/usr/bin/env node
// Copies the posthog-js browser bundles (Apache-2.0) into vendor/posthog-js/dist so the extension
// ships the same version pinned in package.json. The bundles must not use eval / new Function,
// so they remain compatible with the extension CSP (script-src 'self').
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'node_modules', 'posthog-js', 'dist');
const destination = resolve(root, 'vendor', 'posthog-js', 'dist');

// Bundle name -> whether its source map is shipped alongside it (same layout as the previous vendor copy).
const files = [
  { name: 'array.no-external.js', withMap: true },
  { name: 'module.no-external.js', withMap: true },
  { name: 'surveys.js', withMap: false }
];

await mkdir(destination, { recursive: true });

for (const { name, withMap } of files) {
  const bundle = await readFile(resolve(source, name), 'utf8');
  if (/\beval\s*\(|new\s+Function\s*\(/.test(bundle)) {
    throw new Error(`posthog-js/${name} usa eval/new Function: incompatible con la CSP de la extension. Revisa la version antes de empaquetar.`);
  }
  await copyFile(resolve(source, name), resolve(destination, name));
  if (withMap) {
    await copyFile(resolve(source, `${name}.map`), resolve(destination, `${name}.map`));
  }
}

console.log('[SFOC] posthog-js sincronizado en vendor/posthog-js/dist.');
