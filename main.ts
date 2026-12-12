// TIDEMAPPER courier. Pure Node standard library, no browser and no
// network at run time: the static game and its four screenshots are copied
// byte-for-byte into the output directory, verified by hash, and the
// dossier is written by the kit's own builder so its bytes match the gate.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

// Paths resolve from this file, so the courier works from any directory.
const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const SCREENSHOTS = [
  '01-cover-sluice-trade.jpg',
  '02-shortcut-open.jpg',
  '03-beacon-stair-deep.jpg',
  '04-beacon-reached.jpg',
];

function sha256Of(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function copyTree(name: string): void {
  const source = join(repoRoot, name);
  if (!existsSync(source)) throw new Error('missing entry directory: ' + name);
  cpSync(source, join(outputDir, name), { recursive: true });
}

function verifyShippedBytes(): void {
  if (!existsSync(join(outputDir, 'game', 'index.html'))) {
    throw new Error('game/index.html did not reach the output');
  }
  for (const name of SCREENSHOTS) {
    const original = join(repoRoot, 'screenshots', name);
    const shipped = join(outputDir, 'screenshots', name);
    if (!existsSync(shipped)) throw new Error('missing screenshot: ' + name);
    if (sha256Of(original) !== sha256Of(shipped)) {
      throw new Error('screenshot changed in transit: ' + name);
    }
  }
}

mkdirSync(outputDir, { recursive: true });
for (const stale of ['game', 'screenshots', 'dossier.json']) {
  rmSync(join(outputDir, stale), { recursive: true, force: true });
}
copyTree('game');
copyTree('screenshots');
verifyShippedBytes();

const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log('TIDEMAPPER shipped game/ + ' + SCREENSHOTS.length +
  ' screenshots + dossier.json (' + dossier.length + ' bytes) to ' + outputDir);
