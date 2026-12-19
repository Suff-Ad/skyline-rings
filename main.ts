// Skyline Rings hand-in program.
//
// Node 22 runs this file directly (erasable TypeScript, standard library
// only, no build step and no install). It assembles the entry the scorer
// expects: the playable game tree, the screenshot renders, and the
// dossier that make.fun's own library derives from those two trees.
//
// Where the entry lands:
//   MAKEFUN_OUTPUT_DIR when set, otherwise /output.
//
// What lands there:
//   game/         copied from beside this file
//   screenshots/  copied from beside this file
//   dossier.json  buildDossier(outputDir, caps) written as raw bytes

import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// The caps this bounty is scored under. text_max_bytes shapes the
// dossier text; the remaining caps make this program refuse exactly
// where the scorer would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Copy one entry tree (game/ or screenshots/) next to this file into
// the output directory, creating the destination as needed.
function stageTree(name: string): void {
  cpSync(join(here, name), join(outDir, name), { recursive: true });
}

function handIn(): void {
  mkdirSync(outDir, { recursive: true });
  stageTree('game');
  stageTree('screenshots');
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
}

try {
  handIn();
} catch (err) {
  // A DossierError names the cap or input the scorer would refuse on;
  // surface its message verbatim so the refusal is easy to act on.
  const detail =
    err instanceof DossierError
      ? `dossier refused: ${err.message}`
      : err instanceof Error
        ? `hand-in failed: ${err.message}`
        : `hand-in failed: ${String(err)}`;
  console.error(detail);
  process.exit(1);
}
