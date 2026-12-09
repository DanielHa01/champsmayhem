import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadDataset } from '../../src/engine/data.ts';
import { getLegalSlots } from '../../src/engine/draft.ts';
import { restoreSave, SAVE_KEY } from '../../src/engine/save.ts';
import { legacySeriesProbability } from '../../src/engine/balance.ts';
import { teamPower } from '../../src/engine/power.ts';
import mapAssets from '../../public/maps/maps.json' with { type: 'json' };
import { commentaryForMap } from '../../src/engine/commentary.ts';
import { createRun, reduceRun, totalRounds, type RunAction } from '../../src/engine/state.ts';
import { SLOTS, type PlayedSeries, type PlayerCard, type RunState, type Slot, type Stage } from '../../src/engine/types.ts';

const data = loadDataset(JSON.parse(readFileSync(new URL('../../data/champions.json', import.meta.url), 'utf8')));
const label = (slot: Slot) => `${slot[0].toUpperCase()}${slot.slice(1)}`;
const apply = (run: RunState, action: RunAction) => reduceRun(run, action, data);

const championShare = `🏆 Champs Mayhem — CHAMPIONS
Roster: Yuicaw '23 / trent '26 / LuoK1ng '24 / Less '22 / Demon1 '23
Groups 2–0 | QF 2–1 | SF 2–1 | Final 3–2
Rerolls used: 0/3
MVP: trent '26`;

const runnerUpShare = `Champs Mayhem — RUNNER-UP
Roster: kiNgg '22 / AAAAY '24 / Melser '22 / mitch '21 / Rb '21
Groups 2–0 | QF 2–1 | SF 2–0 | Final 1–3
Rerolls used: 0/3`;

function offeredCards(run: RunState): PlayerCard[] {
  return run.offers.flatMap(id => data.teamById.get(id)!.player_card_ids).map(id => data.cardById.get(id)!);
}

function firstLegalPick(run: RunState): { card: PlayerCard; slot: Slot } {
  for (const card of offeredCards(run)) {
    const [slot] = getLegalSlots(card, run.roster, data);
    if (slot) return { card, slot };
  }
  throw new Error('The seeded draft has no legal pick.');
}

function review(seed: number): RunState {
  let run = createRun(seed, data);
  for (let pick = 0; pick < SLOTS.length; pick++) {
    const { card, slot } = firstLegalPick(run);
    run = apply(run, { type: 'PICK', cardId: card.id, slot, pick });
  }
  return run;
}

function atStage(seed: number, stage: Stage): RunState {
  let run = apply(review(seed), { type: 'START_TOURNAMENT' });
  for (let i = 0; i < 6 && run.stage !== stage; i++) {
    if (run.status !== 'active') break;
    const pending = apply(run, { type: 'SIMULATE', ordinal: run.ordinal });
    run = apply(apply(pending, { type: 'SKIP' }), { type: 'ADVANCE', ordinal: pending.ordinal });
  }
  if (run.stage !== stage || run.status !== 'active') throw new Error(`Seed ${seed} did not reach ${stage}.`);
  return run;
}

async function visit(page: Page, initial?: RunState, clipboardUnavailable = false): Promise<void> {
  await page.addInitScript(({ saveKey, run, disableClipboard }) => {
    if (run && !sessionStorage.getItem('e2e-save-seeded')) {
      localStorage.setItem(saveKey, JSON.stringify(run));
      sessionStorage.setItem('e2e-save-seeded', '1');
    }
    if (disableClipboard) {
      Object.defineProperty(navigator, 'clipboard', {
        get: () => { throw new DOMException('Clipboard unavailable', 'NotAllowedError'); },
      });
    }
  }, { saveKey: SAVE_KEY, run: initial, disableClipboard: clipboardUnavailable });
  await page.goto('/');
}

async function saved(page: Page): Promise<RunState> {
  return page.evaluate((key) => {
    const value = localStorage.getItem(key);
    if (!value) throw new Error('No saved run in the browser.');
    return JSON.parse(value) as RunState;
  }, SAVE_KEY);
}

async function capture(page: Page, info: TestInfo, screen: string): Promise<void> {
  if (process.env.CHAMPS_E2E_SCREENSHOTS === '1') {
    await page.screenshot({ path: `docs/qa/${screen}-${info.project.name}.png`, fullPage: true });
  }
}

async function fitViewport(page: Page): Promise<void> {
  const width = page.viewportSize()!.width;
  const size = await page.evaluate((expectedWidth) => {
    const content = document.documentElement.scrollWidth;
    const overflow = content <= expectedWidth ? [] : [...document.querySelectorAll('body *')]
      .filter(element => element.getBoundingClientRect().right > expectedWidth + 0.5)
      .map(element => element.getAttribute('class') ?? element.tagName)
      .slice(0, 20);
    return { content, overflow, viewport: window.innerWidth };
  }, width);
  expect(size.viewport, `Overflowing elements: ${size.overflow.join(', ')}`).toBe(width);
  expect(size.content).toBeLessThanOrEqual(width);
}

function teamButton(page: Page, teamId: string) {
  const team = data.teamById.get(teamId)!;
  return page.getByRole('button', { name: `Choose ${team.name} ${team.year}`, exact: true });
}

function playerButton(page: Page, handle: string) {
  return page.locator('.picker-player').filter({ has: page.getByText(handle, { exact: true }) });
}

async function keyboardActivate(page: Page, button: ReturnType<Page['getByRole']>): Promise<void> {
  await button.focus();
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
}

async function pauseReveal(page: Page): Promise<void> {
  const time = new Date('2026-12-01T12:00:00Z');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(time.valueOf() + 1000));
}

function completed(seed: number): RunState {
  let run = apply(review(seed), { type: 'START_TOURNAMENT' });
  while (run.status === 'active') {
    run = apply(run, { type: 'SIMULATE', ordinal: run.ordinal });
    run = apply(apply(run, { type: 'SKIP' }), { type: 'ADVANCE', ordinal: run.ordinal });
  }
  return run;
}

// Compatibility fixture: retain frozen scores, use original odds, and verify
// the original seeded winner on restore. Never synthesize historical map IDs.
function legacyPresentation(run: RunState): RunState {
  const legacy = structuredClone(run);
  Object.assign(legacy, { engineVersion: 'v1.6' });
  delete legacy.mapPool;
  const power = teamPower(SLOTS.map(slot => data.cardById.get(run.roster[slot]!)!.overall_rating!)).power;
  for (const series of legacy.history) series.probability = legacySeriesProbability(power, series.opponent.power, series.stage);
  const restored = restoreSave(JSON.stringify(legacy), data);
  if (!restored.ok) throw new Error(restored.error);
  return restored.state;
}
const mapName = (id?: string) => mapAssets[id as keyof typeof mapAssets].name;

test('picker cards keep their size and centered rows for one through five legal players', async ({ page }) => {
  const scenarios = new Map<number, RunState>();
  for (let seed = 1; seed <= 100 && scenarios.size < 5; seed++) {
    let run = createRun(seed, data);
    for (let pick = 0; pick < 5; pick++) {
      for (const teamId of run.offers) {
        const count = data.teamById.get(teamId)!.player_card_ids
          .filter(id => getLegalSlots(data.cardById.get(id)!, run.roster, data).length).length;
        if (count >= 1 && count <= 5 && !scenarios.has(count)) scenarios.set(count, apply(run, { type: 'CHOOSE_TEAM', teamId }));
      }
      const { card, slot } = firstLegalPick(run);
      run = apply(run, { type: 'PICK', cardId: card.id, slot, pick });
    }
  }
  expect([...scenarios.keys()].sort()).toEqual([1, 2, 3, 4, 5]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, scenarios.get(5));
  await expect(page.locator('.roster-mvp')).toHaveCount(0);
  const reference = (await page.locator('.picker-player').first().boundingBox())!;
  const checkLayout = async (count: number) => {
    const cards = page.locator('.picker-player');
    await expect(cards).toHaveCount(count);
    const container = (await page.locator('.picker-players').boundingBox())!;
    const offsets = new Map<string, { x: number; y: number }>();
    const rows = new Map<number, { left: number; right: number }>();
    for (const card of await cards.all()) {
      const box = (await card.boundingBox())!;
      expect(box.width).toBeCloseTo(reference.width, 1);
      expect(box.height).toBeCloseTo(reference.height, 1);
      for (const selector of ['.player-portrait', ':scope > .role-icon', 'strong', '.picker-role']) {
        const child = (await card.locator(selector).boundingBox())!;
        const offset = { x: child.x - box.x, y: child.y - box.y };
        const first = offsets.get(selector);
        if (first) {
          expect(offset.x).toBeCloseTo(first.x, 1);
          expect(offset.y).toBeCloseTo(first.y, 1);
        } else offsets.set(selector, offset);
      }
      const row = rows.get(box.y);
      rows.set(box.y, { left: Math.min(row?.left ?? box.x, box.x), right: Math.max(row?.right ?? 0, box.x + box.width) });
    }
    for (const row of rows.values()) expect((row.left + row.right) / 2).toBeCloseTo(container.x + container.width / 2, 0);
    await fitViewport(page);
  };
  for (const count of [5, 4, 3, 2, 1]) {
    await page.evaluate(({ key, run }) => localStorage.setItem(key, JSON.stringify(run)), { key: SAVE_KEY, run: scenarios.get(count)! });
    await page.reload();
    await checkLayout(count);
    await page.locator('.picker-player>strong').first().evaluate(element => { element.textContent = 'LongPlayerHandleWithoutBreaksForLayoutCoverage'; });
    await checkLayout(count);
    await page.getByRole('checkbox', { name: 'Debug: show power and ratings' }).check();
    await checkLayout(count);
    await page.locator('.picker-player').first().click();
    await checkLayout(count);
  }
});

for (const [scenario, initial] of [['champion', completed(461)], ['runner-up', completed(6)], ['group decider', completed(32)], ['group elimination', completed(44)]] as const) {
  test(`results show the persisted ${scenario} journey and inline champion-only MVP`, async ({ page }) => {
    expect(initial).toBeTruthy();
    await visit(page, initial, true);
    const roster = page.getByRole('region', { name: 'Your Team', exact: true });
    await expect(roster.locator('.roster-slot')).toHaveCount(5);
    const champion = initial.status === 'champion';
    await expect(roster.locator('.roster-mvp')).toHaveCount(champion ? 1 : 0);
    await expect(page.locator('.mvp-card')).toHaveCount(0);
    for (const [index, slot] of SLOTS.entries()) {
      const card = data.cardById.get(initial.roster[slot]!)!;
      const element = roster.locator('.roster-slot').nth(index);
      await expect(element.locator('strong')).toHaveText(card.handle);
      if (card.id === initial.mvpCardId) {
        await expect(element).toHaveClass(/roster-mvp/);
        await expect(element.getByText('MVP', { exact: true })).toBeVisible();
        await expect(page.locator('main strong').filter({ hasText: new RegExp(`^${card.handle}$`) })).toHaveCount(1);
      }
    }
    const checkDimensions = async () => {
      const reference = (await roster.locator('.roster-slot').first().boundingBox())!;
      for (const card of await roster.locator('.roster-slot').all()) {
        const box = (await card.boundingBox())!;
        expect(box.width).toBeCloseTo(reference.width, 1);
        expect(box.height).toBeCloseTo(reference.height, 1);
      }
      return reference;
    };
    const mainCard = await checkDimensions();
    const journey = page.getByRole('region', { name: 'Tournament journey', exact: true });
    const matches = journey.locator('.journey-series');
    await expect(matches).toHaveCount(initial.history.length);
    let group = 0;
    for (const [index, series] of initial.history.entries()) {
      const match = matches.nth(index);
      const stage = { group: 'Group stage', qf: 'Quarterfinal', sf: 'Semifinal', final: 'Grand Final' }[series.stage];
      await expect(match.locator('.journey-stage')).toHaveText(`${stage}${series.stage === 'group' ? ` · Match ${++group}` : ''}`);
      await expect(match.locator('.journey-score')).toHaveText(series.score.join('–'));
      await expect(match.getByText(series.winner === 'user' ? 'Win' : 'Loss', { exact: true })).toBeVisible();
      const toggle = match.getByRole('button', { name: `${stage}${series.stage === 'group' ? ` · Match ${group}` : ''}`, exact: false }).first();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(match.locator('.broadcast-player')).toHaveCount(0);
      await toggle.click();
      const opponents = match.locator('.broadcast-player');
      await expect(opponents).toHaveCount(5);
      for (const [i, slot] of SLOTS.entries()) {
        const card = data.cardById.get(series.opponent.roster[slot])!;
        const opponent = opponents.nth(i);
        await expect(opponent.locator('strong')).toHaveText(card.handle);
        await expect(opponent.locator('.broadcast-role')).toHaveText(label(slot));
        await expect(opponent.locator('.broadcast-provenance')).toContainText(String(card.year));
        await expect(opponent.getByRole('img', { name: card.team_name, exact: true })).toBeVisible();
        const box = (await opponent.boundingBox())!;
        expect(box.height).toBeLessThan(mainCard.height);
      }
    }
    const outcomeBox = (await page.locator('.result-hero').boundingBox())!;
    const rosterBox = (await roster.boundingBox())!;
    const journeyBox = (await journey.boundingBox())!;
    const actions = page.locator('.result-actions');
    const actionBox = (await actions.boundingBox())!;
    expect(outcomeBox.y + outcomeBox.height).toBeLessThanOrEqual(rosterBox.y);
    expect(rosterBox.y + rosterBox.height).toBeLessThanOrEqual(journeyBox.y);
    expect(journeyBox.y + journeyBox.height).toBeLessThanOrEqual(actionBox.y);
    await expect(page.locator('main')).not.toContainText(/\b(power|ratings?|PWR|band|probability)\b/i);
    await fitViewport(page);
    await page.getByRole('checkbox', { name: 'Debug: show power and ratings' }).check();
    await expect(roster.locator('.card-strength')).toHaveCount(5);
    await expect(journey.locator('.broadcast-power')).toHaveCount(5);
    await checkDimensions();
    expect(await saved(page)).toEqual(initial);
    await fitViewport(page);
    await page.reload();
    await expect(matches).toHaveCount(initial.history.length);
    expect(await saved(page)).toEqual(initial);
    const copyStatus = page.locator('.copy-status[role=status]');
    await expect(copyStatus).toBeEmpty();
    await expect(copyStatus).toHaveClass(/sr-only/);
    const copyStatusNode = (await copyStatus.elementHandle())!;
    await page.getByRole('button', { name: 'Share Result', exact: true }).click();
    expect(await copyStatusNode.evaluate(node => node === document.querySelector('.copy-status'))).toBe(true);
    await expect(copyStatus).not.toBeEmpty();
    if (scenario === 'champion') await expect(page.getByRole('textbox', { name: 'Your result' })).toHaveValue(championShare);
    else if (scenario === 'runner-up') await expect(page.getByRole('textbox', { name: 'Your result' })).toHaveValue(runnerUpShare);
    else if (!champion) expect(await page.getByRole('textbox', { name: 'Your result' }).inputValue()).not.toContain('MVP:');
    await expect(page.getByRole('textbox', { name: 'Your result' })).toBeFocused();
    await page.screenshot({ path: test.info().outputPath(`results-${scenario}.png`), fullPage: true });
  });
}

const revealDelay: Record<Stage, number> = { group: 150, qf: 150, sf: 600, final: 600 };

test('journey expansion clears descendants and displays only the selected recorded map commentary', async ({ page }) => {
  const initial = completed(461);
  await visit(page, initial);
  const journey = page.getByRole('region', { name: 'Tournament journey', exact: true });
  const toggle = journey.getByRole('button', { name: /Tournament journey/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toContainText(`${initial.history.filter(s => s.winner === 'user').length}–${initial.history.filter(s => s.winner === 'opponent').length}`);
  await expect(journey.locator('.broadcast-player,.journey-map-card')).toHaveCount(0);
  const series = journey.locator('.journey-series');
  const sf = series.nth(initial.history.findIndex(s => s.stage === 'sf'));
  const final = series.last();
  await keyboardActivate(page, sf.getByRole('button').first());
  await expect(sf.locator('.broadcast-player')).toHaveCount(5);
  const cards = sf.locator('.journey-map-card');
  await expect(cards).toHaveCount(initial.history.find(s => s.stage === 'sf')!.maps.length);
  await keyboardActivate(page, cards.first());
  const checkCommentary = async (index: number) => {
    const expected = commentaryForMap(initial.history.find(s => s.stage === 'sf')!, index);
    const rows = journey.locator('.journey-commentary p');
    await expect(rows).toHaveCount(expected.length);
    for (const [i, event] of expected.entries()) {
      await expect(rows.nth(i)).toHaveText(`R${event.round} — ${event.text}`);
      await expect(rows.nth(i)).toHaveClass(`journey-moment ${event.side}`);
    }
    const grid = (await sf.locator('.journey-map-grid').boundingBox())!;
    const feed = (await sf.locator('.journey-commentary').boundingBox())!;
    expect(feed.y).toBeGreaterThanOrEqual(grid.y + grid.height);
  };
  await checkCommentary(0);
  await cards.nth(1).click();
  await expect(cards.first()).toHaveAttribute('aria-expanded', 'false');
  await checkCommentary(1);
  await cards.nth(1).click();
  await expect(journey.locator('.journey-commentary')).toHaveCount(0);
  await cards.first().click();
  await final.getByRole('button').first().click();
  await expect(sf.getByRole('button').first()).toHaveAttribute('aria-expanded', 'false');
  await expect(sf.locator('.broadcast-player')).toHaveCount(0);
  await expect(journey.locator('.journey-commentary')).toHaveCount(0);
  await final.locator('.journey-map-card').first().click();
  await toggle.click();
  await expect(series).toHaveCount(0);
  await keyboardActivate(page, toggle);
  await expect(journey.locator('.broadcast-player,.journey-map-card,.journey-commentary')).toHaveCount(0);
  await final.getByRole('button').first().click();
  await expect(journey.locator('.journey-commentary')).toHaveCount(0);
  await final.getByRole('button').first().click();
  await expect(journey.locator('.broadcast-player')).toHaveCount(0);
  await series.first().getByRole('button').first().click();
  await expect(series.first().locator('.journey-map-card button,button.journey-map-card')).toHaveCount(0);
  await expect(journey.locator('.journey-commentary,.journey-map-chevron')).toHaveCount(0);
  expect(await saved(page)).toEqual(initial);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(journey.locator('.broadcast-player')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/Challenger|Generated Opponent|Next Challenger/);
  await fitViewport(page);
});

test('journey map cards fill each series width for two through five played maps with neutral legacy art', async ({ page }, info) => {
  let initial = completed(6); // two, three and four played maps
  for (const series of initial.history) for (const map of series.maps) delete map.mapId;
  initial = legacyPresentation(initial);
  await visit(page, initial);
  const measure = async (run: RunState, seriesIndex: number, count: number) => {
    const series = page.locator('.journey-series').nth(seriesIndex);
    await series.getByRole('button').first().click();
    const cards = series.locator('.journey-map-card');
    await expect(cards).toHaveCount(count);
    const roster = (await series.locator('.broadcast-roster').boundingBox())!;
    const grid = (await series.locator('.journey-map-grid').boundingBox())!;
    expect(grid.x).toBeCloseTo(roster.x, 1);
    expect(grid.width).toBeCloseTo(roster.width, 1);
    const boxes = await cards.evaluateAll(elements => elements.map(e => {
      const { x, y, width, height } = e.getBoundingClientRect(); return { x, y, width, height };
    }));
    const rows = new Map<number, typeof boxes>();
    for (const [index, box] of boxes.entries()) {
      rows.set(box.y, [...(rows.get(box.y) ?? []), box]);
      expect(box.height).toBe(88);
      await expect(cards.nth(index)).toContainText(`Map ${index + 1}`);
      await expect(cards.nth(index).locator('.journey-map-score')).toHaveText(run.history[seriesIndex].maps[index].score.join(' : '));
      await expect(cards.nth(index).locator('img')).toHaveCount(0);
    }
    for (const row of rows.values()) {
      for (const box of row) expect(box.width).toBeCloseTo(row[0].width, 1);
      expect(row[0].x).toBeCloseTo(grid.x, 1);
      expect(row.at(-1)!.x + row.at(-1)!.width).toBeCloseTo(grid.x + grid.width, 1);
    }
    if (info.project.name === 'desktop') expect(rows.size).toBe(1);
    await fitViewport(page);
  };
  for (const count of [2, 3, 4]) await measure(initial, initial.history.findIndex(s => s.maps.length === count), count);
  let five = completed(18);
  for (const series of five.history) for (const map of series.maps) delete map.mapId;
  five = legacyPresentation(five);
  await page.evaluate(({ key, run }) => localStorage.setItem(key, JSON.stringify(run)), { key: SAVE_KEY, run: five });
  await page.reload();
  await measure(five, five.history.findIndex(s => s.maps.length === 5), 5);
  expect(await saved(page)).toEqual(five);
  await page.screenshot({ path: info.outputPath('journey-expanded.png'), fullPage: true });
});

test('journey artwork uses persisted map assignments without changing saves', async ({ page }) => {
  let initial = completed(6);
  Object.assign(initial.history[0].maps[0], { mapId: 'haven' });
  Object.assign(initial.history[0].maps[1], { mapId: 'unknown-legacy-map' });
  initial = legacyPresentation(initial);
  await visit(page, initial);
  const first = page.locator('.journey-series').first();
  await first.getByRole('button').first().click();
  const maps = first.locator('.journey-map-card');
  await expect(maps.first()).toContainText('Haven');
  await expect(maps.first().locator('img')).toHaveAttribute('src', '/maps/haven-thumbnail.webp');
  await expect(maps.first().locator('img')).toHaveCSS('object-fit', 'cover');
  await expect(maps.nth(1)).toContainText('Map 2');
  await expect(maps.nth(1).locator('img')).toHaveCount(0);
  expect(await saved(page)).toEqual(initial);
});

test('newly played maps retain their saved artwork from playback through the final Journey', async ({ page }) => {
  await pauseReveal(page);
  await visit(page, atStage(10, 'final'));
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const frozen = await saved(page);
  const series = frozen.currentSeries!;
  expect(new Set(series.maps.map(map => map.mapId)).size).toBe(series.maps.length);
  await expect(page.locator('.current-map img')).toHaveAttribute('src', `/maps/${series.maps[0].mapId}-thumbnail.webp`);
  await page.reload();
  expect(await saved(page)).toEqual(frozen);
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await assertSeriesRecap(page, series);
  await page.clock.runFor(1500);
  const final = page.locator('.journey-series').last();
  await final.getByRole('button').first().click();
  const maps = final.locator('.journey-map-card');
  for (const [index, map] of series.maps.entries()) {
    await expect(maps.nth(index).locator('img')).toHaveAttribute('src', `/maps/${map.mapId}-thumbnail.webp`);
    await expect(maps.nth(index).locator('.journey-map-score')).toHaveText(map.score.join(' : '));
  }
  expect((await saved(page)).history.at(-1)).toEqual(series);
  expect((await saved(page)).rngState).toBe(frozen.rngState);
});

test('map artwork follows playback and completed cards keep their images and scores', async ({ page }, info) => {
  await pauseReveal(page);
  await visit(page, atStage(10, 'sf'));
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const frozen = await saved(page);
  const series = frozen.currentSeries!;
  const banner = page.locator('.map-preview');
  const current = page.locator('.current-map');
  await expect(banner).toContainText(mapName(series.maps[0].mapId));
  await expect(banner.locator('img')).toHaveAttribute('src', `/maps/${series.maps[0].mapId}-banner.webp`);
  await expect(banner.locator('.live-map-score')).toHaveCount(0);
  await expect(current.locator('img')).toHaveAttribute('src', `/maps/${series.maps[0].mapId}-thumbnail.webp`);
  await expect(current).toContainText(mapName(series.maps[0].mapId));
  await expect(current.locator('.live-map-score')).toHaveText('0 : 0');
  await expect(banner.locator('img')).toHaveCSS('object-fit', 'cover');
  await expect.poll(() => banner.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const initialSize = (await banner.boundingBox())!;
  const opponentSize = (await page.locator('.opponent-roster').boundingBox())!;
  expect(initialSize.width).toBeCloseTo(opponentSize.width, 0);

  await revealRounds(page, series.maps[0].events.length + 1, 'sf');
  await expect(banner).toContainText(mapName(series.maps[1].mapId));
  await expect(banner.locator('img')).toHaveAttribute('src', `/maps/${series.maps[1].mapId}-banner.webp`);
  await expect(current.locator('img')).toHaveAttribute('src', `/maps/${series.maps[1].mapId}-thumbnail.webp`);
  const first = page.locator('.completed-maps .map-row').first();
  await expect(first).toContainText(mapName(series.maps[0].mapId));
  await expect(first.locator('img')).toHaveAttribute('src', `/maps/${series.maps[0].mapId}-thumbnail.webp`);
  await expect(first.locator('.map-score strong')).toHaveText(series.maps[0].score.join(' : '));
  await expect(first.getByText(series.maps[0].winner === 'user' ? 'WIN' : 'LOSS', { exact: true })).toBeVisible();
  const beforeReload = await saved(page);
  await page.reload();
  await expect(banner.locator('img')).toHaveAttribute('src', `/maps/${series.maps[1].mapId}-banner.webp`);
  expect(await saved(page)).toEqual(beforeReload);
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect.poll(async () => (await saved(page)).history.at(-1)?.opponent.id).toBe(series.opponent.id);
  const cards = page.locator('.completed-maps .map-row');
  await expect(cards).toHaveCount(series.maps.length);
  for (const [index, map] of series.maps.entries()) {
    await expect(cards.nth(index).locator('img')).toHaveAttribute('src', `/maps/${map.mapId}-thumbnail.webp`);
    await expect(cards.nth(index).locator('.map-score strong')).toHaveText(map.score.join(' : '));
  }
  const heights = await cards.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().height));
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
  expect((await saved(page)).history.at(-1)).toEqual(series);
  expect((await saved(page)).rngState).toBe(frozen.rngState);
  await fitViewport(page);
  await page.screenshot({ path: info.outputPath('map-images.png'), fullPage: true });
});

test('failed map images leave neutral cards and the next map loads normally', async ({ page }) => {
  const active = atStage(10, 'sf');
  const firstMap = apply(active, { type: 'SIMULATE', ordinal: active.ordinal }).currentSeries!.maps[0].mapId;
  await page.route(`**/maps/${firstMap}-*.webp`, route => route.abort());
  await pauseReveal(page);
  await visit(page, atStage(10, 'sf'));
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const series = (await saved(page)).currentSeries!;
  for (const selector of ['.map-preview', '.current-map']) {
    await expect(page.locator(`${selector} img`)).toBeHidden();
    await expect(page.locator(selector)).toContainText(mapName(series.maps[0].mapId));
    await expect(page.locator(`${selector} .map-artwork`)).toHaveCSS('background-color', 'rgb(27, 35, 38)');
  }
  await expect(page.locator('.live-map-score')).toHaveText('0 : 0');
  await revealRounds(page, series.maps[0].events.length + 1, 'sf');
  for (const selector of ['.map-preview', '.current-map']) {
    await expect(page.locator(`${selector} img`)).toBeVisible();
    await expect.poll(() => page.locator(`${selector} img`).evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator(selector)).toContainText(mapName(series.maps[1].mapId));
  }
  await expect(page.locator('.completed-maps .map-row img')).toBeHidden();
  await fitViewport(page);
});

test('every series previews a saved opponent before Play and powers stay behind debug', async ({ page }) => {
  await pauseReveal(page);
  await visit(page, atStage(10, 'sf'));
  const play = page.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeVisible();
  await expect(play).toBeFocused();
  await expect(page.locator('main')).not.toContainText(/Challenger|Generated Opponent|Next Challenger/);
  await expect(page.locator('.broadcast-player')).toHaveCount(10);
  for (const selector of ['.map-preview', '.scoreboard', '.live-commentary', '.pending-roster']) {
    await expect(page.locator(selector)).toHaveCount(0);
  }
  await expect(page.locator('main')).not.toContainText(/\b(power|ratings?|PWR|band|probability)\b/i);
  const preview = await saved(page);
  expect(preview.pendingOpponent).toBeTruthy();
  expect(preview.currentSeries).toBeNull();
  await page.reload();
  await expect(play).toBeVisible();
  expect(await saved(page)).toEqual(preview);
  await page.clock.runFor(5000);
  expect(await saved(page)).toEqual(preview);
  await keyboardActivate(page, play);
  await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
  const started = await saved(page);
  await expect(page.locator('main')).not.toContainText(/Challenger|Generated Opponent|Next Challenger/);
  expect(started.currentSeries!.opponent).toEqual(preview.pendingOpponent!.opponent);
  await expect(page.locator('.map-preview')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.locator('.tournament-record')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/\b(power|ratings?|PWR|band|probability)\b/i);
  await page.getByRole('checkbox', { name: 'Debug: show power and ratings' }).check();
  await expect(page.locator('.broadcast-power')).toHaveCount(10);
  await expect(page.locator('.band-label')).toHaveText('OPPONENT BAND 84.00–87.00');
  await page.getByRole('checkbox', { name: 'Debug: show power and ratings' }).uncheck();
  expect((await saved(page)).currentSeries).toEqual(started.currentSeries);
  await fitViewport(page);
});

test('continuous playback accumulates only current-map commentary and records before automatic progression', async ({ page }) => {
  await pauseReveal(page);
  await visit(page, atStage(10, 'sf'));
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const frozen = await saved(page);
  const series = frozen.currentSeries!;
  let revealed = 0;
  for (const [index, map] of series.maps.entries()) {
    const highlights = commentaryForMap(series, index);
    for (const event of map.events) {
      await page.clock.runFor(600);
      revealed++;
      if (revealed < totalRounds(series)) await expect.poll(async () => (await saved(page)).revealed).toBe(revealed);
      else await expect.poll(async () => (await saved(page)).recap).toBe(true);
      await expect(page.locator('.live-map-score')).toHaveText(event.score.join(' : '));
      const expected = highlights.filter(moment => moment.round <= event.round);
      const shown = page.locator('.live-commentary .highlight');
      await expect(shown).toHaveCount(expected.length);
      for (const [i, moment] of expected.entries()) {
        await expect(shown.nth(i)).toHaveText(`ROUND ${moment.round}${moment.text}`);
        await expect(shown.nth(i).locator('.highlight-side,.highlight-marker')).toHaveCount(0);
      }
      await expect(page.locator('.completed-maps .map-row')).toHaveCount(index + Number(event.round === map.events.length));
    }
  }
  const recorded = await saved(page);
  expect(recorded.history.at(-1)).toEqual(series);
  expect(recorded.currentSeries).toBeNull();
  expect(recorded.rngState).toBe(frozen.rngState);
  await expect(page.locator('.ladder-step.current .stage-result')).toHaveText(`W ${series.score.join('–')}`);
  await page.clock.runFor(1499);
  await expect(page.locator('.broadcast-status')).toContainText('SERIES WON');
  await page.clock.runFor(1);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  expect((await saved(page)).currentSeries).toBeNull();
  expect((await saved(page)).history).toEqual(recorded.history);
});

test('a group loss records immediately, survives recap reload and previews the next series', async ({ page }) => {
  await pauseReveal(page);
  await visit(page, atStage(44, 'group'));
  await page.getByRole('button', { name: 'Play', exact: true }).evaluate(button => {
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
  const frozen = await saved(page);
  expect(frozen.ordinal).toBe(1);
  expect(frozen.currentSeries!.winner).toBe('opponent');
  await page.getByRole('button', { name: 'Skip', exact: true }).evaluate(button => {
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  await assertSeriesRecap(page, frozen.currentSeries!);
  const recap = await saved(page);
  expect(recap).toMatchObject({ groupWins: 0, groupLosses: 1, status: 'active', recap: true });
  await expect(page.locator('.ladder-step.current .stage-result')).toHaveText('L 1–2');
  await page.reload();
  await expect(page.locator('.broadcast-status')).toHaveText('SERIES LOST · 1–2');
  expect(await saved(page)).toEqual(recap);
  await page.clock.runFor(1500);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  const preview = await saved(page);
  expect(preview.history).toEqual(recap.history);
  expect(preview.ordinal).toBe(1);
  expect(preview.pendingOpponent!.opponent.id).toBe('44:2');
  await page.clock.runFor(5000);
  expect(await saved(page)).toEqual(preview);
  await fitViewport(page);
});

test('leaving playback or a recap cleans up timers and returning resumes the saved series', async ({ page }) => {
  await pauseReveal(page);
  await visit(page, atStage(10, 'sf'));
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await revealRounds(page, 3, 'sf');
  await page.getByRole('button', { name: 'How to play', exact: true }).click();
  const paused = await saved(page);
  await page.clock.runFor(5000);
  expect(await saved(page)).toEqual(paused);
  await page.getByRole('button', { name: 'Back to the game', exact: true }).first().click();
  await page.clock.runFor(600);
  await expect.poll(async () => (await saved(page)).revealed).toBe(4);
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await assertSeriesRecap(page, paused.currentSeries!);
  await page.getByRole('button', { name: 'How to play', exact: true }).click();
  const recap = await saved(page);
  await page.clock.runFor(5000);
  expect(await saved(page)).toEqual(recap);
  await page.getByRole('button', { name: 'Back to the game', exact: true }).first().click();
  await page.clock.runFor(1500);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  expect((await saved(page)).history).toEqual(recap.history);
});

test('desktop broadcast fits common laptop sizes with the map between both roster rows', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Desktop viewport coverage.');
  await pauseReveal(page);
  const active = atStage(10, 'final');
  const complete = apply(apply(active, { type: 'SIMULATE', ordinal: active.ordinal }), { type: 'SKIP' });
  await visit(page, complete);
  await expect(page.locator('.broadcast-status')).toContainText('SERIES');
  for (const [width, height] of [[1280, 720], [1366, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(pageHeight).toBeLessThanOrEqual(height);
    const actions = (await page.locator('.match-actions').boundingBox())!;
    for (const selector of ['.broadcast-roster', '.completed-maps', '.current-map', '.map-preview', '.live-commentary']) {
      for (const element of await page.locator(selector).all()) {
        const box = (await element.boundingBox())!;
        expect(box.y + box.height, `${selector} fits above actions at ${width}×${height}`).toBeLessThanOrEqual(actions.y);
        await expect(element).toBeInViewport({ ratio: 1 });
      }
    }
    const opponent = (await page.locator('.opponent-roster').boundingBox())!;
    const map = (await page.locator('.map-preview').boundingBox())!;
    const user = (await page.locator('.user-roster').boundingBox())!;
    expect(opponent.y + opponent.height).toBeLessThanOrEqual(map.y);
    expect(map.y + map.height).toBeLessThanOrEqual(user.y);
    expect(map.width).toBeCloseTo(opponent.width, 0);
    expect(map.width).toBeCloseTo(user.width, 0);
    await fitViewport(page);
  }
  await page.screenshot({ path: info.outputPath('simulation-ux-desktop.png'), fullPage: true });
});

async function revealRounds(page: Page, rounds: number, stage: Stage = 'group'): Promise<void> {
  for (let round = 1; round <= rounds; round++) {
    await page.clock.runFor(revealDelay[stage]);
    await expect.poll(async () => (await saved(page)).revealed).toBe(round);
  }
}

async function assertSeriesRecap(page: Page, series: PlayedSeries): Promise<void> {
  await expect.poll(async () => (await saved(page)).history.at(-1)?.opponent.id).toBe(series.opponent.id);
  const match = page.locator('.match-panel');
  await expect(match.locator('.series-score strong')).toHaveText(`${series.score[0]} : ${series.score[1]}`);
  const rows = match.locator('.completed-maps .map-row');
  await expect(rows).toHaveCount(series.maps.length);
  for (const [index, map] of series.maps.entries()) {
    await expect(rows.nth(index).locator('.map-score strong')).toHaveText(`${map.score[0]} : ${map.score[1]}`);
    if (map.winner === 'opponent') {
      await expect(rows.nth(index).locator('.map-score strong')).toHaveClass('loss-text');
      await expect(rows.nth(index).getByText('LOSS', { exact: true })).toHaveClass('loss-text');
      await expect(rows.nth(index).locator('.map-score strong')).toHaveCSS('color', 'rgb(255, 107, 95)');
    }
  }
  const expected = commentaryForMap(series, series.maps.length - 1);
  const shown = match.locator('.live-commentary .highlight');
  await expect(shown).toHaveCount(expected.length);
  for (const [index, moment] of expected.entries()) {
    await expect(shown.nth(index)).toContainText(moment.text);
    await expect(shown.nth(index)).toHaveClass(`highlight ${moment.side}`);
  }
}

async function assertGatedReveal(page: Page, series: PlayedSeries): Promise<void> {
  const match = page.locator('.match-panel');
  const [first] = commentaryForMap(series, 0);
  expect(first?.round).toBeGreaterThanOrEqual(1);
  await expect(match.locator('.completed-maps .map-row')).toHaveCount(0);
  await expect(match.locator('.live-map-score')).toHaveText('0 : 0');
  await expect(match.locator('.highlight')).toHaveCount(0);
  await revealRounds(page, first.round - 1, series.stage);
  await expect(match.locator('.highlight')).toHaveCount(0);
  await expect(match.locator('.completed-maps .map-row')).toHaveCount(0);
  await page.clock.runFor(revealDelay[series.stage]);
  await expect(match.locator('.highlight')).toHaveCount(1);
  await expect(match.locator('.highlight')).toContainText(first.text);
  const score = series.maps[0].events[first.round - 1].score;
  await expect(match.locator('.live-map-score')).toHaveText(`${score[0]} : ${score[1]}`);
  await expect(match.locator('.broadcast-status')).toBeEmpty();
}

test('empty live regions stay mounted before commentary and series-result announcements', async ({ page }) => {
  await pauseReveal(page);
  await visit(page, atStage(10, 'sf'));
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const series = (await saved(page)).currentSeries!;
  const feed = page.getByRole('log', { name: 'Current map commentary' });
  const status = page.locator('.broadcast-status[role=status]');
  await expect(feed).toBeEmpty();
  await expect(feed).toHaveClass(/sr-only/);
  await expect(status).toBeEmpty();
  await expect(status).toHaveClass(/sr-only/);
  const feedNode = (await feed.elementHandle())!;
  const statusNode = (await status.elementHandle())!;
  const first = commentaryForMap(series, 0)[0];
  await revealRounds(page, first.round, 'sf');
  expect(await feedNode.evaluate(node => node === document.querySelector('[role=log]'))).toBe(true);
  await expect(feed).toContainText(first.text);
  await expect(feed).not.toHaveClass(/sr-only/);
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(status).toContainText('SERIES WON');
  expect(await statusNode.evaluate(node => node === document.querySelector('.broadcast-status'))).toBe(true);
  await expect(status).not.toHaveClass(/sr-only/);
});

test('home, help, credits, and a fresh start fit the viewport and request only local assets', async ({ page }, info) => {
  const remoteRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== 'http://127.0.0.1:4173') remoteRequests.push(request.url());
  });
  await visit(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/BUILD A TEAM.*BREAK THE.*BRACKET/);
  await capture(page, info, 'home');
  await fitViewport(page);

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'How to play', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Roles are the rules.' })).toBeVisible();
  await page.getByRole('button', { name: 'Credits', exact: true }).click();
  await expect(page.getByText(data.data_version, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to the game' }).first().click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText('THE DRAFT / PICK 1 OF 5')).toBeVisible();
  await expect(page.locator('.roster-slot')).toHaveCount(5);
  await expect(page.locator('.mvp-badge')).toHaveCount(0);
  await expect(page.locator('.team-offer')).toHaveCount(3);
  await fitViewport(page);
  expect(remoteRequests).toEqual([]);
});

test('keyboard drafting locks two-role and Flex-only choices, filters the picker, and charges one reroll', async ({ page }, info) => {
  const initial = createRun(14, data);
  const duelist = data.cardById.get('champions-2023:5248:26171')!;
  const flex = data.cardById.get('champions-2022:2359:8549')!;
  await visit(page, initial);
  await expect(page.getByText('THE DRAFT / PICK 1 OF 5')).toBeVisible();
  await capture(page, info, 'draft');
  await expect(page.locator('.slot-power')).toHaveCount(0);
  await keyboardActivate(page, teamButton(page, duelist.team_version_id));
  await expect(page.locator('.picker-heading h2')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(playerButton(page, 'Ethan')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(playerButton(page, duelist.handle)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('radio')).toHaveCount(2);
  await expect(page.getByRole('radio', { name: 'Flex', exact: true })).not.toBeChecked();
  const duelistRadio = page.getByRole('radio', { name: 'Duelist', exact: true });
  await expect(duelistRadio).not.toBeChecked();
  await expect(page.getByRole('button', { name: `Lock ${duelist.handle}` })).toBeDisabled();
  await duelistRadio.focus();
  await page.keyboard.press('Space');
  await keyboardActivate(page, page.getByRole('button', { name: `Lock ${duelist.handle}` }));
  await expect(page.locator('.roster-slot.locked')).toHaveText(/Duelist.*Demon1/);

  const disabledTeam = page.locator('.team-offer').filter({ has: page.getByRole('heading', { name: 'FunPlus Phoenix' }) });
  const unavailable = disabledTeam.locator('.preview-player.unavailable').filter({ hasText: 'Yuicaw' });
  await expect(unavailable).toBeVisible();
  await expect(unavailable).toContainText('Duelist filled');
  await teamButton(page, flex.team_version_id).click();
  await playerButton(page, flex.handle).click();
  await expect(page.getByRole('radio')).toHaveCount(1);
  await expect(page.getByRole('radio', { name: 'Flex', exact: true })).toBeChecked();
  await page.getByRole('button', { name: `Lock ${flex.handle}` }).click();
  await expect(page.locator('.roster-slot.locked')).toHaveCount(2);
  const before = await saved(page);
  expect(before.roster).toMatchObject({ duelist: duelist.id, flex: flex.id });
  await page.getByRole('button', { name: /Reroll/ }).click();
  await expect(page.getByRole('button', { name: /Reroll 2\/3/ })).toBeVisible();
  expect((await saved(page)).roster).toEqual(before.roster);
  expect((await saved(page)).offers.every((id) => !before.offers.includes(id))).toBe(true);
  await expect(page.locator('.slot-power')).toHaveCount(0);

  for (let pick = 2; pick < 5; pick++) {
    const { card, slot } = firstLegalPick(await saved(page));
    await teamButton(page, card.team_version_id).click();
    await playerButton(page, card.handle).click();
    await expect(page.locator('.picker-heading .pill')).toHaveText('LOCKED');
    const radio = page.getByRole('radio', { name: label(slot), exact: true });
    if (!await radio.isChecked()) await radio.check();
    await page.getByRole('button', { name: `Lock ${card.handle}` }).click();
  }
  await expect(page.getByRole('button', { name: 'Start Champions' })).toBeVisible();
  const run = await saved(page);
  const roster = SLOTS.map(slot => data.cardById.get(run.roster[slot]!)!);
  expect(new Set(roster.map(card => card.player_id)).size).toBe(5);
  await expect(page.locator('main')).not.toContainText(/\b(power|ratings?|OVR)\b/i);
  await expect(page.locator('.roster-table .player-line')).toHaveCount(5);
  await page.getByRole('checkbox', { name: 'Debug: show power and ratings' }).check();
  await expect(page.locator('.card-strength')).toHaveCount(5);
  await expect(page.locator('.team-strength')).toContainText(/Power \d+\.\d{2}/);
  await fitViewport(page);
});

test('team cards commit a permanent choice across refresh and navigation, filtering unavailable players', async ({ page }) => {
  let initial = createRun(14, data);
  initial = apply(initial, { type: 'PICK', cardId: 'champions-2023:5248:26171', slot: 'duelist', pick: 0 });
  await visit(page, initial);
  const card = teamButton(page, 'champions-2023:11328');
  // Click the visible team heading rather than a separate selection control.
  await card.getByRole('heading', { name: 'FunPlus Phoenix' }).click();
  await expect(page.locator('.picker-heading .pill')).toHaveText('LOCKED');
  await expect(page.getByRole('button', { name: 'Back to teams' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Reroll/ })).toBeDisabled();
  await expect(playerButton(page, 'Yuicaw')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(playerButton(page, 'AAAAY')).toBeFocused();
  const chosen = await saved(page);
  await page.reload();
  await expect(page.locator('.picker-heading .pill')).toHaveText('LOCKED');
  await expect(page.locator('.team-grid')).toHaveCount(0);
  expect(await saved(page)).toEqual(chosen);
  await page.getByRole('button', { name: 'How to play', exact: true }).click();
  await page.getByRole('button', { name: 'Back to the game', exact: true }).first().click();
  await expect(playerButton(page, 'AAAAY')).toBeVisible();
  await playerButton(page, 'AAAAY').click();
  const radio = page.getByRole('radio').first();
  await radio.check();
  await page.getByRole('button', { name: 'Lock AAAAY' }).click();
  await expect(page.locator('.roster-slot.locked')).toHaveCount(2);
  await expect(page.locator('.team-grid')).toBeVisible();
  await expect(page.getByRole('button', { name: /Reroll/ })).toBeEnabled();
  await expect(page.getByText('View eligible players')).toHaveCount(0);
});

test('debug values are opt-in, portraits appear in the picker, and rerolls reveal saved offers once', async ({ page }) => {
  const initial = createRun(14, data);
  await visit(page, initial);
  const debug = page.getByRole('checkbox', { name: 'Debug: show power and ratings' });
  await expect(debug).not.toBeChecked();
  await expect(page.locator('.card-strength')).toHaveCount(0);
  await debug.check();
  await expect(page.locator('.team-offer')).toHaveCount(3);
  await fitViewport(page);
  const duelist = data.cardById.get('champions-2023:5248:26171')!;
  await teamButton(page, duelist.team_version_id).click();
  const player = playerButton(page, duelist.handle);
  await expect(player.getByRole('img', { name: `${duelist.handle} portrait` })).toBeVisible();
  await expect(player.locator('.card-strength')).toContainText(`Power ${duelist.overall_rating!.toFixed(2)}`);
  await expect(player.locator('.card-strength')).toContainText(`Event rating ${duelist.stats.rating!.toFixed(2)}`);
  await debug.uncheck();
  await expect(page.locator('.card-strength')).toHaveCount(0);
});

test('reroll animation blocks repeated rolls and preserves committed offers across reload', async ({ page }) => {
  await pauseReveal(page);
  await visit(page, createRun(14, data));
  await expect(page.getByRole('status', { name: 'Rolling teams' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Reroll/ })).toBeDisabled();
  await expect(page.locator('.team-offer')).toHaveCount(0);
  await page.clock.runFor(1199);
  await expect(page.locator('.team-offer')).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(page.locator('.team-offer')).toHaveCount(3);
  await expect(page.locator('.team-offer').first()).toBeFocused();
  await page.getByRole('button', { name: /Reroll/ }).click();
  await expect(page.getByRole('button', { name: /Reroll 2\/3/ })).toBeDisabled();
  const rolled = await saved(page);
  await page.reload();
  await page.clock.runFor(1200);
  await expect(page.locator('.team-offer')).toHaveCount(3);
  expect(await saved(page)).toEqual(rolled);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: /Reroll/ }).click();
  await expect(page.locator('.team-offer')).toHaveCount(3);
  await expect(page.getByRole('status', { name: 'Rolling teams' })).toHaveCount(0);
  expect((await saved(page)).rerolls).toBe(1);
});

for (const stage of ['group', 'qf', 'sf', 'final'] as const) {
  test(`${stage} rounds reveal at broadcast pace without changing the frozen result`, async ({ page }) => {
    await pauseReveal(page);
    await visit(page, atStage(6, stage));
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
    const frozen = await saved(page);
    await page.clock.runFor(revealDelay[stage] - 1);
    expect((await saved(page)).revealed).toBe(0);
    await page.clock.runFor(1);
    await expect.poll(async () => (await saved(page)).revealed).toBe(1);
    expect((await saved(page)).currentSeries).toEqual(frozen.currentSeries);
    if (stage === 'final') await page.screenshot({ path: test.info().outputPath('match.png'), fullPage: true });
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await assertSeriesRecap(page, frozen.currentSeries!);
    if (stage === 'final') {
      const opponentBox = (await page.getByRole('region', { name: 'Opponent roster', exact: true }).boundingBox())!;
      const userBox = (await page.getByRole('region', { name: 'Your roster', exact: true }).boundingBox())!;
      const liveBox = (await page.locator('.match-live').boundingBox())!;
      if (page.viewportSize()!.width > 760) {
        expect(userBox.y).toBeGreaterThan(opponentBox.y + opponentBox.height);
        await expect(page.locator('.broadcast-status')).toBeInViewport();
      } else expect(liveBox.y).toBeLessThan(opponentBox.y);
    }
    if (stage === 'final') await page.screenshot({ path: test.info().outputPath('match-recap.png'), fullPage: true });
    expect((await saved(page)).rngState).toBe(frozen.rngState);
    await fitViewport(page);
  });
}

test('group and quarterfinal progress preserves the frozen series through refresh and skip', async ({ page }) => {
  await pauseReveal(page);
  await visit(page, review(6));
  await page.getByRole('button', { name: 'Start Champions' }).click();
  await expect(page.locator('.ladder-step.current')).toContainText('Group stage');

  for (const [index, stage] of (['group', 'group', 'qf'] as const).entries()) {
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
    const frozen = await saved(page);
    const series = frozen.currentSeries!;
    expect(frozen.ordinal).toBe(index + 1);
    expect(series.stage).toBe(stage);
    await expect(page.locator('.match-panel .highlight')).toHaveCount(0);
    if (index === 0) {
      await expect(page.locator('.completed-maps .map-row')).toHaveCount(0);
      await revealRounds(page, 3, 'sf');
      await page.reload();
      await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
      const restored = await saved(page);
      expect(restored.rngState).toBe(frozen.rngState);
      expect(restored.currentSeries).toEqual(series);
      expect(restored.revealed).toBe(3);
      await expect(page.locator('.live-map-score')).toHaveText(`${series.maps[0].events[2].score.join(' : ')}`);
      const opponent = SLOTS.map(slot => data.cardById.get(series.opponent.roster[slot])!);
      for (const [label, roster] of [['Your roster', frozen.roster], ['Opponent roster', series.opponent.roster]] as const) {
        const table = page.getByRole('region', { name: label, exact: true });
        await expect(table.locator('.broadcast-player')).toHaveCount(5);
        for (const slot of SLOTS) {
          const card = data.cardById.get(roster[slot]!)!;
          await expect(table.getByText(card.handle, { exact: true })).toBeVisible();
          await expect(table.locator('.broadcast-provenance').filter({ hasText: String(card.year) })).not.toHaveCount(0);
          await expect(table.getByRole('img', { name: card.team_name, exact: true }).first()).toBeVisible();
        }
      }
      expect(opponent).toHaveLength(5);
      await expect(page.locator('.match-rosters .broadcast-provenance img')).toHaveCount(10);
      const opponentBox = (await page.getByRole('region', { name: 'Opponent roster', exact: true }).boundingBox())!;
      const userBox = (await page.getByRole('region', { name: 'Your roster', exact: true }).boundingBox())!;
      const liveBox = (await page.locator('.match-live').boundingBox())!;
      expect(opponentBox.y).toBeLessThan(userBox.y);
      if (page.viewportSize()!.width > 760) {
        expect(liveBox.x).toBeGreaterThanOrEqual(opponentBox.x + opponentBox.width);
        expect(liveBox.y + liveBox.height).toBeGreaterThanOrEqual(userBox.y + userBox.height);
      }
      await expect(page.locator('.scoreboard').getByRole('heading', { name: 'Opponent', exact: true })).toBeVisible();
      await expect(page.locator('.match-rosters .broadcast-power')).toHaveCount(0);

      await expect(page.locator('.band-label')).toHaveCount(0);
      await page.getByRole('checkbox', { name: 'Debug: show power and ratings' }).check();
      await expect(page.locator('.match-rosters .broadcast-power')).toHaveCount(10);
      await expect(page.locator('.band-label')).toHaveText('OPPONENT BAND 76.00–80.00');
      await fitViewport(page);
      await page.getByRole('checkbox', { name: 'Debug: show power and ratings' }).uncheck();
    }
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await assertSeriesRecap(page, series);
    const skipped = await saved(page);
    expect(skipped.history.at(-1)).toEqual(series);
    expect(skipped.rngState).toBe(frozen.rngState);
    expect(skipped.recap).toBe(true);
    await page.clock.runFor(1500);
  }
  await expect(page.locator('.ladder-step.current')).toContainText('Semifinal');
  await expect(page.locator('.history .highlight')).toHaveCount(0);
  await expect(page.locator('.stage-result')).toHaveCount(3);
  await expect(page.locator('.mvp-badge')).toHaveCount(0);
  await fitViewport(page);
});

test('late highlights appear in round order and championship reveals one MVP and the exact share', async ({ page }) => {
  await pauseReveal(page);
  await visit(page, atStage(461, 'sf'), true);
  for (const stage of ['sf', 'final'] as const) {
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
    const { currentSeries } = await saved(page);
    expect(currentSeries!.stage).toBe(stage);
    await assertGatedReveal(page, currentSeries!);
    const beforeReload = await saved(page);
    await page.reload();
    expect((await saved(page)).currentSeries).toEqual(beforeReload.currentSeries);
    await expect(page.locator('.match-panel .highlight')).toHaveCount(1);
    await expect(page.locator('.match-panel .highlight')).toContainText(commentaryForMap(currentSeries!, 0)[0].text);
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await assertSeriesRecap(page, currentSeries!);
    await expect(page.locator('.mvp-badge')).toHaveCount(0);
    await page.clock.runFor(1500);
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/WORLD.*CHAMPIONS/);
  await expect(page.getByText('MVP', { exact: true })).toHaveCount(1);
  await expect(page.locator('.roster-mvp>strong')).toHaveText('trent');
  await expect(page.locator('.roster-strip .player-portrait img')).toHaveCount(5);
  await page.screenshot({ path: test.info().outputPath('champion.png'), fullPage: true });
  await page.getByRole('button', { name: 'Share Result' }).click();
  const fallback = page.getByRole('textbox', { name: 'Your result' });
  await expect(fallback).toHaveValue(championShare);
  await expect(fallback).toBeFocused();
  await fitViewport(page);

  await page.getByRole('button', { name: 'Play Again' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), SAVE_KEY)).toBeNull();
  await page.reload();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText('THE DRAFT / PICK 1 OF 5')).toBeVisible();
  await page.clock.runFor(1200);
  await expect(page.getByRole('button', { name: /Reroll 3\/3/ })).toBeEnabled();
  const restarted = await saved(page);
  expect(restarted).toMatchObject({ ordinal: 0, groupWins: 0, groupLosses: 0, history: [], currentSeries: null, status: 'active', mvpCardId: null });
  expect(Object.values(restarted.roster)).toEqual(Array(5).fill(null));
});

test('reduced motion reveals the same final, with no award in a runner-up result or share', async ({ page }) => {
  await pauseReveal(page);
  const active = atStage(6, 'final');
  const expected = apply(active, { type: 'SIMULATE', ordinal: active.ordinal });
  expect(expected.currentSeries!.winner).toBe('opponent');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, active, true);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Skip', exact: true })).toHaveCount(0);
  await expect.poll(async () => (await saved(page)).recap).toBe(true);
  await page.clock.runFor(1500);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/RUNNER-UP/);
  const { probability: observedProbability, ...observed } = (await saved(page)).history.at(-1)!;
  const { probability: expectedProbability, ...expectedOutcome } = expected.currentSeries!;
  expect(observedProbability).toBeCloseTo(expectedProbability, 14);
  expect(observed).toEqual(expectedOutcome);
  expect((await saved(page)).rngState).toBe(expected.rngState);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/RUNNER-UP/);
  await expect(page.locator('.mvp-badge')).toHaveCount(0);
  await page.getByRole('button', { name: 'Share Result' }).click();
  await expect(page.getByRole('textbox', { name: 'Your result' })).toHaveValue(runnerUpShare);
  expect((await saved(page)).mvpCardId).toBeNull();
  await expect(page.locator('main')).not.toContainText(/\b(power|ratings?|OVR)\b/i);
  await fitViewport(page);
});

test('confirmed restart clears a pending role choice and all prior draft state', async ({ page }) => {
  const initial = createRun(14, data);
  const card = data.cardById.get('champions-2023:5248:26171')!;
  await visit(page, initial);
  await teamButton(page, card.team_version_id).click();
  await playerButton(page, card.handle).click();
  await expect(page.getByRole('radio')).toHaveCount(2);
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await page.getByRole('dialog', { name: 'Draft a new legacy?' }).getByRole('button', { name: 'Confirm new run' }).click();
  await expect(page.locator('.team-offer')).toHaveCount(3);
  await expect(page.locator('.picker-panel')).toHaveCount(0);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.locator('.roster-slot.locked')).toHaveCount(0);
  expect((await saved(page)).rerolls).toBe(3);
});

for (const engineVersion of ['v1.3', 'v1.4', 'v1.5']) test(`${engineVersion} saves are kept until confirmation and retired when a v1.7 draft starts`, async ({ page }) => {
  const legacyKey = `champs-mayhem:${engineVersion}`;
  const legacy = JSON.stringify({ ...review(12), engineVersion });
  await page.addInitScript(({ key, raw }) => {
    if (!sessionStorage.getItem('legacy-save-seeded')) {
      localStorage.setItem(key, raw);
      sessionStorage.setItem('legacy-save-seeded', '1');
    }
  }, { key: legacyKey, raw: legacy });
  await visit(page);
  await expect(page.getByRole('alert')).toContainText('incompatible with engine v1.7');
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBe(legacy);
  expect(await page.evaluate(key => localStorage.getItem(key), SAVE_KEY)).toBeNull();
  await page.getByRole('button', { name: 'Start a new run', exact: true }).click();
  await page.getByRole('button', { name: 'Keep current run', exact: true }).click();
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBe(legacy);
  await page.getByRole('button', { name: 'Start a new run', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm new run', exact: true }).click();
  await expect(page.getByText('THE DRAFT / PICK 1 OF 5')).toBeVisible();
  const fresh = await saved(page);
  expect(fresh.engineVersion).toBe('v1.7');
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBeNull();
  await page.reload();
  await expect(page.getByText('THE DRAFT / PICK 1 OF 5')).toBeVisible();
  expect(await saved(page)).toEqual(fresh);
});

test('v1.6 restore preserves frozen maps, retires its source after saving, and resumes without rerolls', async ({ page }) => {
  await pauseReveal(page);
  const active = atStage(6, 'group');
  const frozen = apply(active, { type: 'SIMULATE', ordinal: active.ordinal });
  // Build a genuine pending legacy save, retaining the original seeded result.
  const old = { ...frozen, engineVersion: 'v1.6', mapPool: undefined };
  const power = teamPower(SLOTS.map(slot => data.cardById.get(frozen.roster[slot]!)!.overall_rating!)).power;
  old.currentSeries!.probability = legacySeriesProbability(power, old.currentSeries!.opponent.power, 'group');
  await page.addInitScript(raw => {
    if (!sessionStorage.getItem('old-save')) {
      localStorage.setItem('champs-mayhem:v1.6', raw);
      sessionStorage.setItem('old-save', '1');
    }
  }, JSON.stringify(old));
  await visit(page);
  await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
  const upgraded = await saved(page);
  expect(upgraded.engineVersion).toBe('v1.7');
  expect(upgraded.currentSeries).toEqual(old.currentSeries);
  expect(await page.evaluate(() => localStorage.getItem('champs-mayhem:v1.6'))).toBeNull();
  await page.reload();
  expect((await saved(page)).currentSeries).toEqual(upgraded.currentSeries);
  await page.getByRole('checkbox', { name: 'Debug: show power and ratings' }).check();
  expect((await saved(page)).mapPool).toEqual(upgraded.mapPool);
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await assertSeriesRecap(page, upgraded.currentSeries!);
});

test('a fully revealed elimination automatically reaches results after refresh', async ({ page }) => {
  await pauseReveal(page);
  let run = apply(review(12), { type: 'START_TOURNAMENT' });
  for (let series = 0; series < 6; series++) {
    const pending = apply(run, { type: 'SIMULATE', ordinal: run.ordinal });
    const revealed = apply(pending, { type: 'SKIP' });
    const advanced = apply(revealed, { type: 'ADVANCE', ordinal: pending.ordinal });
    if (advanced.status === 'eliminated') {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await visit(page, revealed);
      await expect.poll(async () => (await saved(page)).recap).toBe(true);
      await expect(page.getByRole('button', { name: 'Play Again' })).toHaveCount(0);
      await page.reload();
      await page.clock.runFor(1500);
      await expect(page.getByRole('button', { name: 'Play Again' })).toBeVisible();
      expect((await saved(page)).history).toEqual(advanced.history);
      expect((await saved(page)).mvpCardId).toBeNull();
      return;
    }
    run = advanced;
  }
  throw new Error('The deterministic elimination seed unexpectedly won.');
});

test('a malformed prepared data response stops boot until retry', async ({ page }) => {
  await page.route('**/champions-*.json', (route) => route.fulfill({ contentType: 'application/json', body: '{malformed' }));
  await visit(page);
  await expect(page.getByRole('heading', { name: 'THE POOL IS OFFLINE.' })).toBeVisible();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toHaveCount(0);
  await page.unroute('**/champions-*.json');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('all player variants use one local 4:5 portrait and recover failed images without resizing', async ({ page }) => {
  await visit(page, review(12));
  const checkPortraits = async (selector: string) => {
    const images = page.locator(`${selector} .player-portrait img`);
    await expect(images.first()).toBeVisible();
    for (const image of await images.all()) {
      await expect(image).toHaveAttribute('src', '/portraits/player-placeholder.svg');
      await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      const box = (await image.locator('..').boundingBox())!;
      expect(box.width / box.height).toBeCloseTo(0.8, 2);
    }
    const image = images.first();
    const before = (await image.locator('..').boundingBox())!;
    await image.evaluate(node => { (node as HTMLImageElement).src = '/portraits/missing-player.png'; });
    await expect(image).toHaveAttribute('src', '/portraits/player-placeholder.svg');
    expect(await image.locator('..').boundingBox()).toEqual(before);
  };
  await checkPortraits('.roster-table');
  await page.getByRole('button', { name: 'Start Champions' }).click();
  await checkPortraits('.broadcast-player');
  await fitViewport(page);
});

test('bundled portrait paths support real images, broken images and remote-path rejection', async ({ page }) => {
  // Optional portrait metadata is a presentation fixture; historical powers stay unchanged.
  const fixture = JSON.parse(readFileSync(new URL('../../data/champions.json', import.meta.url), 'utf8'));
  fixture.cards.forEach((card: PlayerCard, index: number) => {
    card.portrait_path = index % 3 === 0 ? '/portraits/test-player.svg'
      : index % 3 === 1 ? '/portraits/broken-player.png' : 'https://portrait.invalid/player.png';
  });
  await page.route('**/champions-*.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(fixture) }));
  await page.route('**/portraits/test-player.svg', route => route.fulfill({ contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100"><circle cx="40" cy="40" r="20"/></svg>' }));
  await page.route('**/portraits/broken-player.png', route => route.fulfill({ status: 404, body: '' }));
  const requests: string[] = [];
  page.on('request', request => { requests.push(request.url()); });
  await visit(page, createRun(14, loadDataset(fixture)));
  await expect(page.locator('.team-offer')).toHaveCount(3);
  const portraits = page.locator('.team-offer .player-portrait img');
  await expect.poll(() => portraits.count()).toBeGreaterThan(0);
  for (const image of await portraits.all()) {
    await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(80);
    await expect(image).toHaveAttribute('src', /^\/portraits\/(test-player|player-placeholder)\.svg$/);
    const box = (await image.locator('..').boundingBox())!;
    expect(box.width / box.height).toBeCloseTo(0.8, 2);
  }
  expect(requests.every(url => new URL(url).origin === 'http://127.0.0.1:4173')).toBe(true);
  await fitViewport(page);
});
