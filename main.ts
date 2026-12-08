// Vantage Token Radar — Node 22 deterministic runner (standard library only).
// Reads /input/snapshot.json, executes the exact shared dashboard/model.js engine,
// writes /output/board.json and /output/data.js, copies dashboard/ & screenshots/,
// and builds /output/dossier.json byte-for-byte via vendor/makefun-board.ts.

import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildDossier, PLAIN_NAME } from './vendor/makefun-board.ts';

const requireModel = createRequire(import.meta.url);
const VantageModel = requireModel('./dashboard/model.js');
const REPO_ROOT = fileURLToPath(new URL('.', import.meta.url));

const GATE_CAPS = {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 524_288 },
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
};
const MAX_BOARD_BYTES = 8 * 1024 * 1024;
const MAX_DOSSIER_BYTES = 1_572_864;

function listPlainFiles(dirPath: string): string[] {
  const entries = readdirSync(dirPath, { withFileTypes: true });
  const names: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (!entry.isFile() || !PLAIN_NAME.test(entry.name)) {
      throw new Error(`Invalid file in ${dirPath}: ${entry.name}`);
    }
    names.push(entry.name);
  }
  return names.sort();
}

function mirrorDirectory(folderName: string, fileNames: string[], outDir: string): void {
  const destDir = join(outDir, folderName);
  mkdirSync(destDir, { recursive: true });
  for (const existing of listPlainFiles(destDir)) {
    if (!fileNames.includes(existing)) {
      throw new Error(`Stale file in ${destDir}: ${existing}. Use a clean output directory.`);
    }
  }
  for (const name of fileNames) {
    copyFileSync(join(REPO_ROOT, folderName, name), join(destDir, name));
  }
}

function runPipeline(): void {
  const { values } = parseArgs({
    options: {
      input: { type: 'string' },
      output: { type: 'string' },
      'prep-only': { type: 'boolean' },
    },
  });

  let inputPath = resolve(values.input ?? '/input');
  if (lstatSync(inputPath).isDirectory()) {
    inputPath = join(inputPath, 'snapshot.json');
  }
  const outDir = resolve(values.output ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
  if (outDir === resolve(REPO_ROOT)) {
    throw new Error('Output directory must differ from the repository root.');
  }

  const snapshot = JSON.parse(readFileSync(inputPath, 'utf8'));
  const radar = VantageModel.buildFullRadar(snapshot);
  const boardPayload = JSON.stringify({ rows: radar.boardRows }) + '\n';

  if (Buffer.byteLength(boardPayload, 'utf8') > MAX_BOARD_BYTES) {
    throw new Error('board.json exceeds the 8 MiB gate limit.');
  }
  if (radar.ledger.total !== snapshot.protocols.length) {
    throw new Error('Ledger count mismatch against snapshot.protocols.');
  }

  const boardCheck = {
    count: radar.boardRows.length,
    watchlist_count: snapshot.watchlist.length,
    checksum: createHash('sha256').update(boardPayload).digest('hex'),
    rows: radar.boardRows.map((row: { slug: string; rank: number; implied_value_usd: number }) => [
      row.slug,
      row.rank,
      row.implied_value_usd,
    ]),
  };

  const dashFiles = listPlainFiles(join(REPO_ROOT, 'dashboard'));
  const dashBytes = dashFiles.reduce((acc, f) => acc + lstatSync(join(REPO_ROOT, 'dashboard', f)).size, 0);
  if (dashBytes >= 64_500) {
    throw new Error(`Dashboard source (${dashBytes} bytes) risks exceeding the 65,536-byte dossier budget.`);
  }

  let shotFiles: string[] = [];
  if (!values['prep-only']) {
    const shotsRoot = join(REPO_ROOT, 'screenshots');
    shotFiles = existsSync(shotsRoot) ? listPlainFiles(shotsRoot) : [];
    if (shotFiles.length < 3 || shotFiles.length > 4) {
      throw new Error(`Expected 3–4 screenshots in screenshots/, found ${shotFiles.length}.`);
    }
  }

  mkdirSync(outDir, { recursive: true });
  mirrorDirectory('dashboard', dashFiles, outDir);
  writeFileSync(join(outDir, 'board.json'), boardPayload, 'utf8');
  writeFileSync(
    join(outDir, 'data.js'),
    'window.VANTAGE_INPUT=' + JSON.stringify({ snapshot, boardCheck }) + ';\n',
    'utf8'
  );

  let dossierStatus = 'dossier skipped (--prep-only)';
  if (!values['prep-only']) {
    mirrorDirectory('screenshots', shotFiles, outDir);
    const dossierBytes = buildDossier(outDir, GATE_CAPS);
    if (dossierBytes.byteLength > MAX_DOSSIER_BYTES) {
      throw new Error(`dossier.json (${dossierBytes.byteLength} bytes) exceeds 1.5 MiB limit.`);
    }
    const parsedDossier = JSON.parse(Buffer.from(dossierBytes).toString('utf8'));
    if (parsedDossier.text.includes('[Cut at ')) {
      throw new Error('Dossier text was truncated at 65,536 bytes.');
    }
    writeFileSync(join(outDir, 'dossier.json'), dossierBytes);
    dossierStatus = `dossier ${dossierBytes.byteLength} bytes (text ${Buffer.byteLength(parsedDossier.text, 'utf8')}/65536, cut: no)`;
  }

  process.stdout.write(
    `Vantage Token Radar: ${radar.ledger.ranked} ranked (${radar.ledger.watchlist}/${snapshot.watchlist.length} watchlist), ` +
    `${radar.ledger.total} accounted, dashboard ${dashBytes} bytes, ${dossierStatus}\n`
  );
}

try {
  runPipeline();
} catch (err) {
  process.stderr.write('Vantage error: ' + (err instanceof Error ? err.message : String(err)) + '\n');
  process.exitCode = 1;
}
