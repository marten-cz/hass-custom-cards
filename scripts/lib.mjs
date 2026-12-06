import { readdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Every card lives in cards/<name>/<name>.js */
export function listCardFiles() {
  const dir = join(ROOT, 'cards');
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => ({ name: d.name, file: join(dir, d.name, `${d.name}.js`) }))
    .filter((c) => existsSync(c.file));
}
