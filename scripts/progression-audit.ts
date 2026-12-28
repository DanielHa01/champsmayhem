import { readFileSync, writeFileSync } from 'node:fs';
import { loadDataset } from '../src/engine/data.ts';
import { getLegalSlots } from '../src/engine/draft.ts';
import { createRun, reduceRun } from '../src/engine/state.ts';
import { addCompletedRun, emptyProgress, importProgress, rebuildProgress } from '../src/features/progression.ts';
import { decodeProgress, encodeProgress } from '../src/features/storage.ts';
const data = loadDataset(JSON.parse(readFileSync('data/champions.json', 'utf8')));
let store = emptyProgress();
for (let seed = 1; seed <= 50; seed++) {
  let run = createRun(seed, data);
  for (let pick = 0; pick < 5; pick++) {
    const card = run.offers.flatMap(id => data.teamById.get(id)!.player_card_ids).map(id => data.cardById.get(id)!).find(card => getLegalSlots(card, run.roster, data).length)!;
    run = reduceRun(run, { type: 'PICK', cardId: card.id, slot: getLegalSlots(card, run.roster, data)[0], pick }, data);
  }
  run = reduceRun(run, { type: 'START_TOURNAMENT' }, data);
  while (run.status === 'active') {
    run = reduceRun(run, { type: 'SIMULATE', ordinal: run.ordinal }, data);
    if (run.error) throw new Error(run.error);
    run = reduceRun(run, { type: 'SKIP' }, data);
    run = reduceRun(run, { type: 'ADVANCE', ordinal: run.ordinal }, data);
  }
  store = addCompletedRun(store, run, data, new Date(Date.UTC(2026, 10, seed)).toISOString());
}
const raw = JSON.stringify(store), encoded = await encodeProgress(raw), decoded = await decodeProgress(encoded);
if (decoded !== raw) throw new Error('Archive compression changed persisted facts.');
const imported = importProgress(decoded, emptyProgress(), data);
if (JSON.stringify(rebuildProgress(imported.runs, data)) !== JSON.stringify(rebuildProgress(store.runs, data))) throw new Error('Archive migration changed progression.');
if (importProgress(decoded, imported, data).runs.length !== 50) throw new Error('Import double-counted a run.');
const report = { engine: store.runs[0].run.engineVersion, dataset: data.data_version, runs: store.runs.length, champions: store.runs.filter(e => e.run.status === 'champion').length, series: store.runs.reduce((n,e)=>n+e.run.history.length,0), plainCharacters: raw.length, storedCharacters: encoded.length, estimatedUtf16Bytes: encoded.length * 2, lossless: true, validatedImport: true, duplicatePrevention: true, progress: { discovered: Object.keys(rebuildProgress(store.runs,data).collection).length, unlocked: Object.keys(rebuildProgress(store.runs,data).unlocked) } };
writeFileSync('docs/qa/pre-release-progression.json', JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
