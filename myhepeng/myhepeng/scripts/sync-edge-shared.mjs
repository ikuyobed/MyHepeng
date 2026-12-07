#!/usr/bin/env node
// Menyalin kode bersama (domain + skema) ke supabase/functions/_shared agar Edge Functions (Deno)
// memakai satu sumber kebenaran yang sama dengan web & mobile. Jalankan sebelum serve/deploy.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const targets = [
  ['packages/domain/src', 'supabase/functions/_shared/domain'],
  ['packages/shared/src', 'supabase/functions/_shared/shared'],
];

const keep = (src) => !/\.test\.ts$/.test(src) && !/\.gitkeep$/.test(src);
let files = 0;
for (const [from, to] of targets) {
  const dest = join(root, to);
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(join(root, from), dest, { recursive: true, filter: keep });
  const count = (d) => readdirSync(d).reduce((n, f) => {
    const p = join(d, f);
    return n + (statSync(p).isDirectory() ? count(p) : 1);
  }, 0);
  files += count(dest);
}
writeFileSync(
  join(root, 'supabase/functions/_shared/README.md'),
  'GENERATED oleh scripts/sync-edge-shared.mjs — jangan edit di sini; ubah di packages/domain atau packages/shared.\n',
);
console.log(`sync-edge-shared: ${files} file disalin`);
if (!existsSync(join(root, 'supabase/functions/api/index.ts'))) console.warn('peringatan: functions/api belum ada');
