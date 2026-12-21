import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const GRADIENT_PATTERN =
  /\b(?:linear|radial|conic|repeating-linear|repeating-radial)-gradient\s*\(/i;

const workspace = await realpath(process.cwd());
const tempDir = await mkdtemp(join(workspace, '.prerender-'));

try {
  await build({
    build: {
      ssr: 'src/entry-server.tsx',
      outDir: tempDir,
      copyPublicDir: false,
      rolldownOptions: { output: { entryFileNames: 'entry.mjs' } },
    },
  });

  const { render } = await import(pathToFileURL(join(tempDir, 'entry.mjs')).href);
  const markup = render();

  await build();

  const indexPath = join(workspace, 'dist', 'index.html');
  const marker = '<!--maasp-app-->';
  const html = await readFile(indexPath, 'utf8');
  if (!html.includes(marker)) {
    throw new Error('Missing prerender marker in dist/index.html');
  }
  await writeFile(
    indexPath,
    html.replace(marker, () => markup),
    'utf8',
  );

  const assetsDir = join(workspace, 'dist', 'assets');
  const entries = await readdir(assetsDir);
  for (const name of entries) {
    if (!name.endsWith('.css')) continue;
    const css = await readFile(join(assetsDir, name), 'utf8');
    if (GRADIENT_PATTERN.test(css)) {
      throw new Error(`CSS gradient forbidden by brand spec: dist/assets/${name}`);
    }
  }
  console.log('[build-site] prerendered dist/index.html and verified zero CSS gradients.');
} finally {
  if ((await realpath(tempDir)) === tempDir && dirname(tempDir) === workspace) {
    await rm(tempDir, { recursive: true, force: true });
  }
}
