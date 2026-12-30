import { build } from 'esbuild';
import { copyFile,access } from 'node:fs/promises';
const checkOnly=process.argv.includes('--check');
if (!checkOnly) await access('dist/index.html');
await build({entryPoints:['scripts/firebase-check/page.mjs'],write:!checkOnly,bundle:true,minify:true,platform:'browser',format:'esm',outfile:'dist/identity.js'});
if (!checkOnly) await copyFile('scripts/firebase-check/identity.html','dist/identity.html');
