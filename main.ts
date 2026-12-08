import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { buildDossier, PLAIN_NAME } from './vendor/makefun-board.ts';

const require = createRequire(import.meta.url);
const VantageModel = require('./dashboard/model.js');
const root = fileURLToPath(new URL('.', import.meta.url));
const caps = { text_max_bytes: 65536, screenshots: { max: 4, max_bytes: 524288 }, dashboard: { max_files: 400, max_bytes: 4194304 } };

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).filter(e => !e.name.startsWith('.')).map(e => {
    if (!e.isFile() || !PLAIN_NAME.test(e.name)) throw Error('Unexpected entry in ' + dir + ': ' + e.name);
    return e.name;
  }).sort();
}

function copyAssets(name: string, names: string[], out: string) {
  const target = join(out, name);
  mkdirSync(target, { recursive: true });
  if (files(target).some(n => !names.includes(n))) throw Error('Unexpected files in ' + target + '. Select a fresh output directory.');
  for (const n of names) copyFileSync(join(root, name, n), join(target, n));
}

function run() {
  const { values } = parseArgs({ options: { input: { type: 'string' }, output: { type: 'string' }, 'prep-only': { type: 'boolean' } } });
  let input = resolve(values.input ?? '/input');
  if (lstatSync(input).isDirectory()) input = join(input, 'snapshot.json');
  const out = resolve(values.output ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
  if (out === resolve(root)) throw Error('Select an output directory separate from the source.');
  const snapshot = JSON.parse(readFileSync(input, 'utf8'));
  const { boardRows, ledger } = VantageModel.buildFullRadar(snapshot);
  const board = JSON.stringify({ rows: boardRows });
  if (Buffer.byteLength(board) > 8*1024*1024 || ledger.total !== snapshot.protocols.length) throw Error('Board exceeds gate bounds');
  const check = { count: boardRows.length, watchlist_count: snapshot.watchlist.length,
    checksum: createHash('sha256').update(board).digest('hex'),
    rows: boardRows.map((r: {slug:string, rank:number, implied_value_usd:number}) => [r.slug, r.rank, r.implied_value_usd]) };
  const dash = files(join(root, 'dashboard'));
  const bytes = dash.reduce((n, f) => n + lstatSync(join(root, 'dashboard', f)).size, 0);
  if (bytes >= 62000) throw Error('Dashboard exceeds the source budget: ' + bytes);
  let images: string[] = [];
  if (!values['prep-only']) {
    const dir = join(root, 'screenshots');
    images = existsSync(dir) ? files(dir) : [];
    if (images.length < 3 || images.length > 4) throw Error('Place 3–4 dashboard screenshots in screenshots/ or run --prep-only.');
  }
  mkdirSync(out, { recursive: true });
  copyAssets('dashboard', dash, out);
  writeFileSync(join(out, 'board.json'), board);
  writeFileSync(join(out, 'data.js'), 'window.VANTAGE_INPUT = ' + JSON.stringify({ snapshot, boardCheck: check }) + ';\n');
  let status = 'dossier pending (--prep-only)';
  if (!values['prep-only']) {
    copyAssets('screenshots', images, out);
    const dossier = buildDossier(out, caps);
    if (dossier.byteLength > 1.5*1024*1024) throw Error('Dossier exceeds the competition limit. Reduce screenshot sizes.');
    if (JSON.parse(Buffer.from(dossier).toString('utf8')).text.includes('[Cut at ')) throw Error('Dossier source was cut');
    writeFileSync(join(out, 'dossier.json'), dossier);
    status = 'dossier text cut: no';
  }
  console.log(ledger.ranked+' ranked · '+ledger.watchlist+' watchlist · '+ledger.total+' accounted · dashboard '+bytes+' bytes · '+status);
}
try { run(); } catch (error) {
  console.error('Vantage: ' + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}
