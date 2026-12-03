import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadDataset } from '../../src/engine/data.ts';
import { getLegalSlots } from '../../src/engine/draft.ts';
import { teamPower } from '../../src/engine/power.ts';
import { SAVE_KEY } from '../../src/engine/save.ts';
import { commentary, highlights } from '../../src/engine/simulation.ts';
import { createRun, reduceRun, totalRounds, type RunAction } from '../../src/engine/state.ts';
import { SLOTS, type PlayedSeries, type PlayerCard, type RunState, type Slot, type Stage } from '../../src/engine/types.ts';

const data = loadDataset(JSON.parse(readFileSync(new URL('../../data/champions.json', import.meta.url), 'utf8')));
const stages: Record<Stage, string> = { group: 'Group stage', qf: 'Quarterfinal', sf: 'Semifinal', final: 'Grand Final' };
const label = (slot: Slot) => `${slot[0].toUpperCase()}${slot.slice(1)}`;
const apply = (run: RunState, action: RunAction) => reduceRun(run, action, data);

const championShare = `🏆 Champs Mayhem — CHAMPIONS
Roster: kamo '26 / crashies '22 / ANGE1 '22 / Meteor '25 / CHICHOO '25
Power: 81.86
Groups 2–0 | QF 2–0 | SF 2–0 | Final 3–2
Rerolls used: 0/3
MVP: kamo '26`;

const runnerUpShare = `Champs Mayhem — RUNNER-UP
Roster: zekken '22 / crazyguy '25 / mindfreak '22 / NagZ '22 / something '24
Power: 78.10
Groups 2–0 | QF 2–0 | SF 2–1 | Final 2–3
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

async function revealRounds(page: Page, rounds: number): Promise<void> {
  for (let round = 1; round <= rounds; round++) {
    await page.clock.runFor(110);
    await expect.poll(async () => (await saved(page)).revealed).toBe(round);
  }
}

async function assertSeriesRecap(page: Page, series: PlayedSeries): Promise<void> {
  const match = page.locator('.match-panel');
  await expect(match.locator('.series-score strong')).toHaveText(`${series.score[0]} : ${series.score[1]}`);
  const rows = match.locator('.map-row');
  await expect(rows).toHaveCount(series.maps.length);
  for (const [index, map] of series.maps.entries()) {
    await expect(rows.nth(index).locator('.map-score strong')).toHaveText(`${map.score[0]} : ${map.score[1]}`);
    const expected = highlights(map, series.stage);
    const shown = rows.nth(index).locator('.highlight');
    await expect(shown).toHaveCount(expected.length);
    for (const [i, event] of expected.entries()) {
      await expect(shown.nth(i)).toContainText(commentary(event, data.cardById.get(event.cardId)!));
      await expect(shown.nth(i)).toHaveClass(`highlight ${event.side}`);
    }
  }
}

async function assertGatedReveal(page: Page, series: PlayedSeries): Promise<void> {
  const match = page.locator('.match-panel');
  const [first] = highlights(series.maps[0], series.stage);
  expect(first?.round).toBeGreaterThanOrEqual(1);
  await expect(match.locator('.map-row')).toHaveCount(1);
  await expect(match.locator('.map-score strong')).toHaveText('0 : 0');
  await expect(match.locator('.highlight')).toHaveCount(0);
  await revealRounds(page, first.round - 1);
  await expect(match.locator('.highlight')).toHaveCount(0);
  await expect(match.locator('.map-row')).toHaveCount(1);
  await page.clock.runFor(110);
  await expect(match.locator('.highlight')).toHaveCount(1);
  await expect(match.locator('.highlight')).toContainText(commentary(first, data.cardById.get(first.cardId)!));
  await expect(match.locator('.map-score strong')).toHaveText(`${first.score[0]} : ${first.score[1]}`);
  await expect(match.locator('.series-outcome')).toHaveCount(0);
}

test('home, help, credits, and a fresh start fit the viewport and request only local assets', async ({ page }, info) => {
  const remoteRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== 'http://127.0.0.1:4173') remoteRequests.push(request.url());
  });
  await visit(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/BUILD A TEAM.*BREAK THE.*BRACKET/);
  await capture(page, info, 'home');
  await fitViewport(page);

  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('heading', { name: 'Roles are the rules.' })).toBeVisible();
  await page.getByRole('button', { name: 'Credits', exact: true }).click();
  await expect(page.getByText(data.data_version, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to the game' }).first().click();
  await page.getByRole('button', { name: 'Draft your roster' }).click();
  await expect(page.getByText('THE DRAFT / PICK 1 OF 5')).toBeVisible();
  await expect(page.locator('.roster-slot')).toHaveCount(5);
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
  await keyboardActivate(page, page.getByRole('button', { name: 'Choose FunPlus Phoenix 2023' }));
  await expect(playerButton(page, 'Yuicaw')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(playerButton(page, 'AAAAY')).toBeFocused();
  await page.getByRole('button', { name: 'Back to teams' }).click();

  await teamButton(page, flex.team_version_id).click();
  await playerButton(page, flex.handle).click();
  await expect(page.getByRole('radio')).toHaveCount(1);
  await expect(page.getByRole('radio', { name: 'Flex', exact: true })).toBeChecked();
  await page.getByRole('button', { name: `Lock ${flex.handle}` }).click();
  await expect(page.locator('.roster-slot.locked')).toHaveCount(2);
  const before = await saved(page);
  expect(before.roster).toMatchObject({ duelist: duelist.id, flex: flex.id });
  await page.getByRole('button', { name: /Reroll teams/ }).click();
  await expect(page.getByRole('button', { name: /Reroll teams 2\/3/ })).toBeVisible();
  expect((await saved(page)).roster).toEqual(before.roster);
  expect((await saved(page)).offers.every((id) => !before.offers.includes(id))).toBe(true);
  await expect(page.locator('.slot-power')).toHaveCount(0);

  for (let pick = 2; pick < 5; pick++) {
    const { card, slot } = firstLegalPick(await saved(page));
    await teamButton(page, card.team_version_id).click();
    await playerButton(page, card.handle).click();
    await expect(page.getByText('RATINGS HIDDEN UNTIL REVIEW')).toBeVisible();
    const radio = page.getByRole('radio', { name: label(slot), exact: true });
    if (!await radio.isChecked()) await radio.check();
    await page.getByRole('button', { name: `Lock ${card.handle}` }).click();
  }
  await expect(page.getByRole('button', { name: 'Start Champions' })).toBeVisible();
  const run = await saved(page);
  const roster = SLOTS.map(slot => data.cardById.get(run.roster[slot]!)!);
  expect(new Set(roster.map(card => card.player_id)).size).toBe(5);
  await expect(page.locator('.roster-table .numeric')).toHaveText(roster.map(card => card.overall_rating!.toFixed(2)));
  await expect(page.locator('.big-power')).toHaveText(teamPower(roster.map(card => card.overall_rating!)).power.toFixed(2));
  await fitViewport(page);
});

test('group and quarterfinal progress preserves the frozen series through refresh and skip', async ({ page }) => {
  await pauseReveal(page);
  await visit(page, review(12));
  await page.getByRole('button', { name: 'Start Champions' }).click();
  await expect(page.locator('.ladder-step.current')).toContainText('Group stage');

  for (const [index, stage] of (['group', 'group', 'qf'] as const).entries()) {
    await page.getByRole('button', { name: `Simulate ${stages[stage]}` }).click();
    await expect(page.getByRole('button', { name: 'Skip animation' })).toBeVisible();
    const frozen = await saved(page);
    const series = frozen.currentSeries!;
    expect(frozen.ordinal).toBe(index + 1);
    expect(series.stage).toBe(stage);
    await expect(page.locator('.match-panel .highlight')).toHaveCount(0);
    if (index === 0) {
      await expect(page.locator('.map-row')).toHaveCount(1);
      await revealRounds(page, 3);
      await page.reload();
      await expect(page.getByRole('button', { name: 'Skip animation' })).toBeVisible();
      const restored = await saved(page);
      expect(restored.rngState).toBe(frozen.rngState);
      expect(restored.currentSeries).toEqual(series);
      expect(restored.revealed).toBe(3);
      await expect(page.locator('.map-score strong')).toHaveText(`${series.maps[0].events[2].score.join(' : ')}`);
      await page.locator('.opponent-details summary').click();
      const opponent = SLOTS.map(slot => data.cardById.get(series.opponent.roster[slot])!);
      await expect(page.locator('.opponent-details .player-line .numeric')).toHaveText(opponent.map(card => card.overall_rating!.toFixed(2)));
      for (const card of opponent) await expect(page.locator('.opponent-details')).toContainText(`${card.team_name} · ${card.year}`);
      await expect(page.locator('.scoreboard').getByRole('heading', { name: series.opponent.label })).toBeVisible();
      await expect(page.locator('.scoreboard .team-power').last()).toContainText(series.opponent.power.toFixed(2));
      await expect(page.locator('.band-notice')).toContainText(series.opponent.band.map(value => value.toFixed(2)).join('–'));
    }
    await page.getByRole('button', { name: 'Skip animation' }).click();
    await assertSeriesRecap(page, series);
    const skipped = await saved(page);
    expect(skipped.currentSeries).toEqual(series);
    expect(skipped.rngState).toBe(frozen.rngState);
    expect(skipped.revealed).toBe(totalRounds(series));
    await page.getByRole('button', { name: 'Advance', exact: true }).click();
  }
  await expect(page.locator('.ladder-step.current')).toContainText('Semifinal');
  await expect(page.locator('.history .highlight')).toHaveCount(0);
  await expect(page.locator('.history details')).toHaveCount(3);
  await expect(page.getByText('TOURNAMENT MVP')).toHaveCount(0);
  await fitViewport(page);
});

test('late highlights appear in round order and championship reveals one MVP and the exact share', async ({ page }) => {
  await pauseReveal(page);
  await visit(page, atStage(12, 'sf'), true);
  for (const stage of ['sf', 'final'] as const) {
    await page.getByRole('button', { name: `Simulate ${stages[stage]}` }).click();
    await expect(page.getByRole('button', { name: 'Skip animation' })).toBeVisible();
    const { currentSeries } = await saved(page);
    expect(currentSeries!.stage).toBe(stage);
    await assertGatedReveal(page, currentSeries!);
    await page.getByRole('button', { name: 'Skip animation' }).click();
    await assertSeriesRecap(page, currentSeries!);
    await expect(page.getByText('TOURNAMENT MVP')).toHaveCount(0);
    await page.getByRole('button', { name: stage === 'final' ? 'View results' : 'Advance', exact: true }).click();
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/WORLD.*CHAMPIONS/);
  await expect(page.getByText('TOURNAMENT MVP', { exact: true })).toHaveCount(1);
  await expect(page.locator('.mvp-card').getByRole('heading')).toHaveText('kamo ’26');
  await page.getByRole('button', { name: 'Copy result' }).click();
  const fallback = page.getByRole('textbox', { name: 'Your result' });
  await expect(fallback).toHaveValue(championShare);
  await expect(fallback).toBeFocused();
  await fitViewport(page);

  await page.getByRole('button', { name: 'Play again' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Keep current run' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('.mvp-card')).toBeVisible();
  await page.getByRole('button', { name: 'Play again' }).click();
  await dialog.getByRole('button', { name: 'Confirm new run' }).click();
  await expect(page.getByText('THE DRAFT / PICK 1 OF 5')).toBeVisible();
  await expect(page.getByRole('button', { name: /Reroll teams 3\/3/ })).toBeEnabled();
  const restarted = await saved(page);
  expect(restarted).toMatchObject({ ordinal: 0, groupWins: 0, groupLosses: 0, history: [], currentSeries: null, status: 'active', mvpCardId: null });
  expect(Object.values(restarted.roster)).toEqual(Array(5).fill(null));
});

test('reduced motion reveals the same final, with no award in a runner-up result or share', async ({ page }) => {
  const active = atStage(9, 'final');
  const expected = apply(active, { type: 'SIMULATE', ordinal: active.ordinal });
  expect(expected.currentSeries!.winner).toBe('opponent');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, active, true);
  await page.getByRole('button', { name: 'Simulate Grand Final' }).click();
  await expect(page.getByRole('button', { name: 'View results' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip animation' })).toHaveCount(0);
  expect((await saved(page)).currentSeries).toEqual(expected.currentSeries);
  await assertSeriesRecap(page, expected.currentSeries!);
  await page.getByRole('button', { name: 'View results' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/RUNNER-UP/);
  await expect(page.getByText('TOURNAMENT MVP')).toHaveCount(0);
  await page.getByRole('button', { name: 'Copy result' }).click();
  await expect(page.getByRole('textbox', { name: 'Your result' })).toHaveValue(runnerUpShare);
  expect((await saved(page)).mvpCardId).toBeNull();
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

test('a malformed prepared data response stops boot until retry', async ({ page }) => {
  await page.route('**/champions-*.json', (route) => route.fulfill({ contentType: 'application/json', body: '{malformed' }));
  await visit(page);
  await expect(page.getByRole('heading', { name: 'THE POOL IS OFFLINE.' })).toBeVisible();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Draft your roster' })).toHaveCount(0);
  await page.unroute('**/champions-*.json');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Draft your roster' })).toBeVisible();
});
