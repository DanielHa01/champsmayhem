import { test, expect, type Page } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { loadDataset } from '../../src/engine/data.ts';
import { getLegalSlots } from '../../src/engine/draft.ts';
import { createRun, reduceRun, type RunAction } from '../../src/engine/state.ts';
import { SAVE_KEY, restoreSave } from '../../src/engine/save.ts';
import { SLOTS, type Roster, type RunState } from '../../src/engine/types.ts';
import { portraitFraming, framePortrait } from '../../src/components/portrait-presentation.ts';
import manifest from '../../src/image-assets.json' with { type: 'json' };
const teamLogos = manifest.logos;

const data = loadDataset(JSON.parse(readFileSync(new URL('../../data/champions.json', import.meta.url), 'utf8')));
const output = 'portrait-reports/2022/application';
const apply = (run: RunState, action: RunAction) => reduceRun(run, action, data);
const team = data.team_versions.filter(team => team.year === 2022);

function seedReview(seed: number, roster?: Roster): RunState {
  const run = createRun(seed, data);
  run.roster = roster ?? { duelist: null, initiator: null, controller: null, sentinel: null, flex: null };
  if (!roster) {
    const members = data.cards.filter(card => card.year === 2022 && card.team_name === '100 Thieves');
    for (const [slot, handle] of [['duelist','Will'],['initiator','Derrek'],['controller','bang'],['sentinel','stellar'],['flex','Asuna']] as const) {
      run.roster[slot] = members.find(card => card.handle === handle)!.id;
    }
  }
  run.screen = 'review'; run.offers = []; run.selectedTeamId = null;
  expect(restoreSave(JSON.stringify(run), data).ok).toBe(true);
  return run;
}

async function show(page: Page, run: RunState) {
  expect(restoreSave(JSON.stringify(run), data).ok).toBe(true);
  await page.evaluate(({ key, run }) => localStorage.setItem(key, JSON.stringify(run)), { key: SAVE_KEY, run });
  await page.reload();
  if (run.screen === 'draft' && !run.selectedTeamId) await page.clock.runFor(1500);
  await page.locator('.player-portrait-image').first().waitFor();
  for (const image of await page.locator('.player-portrait-image').all()) {
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveAttribute('src', /.+/);
  }
  await page.locator('.player-portrait-image').evaluateAll(async images => {
    await Promise.all(images.map(async node => { const image = node as HTMLImageElement; image.loading = 'eager'; await image.decode(); }));
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
}

async function checkPortraits(page: Page) {
  for (const card of await page.locator('.player-card[data-card-id]').all()) {
    const id = (await card.getAttribute('data-card-id'))!;
    const historical = data.cardById.get(id)!;
    if (historical.year !== 2022) continue;
    const image = card.locator('.player-portrait-image');
    await expect(image).toHaveAttribute('src', manifest.portraits[id as keyof typeof manifest.portraits][await card.evaluate(el => el.classList.contains('player-card--list')) || page.viewportSize()!.width < 480 ? 'thumbnail' : 'standard'].url);
    await expect(card.locator('.player-portrait-stage')).toHaveAttribute('data-placeholder', 'false');
    const metadata = portraitFraming[id];
    expect(metadata?.sha256).toBeTruthy();
    // Framing recommendations constrain the automatic camera. Saved manual
    // corrections may deliberately choose different face sizes or positions.
    const frame = framePortrait(metadata);
    expect(metadata.headTop! * frame.height + frame.offsetY, id).toBeGreaterThanOrEqual(.039);
    expect(metadata.eyeCenter!.y * frame.height + frame.offsetY, id).toBeGreaterThanOrEqual(.35);
    expect(metadata.eyeCenter!.y * frame.height + frame.offsetY, id).toBeLessThanOrEqual(.52);
    expect(metadata.faceSize!.height * frame.height, id).toBeGreaterThanOrEqual(.31);
    expect(metadata.faceSize!.height * frame.height, id).toBeLessThanOrEqual(.46);
    for (const mark of await card.locator('.player-team-watermark').all()) {
      await expect(mark).toHaveAttribute('src', (teamLogos as Record<string, string>)[historical.team_version_id]);
      await expect(mark).toHaveCSS('z-index', '0');
      await expect(image).toHaveCSS('z-index', '1');
      expect(await mark.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
  }
}

test('Champions 2022 complete collection renders in team overviews and actual draft cards', async ({ page }, info) => {
  test.setTimeout(300000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const time = new Date('2026-12-15T00:00:00Z');
  await page.clock.install({ time }); await page.clock.pauseAt(new Date(time.valueOf() + 1000));
  await page.goto('/');
  mkdirSync(`${output}/cards`, { recursive: true });
  for (const historical of team) {
    let run = createRun(1, data);
    for (let seed = 2; !run.offers.includes(historical.id); seed++) run = createRun(seed, data);
    await show(page, run);
    await checkPortraits(page);
    const offer = page.getByRole('button', { name: `Choose ${historical.name} 2022`, exact: true });
    await expect(offer.locator('.player-card')).toHaveCount(historical.player_card_ids.length);
    await offer.screenshot({ path: `${output}/team-${historical.team_id}-${info.project.name}.png` });
    run = apply(run, { type: 'CHOOSE_TEAM', teamId: historical.id });
    await show(page, run); await checkPortraits(page);
    await page.locator('.picker-panel').screenshot({ path: `${output}/picker-${historical.team_id}-${info.project.name}.png` });
    if (info.project.name === 'desktop') {
      for (const card of await page.locator('.picker-player').all()) {
        const id = (await card.getAttribute('data-card-id'))!.split(':');
        await card.screenshot({ path: `${output}/cards/${id.join('-')}.png` });
      }
    }
    const first = data.cardById.get(historical.player_card_ids[0])!;
    const slot = getLegalSlots(first, run.roster, data)[0];
    await show(page, apply(run, { type: 'PICK', cardId: first.id, slot, pick: 0 }));
    await checkPortraits(page);
  }
});

test('Champions 2022 portraits persist across live opponents, results, journey and mixed-year rosters', async ({ page }, info) => {
  test.setTimeout(300000);
  const time = new Date('2026-12-15T00:00:00Z');
  await page.clock.install({ time }); await page.clock.pauseAt(new Date(time.valueOf() + 1000));
  await page.goto('/');
  mkdirSync(output, { recursive: true });
  let champion: RunState | undefined;
  let live: RunState | undefined;
  // Strong legal historical roster for deterministic late-stage presentation QA.
  const strong = seedReview(1).roster;
  for (const [slot, handle] of [['duelist','kiNgg'],['initiator','Shao'],['controller','pANcada'],['sentinel','yay'],['flex','Alfajer']] as const) {
    strong[slot] = data.cards.find(card => card.year === 2022 && card.handle === handle)!.id;
  }
  for (let seed = 1; seed <= 500 && !champion; seed++) {
    let run = apply(seedReview(seed, strong), { type: 'START_TOURNAMENT' });
    let candidate: RunState | undefined;
    while (run.status === 'active') {
      const pending = apply(run, { type: 'SIMULATE', ordinal: run.ordinal });
      if (pending.currentSeries && SLOTS.some(slot => data.cardById.get(pending.currentSeries!.opponent.roster[slot])!.year === 2022)) candidate = structuredClone(pending);
      run = apply(apply(pending, { type: 'SKIP' }), { type: 'ADVANCE', ordinal: pending.ordinal });
    }
    if (run.status === 'champion' && candidate) { champion = run; live = candidate; }
  }
  expect(champion).toBeDefined(); expect(live).toBeDefined();
  await show(page, seedReview(champion!.seed)); await checkPortraits(page);
  await page.screenshot({ path: `${output}/review-${info.project.name}.png`, fullPage: true });
  await show(page, live!); await checkPortraits(page);
  await page.screenshot({ path: `${output}/live-${info.project.name}.png`, fullPage: true });
  await page.reload(); await checkPortraits(page);
  await show(page, champion!); await checkPortraits(page);
  await page.screenshot({ path: `${output}/results-${info.project.name}.png`, fullPage: true });
  if (await page.locator('.journey-toggle').getAttribute('aria-expanded') !== 'true') await page.locator('.journey-toggle').click();
  for (const toggle of await page.locator('.journey-heading').all()) {
    await toggle.click(); await checkPortraits(page);
  }
  await page.screenshot({ path: `${output}/journey-${info.project.name}.png`, fullPage: true });
  const mixed = seedReview(1);
  mixed.roster.duelist = 'champions-2021:188:7873';
  mixed.roster.initiator = 'champions-2021:427:4';
  const partial = { ...mixed.roster, flex: null };
  mixed.roster.flex = data.cards.find(card => card.year >= 2023 && getLegalSlots(card, partial, data).includes('flex'))!.id;
  const missing = data.cardById.get(mixed.roster.flex!)!;
  await page.route('**' + manifest.portraits[missing.id as keyof typeof manifest.portraits][page.viewportSize()!.width < 480 ? 'thumbnail' : 'standard'].url, route => route.fulfill({ status: 404, body: '' }));
  await show(page, mixed); await checkPortraits(page);
  await expect(page.locator('.roster-table .player-portrait-stage[data-placeholder="true"]')).toHaveCount(1);
  await page.screenshot({ path: `${output}/mixed-year-${info.project.name}.png`, fullPage: true });
});

test('portrait editor and its writing API are absent from the production game', async ({ page, request }) => {
  await page.goto('/__portrait-editor');
  await expect(page.getByRole('heading', { name: 'Portrait correction', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save corrections', exact: true })).toHaveCount(0);
  const response = await request.post('/api/portrait-editor/save', { data: { cardId: 'champions-2022:5448:1395', presentation: {} } });
  expect(response.status()).toBe(404);
});
