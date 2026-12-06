// Builds dist/:
//   dist/<card>.js                      each card on its own
//   dist/custom-home-assistant-cards.js all cards in one file (what HACS installs)
// No bundler needed: each card is wrapped in its own block scope and its
// `export` keywords are removed, so cards cannot clash with each other.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { listCardFiles, ROOT } from './lib.mjs';

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const dist = join(ROOT, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const header = `/*! ${pkg.name} v${pkg.version} | ${pkg.license} */\n`;
let bundle = header;
for (const { name, file } of listCardFiles()) {
  const source = readFileSync(file, 'utf8');
  writeFileSync(join(dist, `${name}.js`), header + source);
  const body = source.replace(/^export\s+/gm, '');
  bundle += `\n/* --- ${name} --- */\n{\n${body}\n}\n`;
}
writeFileSync(join(dist, `${pkg.name}.js`), bundle);
console.log(`Built dist/${pkg.name}.js`);
