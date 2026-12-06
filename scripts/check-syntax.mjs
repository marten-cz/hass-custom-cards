// Syntax check of every card and script using `node --check`.
import { spawnSync } from 'node:child_process';
import { listCardFiles, ROOT } from './lib.mjs';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const files = [
  ...listCardFiles().map((c) => c.file),
  ...readdirSync(join(ROOT, 'scripts')).filter((f) => f.endsWith('.mjs')).map((f) => join(ROOT, 'scripts', f)),
];
let failed = false;
for (const file of files) {
  const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (r.status !== 0) {
    failed = true;
    console.error(`Syntax error in ${file}\n${r.stderr}`);
  }
}
if (failed) process.exit(1);
console.log(`Syntax OK (${files.length} files)`);
