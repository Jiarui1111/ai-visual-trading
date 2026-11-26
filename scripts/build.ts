import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const output = resolve(root, 'dist');
const publicDir = resolve(output, 'public');

await rm(output, { recursive: true, force: true });
await mkdir(publicDir, { recursive: true });

await Promise.all([
  build({entryPoints:[resolve(root,'src/client/withdrawalAdmin/main.ts')],outfile:resolve(publicDir,'withdrawal-admin.js'),bundle:true,format:'esm',target:'es2022'}),
  build({entryPoints:[resolve(root,'src/client/admin/main.ts')],outfile:resolve(publicDir,'admin.js'),bundle:true,format:'esm',target:'es2022'}),
  copyFile(resolve(root,'src/client/admin/index.html'),resolve(publicDir,'admin.html')),
  copyFile(resolve(root,'src/client/admin/styles.css'),resolve(publicDir,'admin.css')),
  copyFile(resolve(root,'src/client/withdrawalAdmin/index.html'),resolve(publicDir,'withdrawal-admin.html')),
  copyFile(resolve(root,'src/client/withdrawalAdmin/styles.css'),resolve(publicDir,'withdrawal-admin.css')),
  build({
    entryPoints: [resolve(root, 'src/client/main.ts')],
    outfile: resolve(publicDir, 'app.js'),
    bundle: true,
    format: 'esm',
    target: 'es2022',
    minify: false,
  }),
  build({
    entryPoints: [resolve(root, 'src/server/index.ts')],
    outfile: resolve(output, 'server.js'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    packages: 'external',
  }),
  copyFile(resolve(root, 'index.html'), resolve(publicDir, 'index.html')),
  copyFile(resolve(root, 'src/client/styles.css'), resolve(publicDir, 'styles.css')),
  copyFile(resolve(root, 'src/client/account/styles.css'), resolve(publicDir, 'account.css')),
  copyFile(resolve(root, 'src/client/workspace/styles.css'), resolve(publicDir, 'workspace.css')),
  copyFile(resolve(root, 'src/client/i18n/styles.css'), resolve(publicDir, 'i18n.css')),
  copyFile(resolve(root, 'src/client/assets/brand-mark.svg'), resolve(publicDir, 'brand-mark.svg')),
  copyFile(resolve(root, 'src/client/assets/brand-mark-light.svg'), resolve(publicDir, 'brand-mark-light.svg')),
  copyFile(resolve(root, 'src/client/assets/apple-touch-icon.png'), resolve(publicDir, 'apple-touch-icon.png')),
]);

console.log('Built client and server in dist/');
