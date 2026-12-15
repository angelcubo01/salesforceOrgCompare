import { copyFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const destination = resolve(root, 'vendor/flow-graph');
await mkdir(destination, { recursive: true });

await Promise.all([
  build({
    absWorkingDir: root,
    stdin: {
      resolveDir: root,
      contents: "export { default as cytoscape } from 'cytoscape'; export { default as dagre } from '@dagrejs/dagre';"
    },
    outfile: resolve(destination, 'flow-graph.mjs'),
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'chrome121',
    legalComments: 'eof'
  }),
  copyFile(
    resolve(root, 'node_modules/@dagrejs/dagre/dist/dagre.esm.js.LEGAL.txt'),
    resolve(destination, 'dagre.esm.js.LEGAL.txt')
  ),
  ...['cytoscape', '@dagrejs/dagre', '@dagrejs/graphlib'].map(name =>
    copyFile(resolve(root, 'node_modules', name, 'LICENSE'), resolve(destination, `LICENSE-${name.split('/').at(-1)}`))
  )
]);
