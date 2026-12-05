import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000
};

function copyGameAndScreenshots(): void {
  const srcGame = join(import.meta.dirname, 'game');
  const srcShots = join(import.meta.dirname, 'screenshots');
  const dstGame = join(OUT_DIR, 'game');
  const dstShots = join(OUT_DIR, 'screenshots');

  if (!existsSync(srcGame)) throw new Error('game/ not found beside main.ts');
  mkdirSync(dstGame, { recursive: true });
  cpSync(srcGame, dstGame, { recursive: true });

  if (existsSync(srcShots)) {
    mkdirSync(dstShots, { recursive: true });
    cpSync(srcShots, dstShots, { recursive: true });
  }
}

function main(): void {
  try {
    copyGameAndScreenshots();
    const dossier = buildDossier(OUT_DIR, CAPS);
    writeFileSync(join(OUT_DIR, 'dossier.json'), dossier);
    console.log('Dossier written to', join(OUT_DIR, 'dossier.json'));
  } catch (err) {
    if (err instanceof DossierError) {
      console.error('DossierError:', err.message);
      if (err.limit) console.error('Limit:', err.limit);
      process.exit(1);
    }
    throw err;
  }
}

main();