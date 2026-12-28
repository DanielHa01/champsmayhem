import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadDataset } from '../../src/engine/data.ts';
import { getLegalSlots } from '../../src/engine/draft.ts';
import { createRun, reduceRun, type RunAction } from '../../src/engine/state.ts';
import { SAVE_KEY } from '../../src/engine/save.ts';
import { type RunState } from '../../src/engine/types.ts';
import { emptyProgress, addCompletedRun } from '../../src/features/progression.ts';
const data = loadDataset(JSON.parse(readFileSync(new URL('../../data/champions.json', import.meta.url), 'utf8')));
const apply = (run: RunState, action: RunAction) => reduceRun(run, action, data);
function review(seed = 10) {
  let run = createRun(seed, data);
  for (let i = 0; i < 5; i++) {
    const card = run.offers.flatMap(id => data.teamById.get(id)!.player_card_ids).map(id => data.cardById.get(id)!).find(c => getLegalSlots(c, run.roster, data).length)!;
    run = apply(run, { type: 'PICK', cardId: card.id, slot: getLegalSlots(card, run.roster, data)[0], pick: i });
  }
  return run;
}
function completed(seed = 144) {
  let run = apply(review(seed), { type: 'START_TOURNAMENT' });
  while (run.status === 'active') {
    run = apply(run, { type: 'SIMULATE', ordinal: run.ordinal });
    if (run.error) throw new Error(run.error);
    run = apply(apply(run, { type: 'SKIP' }), { type: 'ADVANCE', ordinal: run.ordinal });
  }
  return run;
}
async function init(page: Page, run?: RunState, settings: Record<string, unknown> = { tutorialDone: true }) {
  await page.addInitScript(({ run, key, settings }) => {
    if (!sessionStorage.getItem('pr-seeded')) {
      if (run) localStorage.setItem(key, JSON.stringify(run));
      localStorage.setItem('cm:settings', JSON.stringify({ version: 2, ...settings }));
      sessionStorage.setItem('pr-seeded', '1');
    }
  }, { run, key: SAVE_KEY, settings });
  await page.goto('/');
}
async function navigate(page: Page, name: string) {
  await page.locator('.site-header').waitFor();
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  if (await menu.isVisible() && await menu.getAttribute('aria-expanded') === 'false') await menu.click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name, exact: true }).click();
}
async function saved(page: Page): Promise<RunState> { return page.evaluate(key => JSON.parse(localStorage.getItem(key)!), SAVE_KEY); }
async function fit(page: Page) { expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width); }

test('new-user tutorial skips, persists and replays without consuming draft actions', async ({ page }) => {
  await init(page, undefined, { tutorialDone: false });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Build your roster' })).toBeVisible();
  const initial = await saved(page);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Complete all five roles' })).toBeVisible();
  await expect(page.locator('.tutorial-roles .role-icon')).toHaveCount(5);
  if (process.env.RELEASE_SCREENSHOTS === '1') await page.screenshot({ path: `docs/qa/pre-release/tutorial-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Skip tutorial' }).click();
  expect(await saved(page)).toEqual(initial);
  await page.reload();
  await expect(page.locator('.tutorial-dialog')).toHaveCount(0);
  await navigate(page, 'Settings');
  await page.getByRole('button', { name: 'How to Play / replay tutorial' }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  expect(await saved(page)).toEqual(initial);
  await fit(page);
});

for (const speed of ['normal', 'fast', 'veryFast', 'instant']) test(`${speed} presentation preserves frozen results and does not start the next manual series`, async ({ page }) => {
  const time = new Date('2026-12-01T12:00:00Z');
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(time.valueOf() + 1000));
  await init(page, apply(review(), { type: 'START_TOURNAMENT' }), { tutorialDone: true, speed });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const expected = apply(apply(review(), { type: 'START_TOURNAMENT' }), { type: 'SIMULATE', ordinal: 0 });
  await expect.poll(async () => (await saved(page)).currentSeries ?? (await saved(page)).history[0]).toEqual(expected.currentSeries);
  if (speed !== 'instant') await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect.poll(async () => (await saved(page)).recap).toBe(true);
  await page.clock.runFor(1500);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  const after = await saved(page);
  expect(after.history).toEqual([expected.currentSeries]); expect(after.currentSeries).toBeNull(); expect(after.ordinal).toBe(1);
});

test('changing speed during a match cancels old timers and Instant reveals the saved series', async ({ page }) => {
  const time = new Date('2026-12-01T12:00:00Z');
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(time.valueOf() + 1000));
  await init(page, apply(review(), { type: 'START_TOURNAMENT' }));
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const frozen = (await saved(page)).currentSeries;
  await page.getByLabel('Simulation speed').selectOption('fast');
  await page.clock.runFor(75);
  expect((await saved(page)).revealed).toBe(1);
  await page.getByLabel('Simulation speed').selectOption('veryFast');
  await page.clock.runFor(38);
  expect((await saved(page)).revealed).toBe(2);
  await page.getByLabel('Simulation speed').selectOption('instant');
  await expect.poll(async () => (await saved(page)).history[0]).toEqual(frozen);
  await page.clock.runFor(1500);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Simulation speed')).toHaveValue('instant');
  expect((await saved(page)).history[0]).toEqual(frozen);
});

test('audio settings persist and remain safe when browser audio initialization fails', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'AudioContext', { value: class { constructor() { throw new Error('unavailable'); } } }); });
  await init(page, review());
  await navigate(page, 'Settings');
  await page.getByRole('checkbox', { name: 'Sound effects' }).check();
  await page.getByRole('slider', { name: 'Sound volume' }).focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
  await page.reload();
  await navigate(page, 'Settings');
  await expect(page.getByRole('checkbox', { name: 'Sound effects' })).toBeChecked();
  await expect(page.getByLabel('Sound volume')).toHaveValue('0.6');
  await navigate(page, 'Resume run');
  await page.getByRole('button', { name: 'Start Champions', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('history backfills collection and achievements once and deletion removes all derived credit', async ({ page }) => {
  const run = completed(); expect(run.status).toBe('champion');
  await init(page, run);
  await navigate(page, 'Achievements');
  await expect(page.getByText('World Champion', { exact: true })).toBeVisible();
  await expect(page.locator('.achievement-card.unlocked')).not.toHaveCount(0);
  const filtersByCategory = page.getByRole('group', { name: 'Achievement categories' });
  await filtersByCategory.getByRole('button', { name: 'Player Collection' }).click();
  await expect(page.locator('.achievement-section')).toHaveText(['Discovery', 'Champion', 'MVP']);
  await expect(page.getByRole('progressbar', { name: 'Complete Archive progress' })).toHaveAttribute('value', '5');
  await expect(page.getByRole('progressbar', { name: 'Star Player progress' })).toHaveAttribute('value', '1');
  await filtersByCategory.getByRole('button', { name: 'Daily Streak' }).click();
  await expect(page.locator('.achievement-card')).toHaveCount(5);
  await fit(page);
  await filtersByCategory.getByRole('button', { name: 'All', exact: true }).click();
  await navigate(page, 'Hall of Fame');
  const filters = page.locator('.collection-filters');
  if (!await filters.evaluate(node => (node as HTMLDetailsElement).open)) await filters.getByText('Filter collection', { exact: true }).click();
  await page.getByLabel('Collection status').selectOption('mvp');
  await expect(page.locator('.collection-card')).toHaveCount(1);
  await page.locator('.collection-card').click();
  await expect(page.getByRole('dialog').getByText('100%', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog').getByText('1', { exact: true })).toHaveCount(3);
  await page.getByRole('button', { name: 'Close player details' }).click();
  await page.reload();
  await navigate(page, 'History');
  await expect(page.locator('.archive-list article')).toHaveCount(1);
  await page.getByRole('button', { name: `Run actions ${run.seed}` }).click();
  await page.getByRole('button', { name: `Delete run ${run.seed}` }).click();
  await page.getByRole('button', { name: 'Confirm deletion' }).click();
  await expect(page.locator('.archive-list article')).toHaveCount(0);
  await page.reload();
  await navigate(page, 'Hall of Fame');
  await expect(page.locator('.collection-summary')).toContainText('0/483');
  await navigate(page, 'Achievements');
  await expect(page.locator('.achievement-card.unlocked')).toHaveCount(0);
});

test('import merges historical cards once, allows archived result export and preserves facts on reload', async ({ page }) => {
  const store = addCompletedRun(emptyProgress(), completed(), data, '2026-12-01T00:00:00.000Z');
  await init(page);
  await navigate(page, 'History');
  const file = { name: 'history.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...store, version: 1 })) };
  await page.getByLabel('Import history').setInputFiles(file);
  await expect(page.getByRole('status')).toContainText('History imported.');
  await page.getByLabel('Import history').setInputFiles(file);
  await expect(page.locator('.archive-list article')).toHaveCount(1);
  await page.reload(); await navigate(page, 'History');
  await page.getByRole('button', { name: 'Run actions' }).click();
  await page.getByRole('button', { name: 'Share result' }).click();
  await expect(page.locator('.mvp-badge')).toHaveCount(1);
  const downloading = page.waitForEvent('download'); await page.getByRole('button', { name: 'Download Image' }).click();
  const download = await downloading;
  if (process.env.RELEASE_SCREENSHOTS === '1') await download.saveAs(`docs/qa/pre-release/result-export-${test.info().project.name}.png`);
  const stream = await download.createReadStream(); const chunks: Buffer[] = []; for await (const chunk of stream!) chunks.push(chunk);
  const png = Buffer.concat(chunks);
  expect(png.readUInt32BE(16)).toBe(1200); expect(png.readUInt32BE(20)).toBe(675);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  await page.getByRole('button', { name: 'Back to history' }).click();
  await page.getByLabel('Import history').setInputFiles({ ...file, buffer: Buffer.from('{malformed') });
  await expect(page.locator('.archive-list article')).toHaveCount(1);
});

test('native file sharing falls back to a download without claiming a failed share succeeded', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: async () => { throw new DOMException('denied', 'NotAllowedError'); } }); Object.defineProperty(navigator, 'canShare', { value: () => true }); });
  await init(page, completed());
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await downloading;
  await expect(page.locator('.copy-status')).toHaveText('Image downloaded. Share the saved image.');
});

test('feedback only includes diagnostics after opt-in and copies when unconfigured', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('blocked'); } } }); });
  await init(page, review()); await navigate(page, 'Feedback');
  await page.getByLabel('Description', { exact: true }).fill('The button is clipped.');
  await expect(page.getByLabel('Report preview')).not.toHaveValue(/Browser|Seed|Dataset/);
  await page.getByRole('checkbox', { name: 'Include diagnostics' }).check();
  await expect(page.getByLabel('Report preview')).toHaveValue(/Dataset version: bd31279af6048627/);
  await page.getByRole('checkbox', { name: 'Include diagnostics' }).uncheck();
  await page.getByRole('button', { name: 'Copy Feedback Report' }).click();
  await expect(page.getByLabel('Report preview')).toBeFocused();
  await expect(page.getByLabel('Report preview')).not.toHaveValue(/Browser|Seed|Dataset/);
  await expect(page.getByRole('button', { name: 'Open feedback', exact: false })).toHaveCount(0);
});

test('every screen fits release viewports, with mobile keyboard menu and compact card details', async ({ page }, info) => {
  test.skip(['mobile', 'webkit-mobile'].includes(info.project.name), 'Viewport matrix runs in desktop contexts; touch layouts have their own checks.');
  test.setTimeout(120000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const run = completed();
  await init(page, run);
  for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of ['Achievements', 'Hall of Fame', 'Settings', 'Feedback', 'History', 'How to play', 'Credits', 'Resume run']) {
      await navigate(page, name); await fit(page);
      if (process.env.RELEASE_SCREENSHOTS === '1' && [390, 1440].includes(width) && ['Achievements', 'Hall of Fame', 'Settings', 'Feedback', 'Resume run'].includes(name)) {
        await page.locator('.player-portrait-image,.player-team-watermark').evaluateAll(async nodes => { await Promise.all(nodes.map(async node => { const image = node as HTMLImageElement; image.loading = 'eager'; await image.decode().catch(() => {}); })); });
        await page.screenshot({ path: `docs/qa/pre-release/${name.replaceAll(' ', '-').toLowerCase()}-${width}.png`, fullPage: true, animations: 'disabled' });
      }
    }
    for (const state of [createRun(1, data), review(), apply(review(), { type: 'START_TOURNAMENT' }), apply(apply(review(), { type: 'START_TOURNAMENT' }), { type: 'SIMULATE', ordinal: 0 })]) {
      await page.evaluate(({ state, key }) => localStorage.setItem(key, JSON.stringify(state)), { state, key: SAVE_KEY });
      await page.reload(); await page.locator('.site-header').waitFor(); await fit(page);
      if (process.env.RELEASE_SCREENSHOTS === '1' && [390, 1440].includes(width)) await page.screenshot({ path: `docs/qa/pre-release/${state.screen}${state.currentSeries ? '-live' : ''}-${width}.png`, fullPage: true, animations: 'disabled' });
    }
    await page.evaluate(({ run, key }) => localStorage.setItem(key, JSON.stringify(run)), { run, key: SAVE_KEY }); await page.reload();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Menu', exact: true }).focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await page.keyboard.press('Escape'); await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
  await page.setViewportSize({ width: 844, height: 390 }); await fit(page);
});

test('missing portraits and logos export fallback imagery without changing completed results', async ({ page }) => {
  await page.route('**/portraits/**/*.webp', route => route.fulfill({ status: 404, body: '' }));
  await page.route('**/team-logos/v/*.webp', route => route.fulfill({ status: 404, body: '' }));
  const run = completed(); await init(page, run);
  await expect(page.locator('.result-roster [data-placeholder=true]')).toHaveCount(5);
  await expect(page.locator('.player-team-watermark')).toHaveCount(0);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Image' }).click();
  const download = await downloading;
  const stream = await download.createReadStream(); const chunks: Buffer[] = []; for await (const chunk of stream!) chunks.push(chunk);
  const png = Buffer.concat(chunks); expect(png.readUInt32BE(16)).toBe(1200); expect(png.readUInt32BE(20)).toBe(675);
  expect(await saved(page)).toEqual(run);
});

test('a newly completed championship shows grouped unlocks once and persists them across refresh', async ({ page }) => {
  const time = new Date('2026-12-01T12:00:00Z'); await page.clock.install({ time }); await page.clock.pauseAt(new Date(time.valueOf() + 1000));
  let run = apply(review(144), { type: 'START_TOURNAMENT' });
  while (run.stage !== 'final' && run.status === 'active') {
    run = apply(run, { type: 'SIMULATE', ordinal: run.ordinal }); run = apply(apply(run, { type: 'SKIP' }), { type: 'ADVANCE', ordinal: run.ordinal });
  }
  expect(run.stage).toBe('final');
  await init(page, run, { tutorialDone: true, speed: 'instant' });
  await expect(page.locator('.mvp-badge')).toHaveCount(0);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => (await saved(page)).status).toBe('champion');
  await page.clock.runFor(1500);
  await expect(page.locator('.unlock-notice')).toHaveCount(1);
  await expect(page.locator('.unlock-notice')).toContainText('World Champion');
  await expect(page.locator('.result-achievements')).toContainText('World Champion');
  await page.reload();
  await expect(page.locator('.mvp-badge')).toHaveCount(1);
  await expect(page.locator('.unlock-notice')).toHaveCount(0);
  await expect(page.locator('.result-achievements')).toContainText('World Champion');
});

test('mobile match controls remain reachable while rosters can collapse', async ({ page }, info) => {
  test.skip(!['mobile', 'webkit-mobile'].includes(info.project.name), 'Touch viewport layout.');
  const time = new Date('2026-12-01T12:00:00Z'); await page.clock.install({ time }); await page.clock.pauseAt(new Date(time.valueOf() + 1000));
  await init(page, apply(review(), { type: 'START_TOURNAMENT' }));
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeInViewport();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Collapse roster', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Show roster', exact: true })).toHaveCount(1);
  await page.locator('.current-map').scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeInViewport();
  await expect(page.getByLabel('Simulation speed')).toBeInViewport();
  await expect(page.locator('.scoreboard')).toBeInViewport();
  await fit(page);
});

test('archived result navigation returns home and replay preserves an active draft until confirmation', async ({ page }) => {
  const active = createRun(7, data);
  const store = addCompletedRun(emptyProgress(), completed(), data, '2026-12-01T00:00:00.000Z');
  await page.addInitScript(raw => { localStorage.setItem('cm:progress', raw); }, JSON.stringify(store));
  await init(page, active);
  await navigate(page, 'History'); await page.getByRole('button', { name: 'Run actions' }).click();
  await page.getByRole('button', { name: 'Share result' }).click();
  await page.getByRole('button', { name: 'Champs Mayhem home' }).click();
  await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download Image' })).toHaveCount(0);
  await navigate(page, 'History'); await page.getByRole('button', { name: 'Run actions' }).click();
  await page.getByRole('button', { name: 'Share result' }).click();
  await page.getByRole('button', { name: 'Play Again' }).click();
  await expect(page.getByRole('dialog', { name: 'Draft a new legacy?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep current run' }).click();
  expect(await saved(page)).toEqual(active);
});


test('Stats follows imported history, player details and deletion', async ({ page }) => {
  await init(page);
  await navigate(page, 'Stats');
  await expect(page.locator('.stat-tiles strong').first()).toHaveText('0');
  await fit(page);
  await page.locator('.daily-button').click();
  await expect(page.locator('.daily-popup .week > span')).toHaveCount(7);
  await page.keyboard.press('Escape');
  const win = completed(144);
  expect(win.status).toBe('champion');
  let store = addCompletedRun(emptyProgress(), win, data, new Date().toISOString());
  for (const seed of [11,12]) {
    store = addCompletedRun(store, completed(seed), data, new Date().toISOString());
  }
  await navigate(page, 'History');
  const file = { name:'stats.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(store)) };
  await page.getByLabel('Import history').setInputFiles(file);
  await expect(page.locator('.archive-list article')).toHaveCount(3);
  await navigate(page, 'Stats');
  await expect(page.locator('.daily-button')).toHaveText('1');
  await expect(page.locator('.daily-button .ignite')).toHaveCount(0);
  await expect(page.locator('.stat-tiles strong').first()).toHaveText('3');
  if (page.viewportSize()!.width > 1000) {
    for (const width of [320,375,430,768,1024,1201,1440]) {
      await page.setViewportSize({width,height:900});
      await page.evaluate(() => scrollTo({ top:0, behavior:'instant' }));
      await fit(page);
      await expect(page.locator('.daily-button'), 'header at '+width+'px').toBeInViewport({ratio:0.99});
    }
  }
  await page.getByLabel('Time range').selectOption('7');
  await page.getByRole('button', { name:'Players', exact:true }).click();
  await fit(page);
  const table = page.locator('.dashboard table');
  await expect(table.locator('tbody tr')).toHaveCount(10);
  await table.getByRole('button', { name:/Pick rate/ }).click();
  await expect(table.locator('th[aria-sort=descending]')).toContainText('Pick rate');
  await page.locator('.stat-pages button').last().click();
  await expect(page.locator('.stat-pages')).toContainText('2 / 2');
  const player = data.cardById.get(win.roster.flex!)!;
  await page.getByRole('searchbox').fill(player.handle);
  await table.locator('.stat-player').first().click();
  await expect(page.locator('.album-detail')).toContainText(player.handle);
  await page.keyboard.press('Escape');
  await page.getByLabel('Player versions').selectOption({index:1});
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await page.getByLabel('Role', {exact:true}).selectOption('flex');
  await page.getByLabel('Champions year').selectOption(String(player.year));
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name:'Drafting', exact:true }).click();
  await expect(page.locator('.dashboard tbody tr')).toHaveCount(10);
  await page.locator('.dashboard thead button').last().click();
  await expect(page.locator('.dashboard tbody tr')).toHaveCount(0);
  await page.getByRole('spinbutton').fill('1');
  await expect(page.locator('.dashboard tbody tr')).toHaveCount(10);
  await fit(page);
  await navigate(page, 'History');
  await page.getByRole('button', { name: `Run actions ${win.seed}` }).click();
  await page.getByRole('button', { name:'Delete run '+win.seed }).click();
  await page.getByRole('button', { name:'Confirm deletion' }).click();
  await expect(page.locator('.archive-list article')).toHaveCount(2);
  await page.reload();
  await navigate(page, 'Stats');
  await expect(page.locator('.stat-tiles strong').first()).toHaveText('2');
});


test('Stats celebrates only the first live championship of a local day', async ({ page }) => {
  const time = new Date('2026-12-01T12:00:00Z'); await page.clock.install({ time }); await page.clock.pauseAt(new Date(time.valueOf() + 1000));
  function beforeFinal(seed:number) {
    let run = apply(review(seed), { type: 'START_TOURNAMENT' });
    while (run.stage !== 'final' && run.status === 'active') {
      run = apply(run, { type: 'SIMULATE', ordinal: run.ordinal }); run = apply(apply(run, { type: 'SKIP' }), { type: 'ADVANCE', ordinal: run.ordinal });
    }
    expect(run.stage).toBe('final');
    return run;
  }
  const run = beforeFinal(144);
  await init(page, run, { tutorialDone: true, speed: 'instant' });
  await expect(page.locator('.mvp-badge')).toHaveCount(0);
  const pending = await saved(page);
  await page.locator('.daily-button').click();
  await expect(page.locator('.daily-popup')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await saved(page)).toEqual(pending);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => (await saved(page)).status).toBe('champion');
  await page.clock.runFor(1500);
  const flame = page.locator('.daily-button');
  await expect(flame).toHaveText('1');
  await expect(flame.locator('.ignite')).toHaveCount(1);
  await page.reload();
  await expect(flame).toHaveText('1');
  await expect(flame.locator('.ignite')).toHaveCount(0);
  // Play a different championship from the same calendar day.
  await page.evaluate(({ run, key }) => localStorage.setItem(key, JSON.stringify(run)),
    { run:beforeFinal(360), key:SAVE_KEY });
  await page.reload();
  await page.getByRole('button', { name:'Play', exact:true }).click();
  await expect.poll(async () => (await saved(page)).status).toBe('champion');
  await page.clock.runFor(1500);
  await expect(flame).toHaveText('1');
  await expect(flame.locator('.ignite')).toHaveCount(0);
  await page.clock.fastForward(86400000);
  await expect(flame).toHaveText('1');
  await page.keyboard.press('Escape');
  await flame.click();
  await expect(page.locator('.daily-popup p')).toContainText('No championship');
  await page.keyboard.press('Escape');
  await page.clock.fastForward(86400000);
  await expect(flame).toHaveText('0');
  await navigate(page,'Stats');
  await expect(page.locator('.stat-tiles strong').first()).toHaveText('2');
  await expect(page.locator('.daily-numbers strong').last()).toHaveText('1');
});

test('archive groups, filters and pages completed runs and reads the frozen journey inline', async ({ page }) => {
  const win = completed();
  expect(win.status).toBe('champion');
  let store = emptyProgress();
  for (let seed = 1; seed <= 10; seed++) {
    store = addCompletedRun(store, completed(seed), data, new Date(2026, 11, 24, 10, seed).toISOString());
  }
  store = addCompletedRun(store, win, data, new Date(2026, 11, 25, 12).toISOString());
  await page.addInitScript(raw => localStorage.setItem('cm:progress', raw), JSON.stringify(store));
  await init(page);
  await navigate(page, 'History');
  const rows = page.locator('.run-record');
  await expect(rows).toHaveCount(10);
  await expect(page.locator('.archive-list h2')).toHaveCount(2);
  await expect(page.getByText('Showing 1–10 of 11 runs')).toBeVisible();
  await expect(rows.first().locator('.run-tile b')).toHaveText(Object.values(win.roster).map(id => data.cardById.get(id!)!.handle));
  await expect(rows.first().locator('.awarded')).toHaveCount(1);
  await fit(page);
  const summary = rows.first().locator('.archive-open');
  const scores = rows.first().locator('.run-scores strong');
  await expect(scores).toHaveText([`${win.groupWins}–${win.groupLosses}`, ...win.history.filter(series => series.stage !== 'group').map(series => series.score.join('–'))]);
  await expect(rows.first().locator('.run-tile b').first()).toHaveCSS('grid-row-start', '2');
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.run-details .mvp-badge')).toHaveCount(1);
  await page.getByRole('button', { name: 'Player details for' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Close player details' }).click();
  await expect(summary).toHaveAttribute('aria-expanded', 'true');
  const series = win.history.at(-1)!;
  const final = page.locator('.journey-heading').last();
  await expect(final.locator('.journey-score')).toHaveText(series.score.join('–'));
  await final.click();
  await expect(page.locator('.journey-map-score')).toHaveText(series.maps.map(map => map.score.join(' : ')));
  const map = page.locator('button.journey-map-card').first();
  await map.click();
  const line = series.broadcast!.maps.flat().find(round => round.line)?.line;
  await expect(page.locator('.journey-commentary')).toContainText(line!);
  await fit(page);
  await rows.nth(1).locator('.run-toggle').click();
  await expect(page.locator('.run-details')).toHaveCount(1);
  await page.getByRole('button', { name: 'Last page' }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: 'Champions', exact: true }).click();
  await page.getByLabel('Search by player').fill(data.cardById.get(win.roster.duelist!)!.handle.toUpperCase());
  await page.locator('.run-dates summary').click();
  await page.locator('.run-dates input').first().fill('2026-12-25');
  await page.locator('.run-dates summary').click();
  await page.getByLabel('Sort runs').selectOption({ label:'Oldest first' });
  await expect(rows).toHaveCount(1);
  await page.getByLabel('Search by player').fill('144');
  await expect(rows.first()).toContainText('Seed 144');
  await page.getByRole('button', { name: 'Eliminated', exact: true }).click();
  await expect(page.getByText('No tournaments match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'All runs' }).click();
  await page.getByLabel('Search by player').clear();
  await page.locator('.run-dates summary').click();
  await page.getByRole('button', { name:'All dates' }).click();
  await expect(rows.first()).toContainText('Seed 1');
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.getByRole('button', { name:'Run actions 144' }).click();
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }));
  await page.getByRole('button', { name: 'Copy seed' }).click();
  await expect(page.getByLabel('Seed to copy')).toHaveValue('144');
  await page.getByRole('button', { name:'Run actions 144' }).click();
  await page.getByRole('button', { name:'Delete run 144' }).click();
  await expect(page.locator('.run-details')).toHaveCount(0);
  await page.getByRole('button', { name:'Confirm deletion' }).click();
  await expect(page.getByText('Showing 1–10 of 10 runs')).toBeVisible();
  await page.getByRole('button', { name: 'Eliminated', exact: true }).click();
  await expect(page.locator('.awarded')).toHaveCount(0);
  await expect(page.locator('.run-scores .lost').first()).toBeVisible();
  await page.setViewportSize({ width: 768, height: 900 });
  await fit(page);
  await page.setViewportSize({ width: 320, height: 800 });
  await fit(page);
});

test('history and achievements survive a bad record, a second tab save and reload', async ({ page, context }) => {
  const store = addCompletedRun(emptyProgress(), completed(), data, '2026-12-01T00:00:00.000Z');
  await init(page);
  await page.evaluate(entries => {
    localStorage.setItem('cm:progress', JSON.stringify({ version: 2, runs: [{ run: null }, ...entries] }));
  }, store.runs);
  await page.reload();
  await navigate(page, 'History');
  await expect(page.locator('.archive-list article')).toHaveCount(1);
  await expect(page.locator('.history-notice')).toBeVisible();
  const other = await context.newPage();
  await init(other, completed(145));
  await expect(page.locator('.archive-list article')).toHaveCount(2);
  await other.close();
  await page.reload();
  await navigate(page, 'History');
  await expect(page.locator('.archive-list article')).toHaveCount(2);
  await expect(page.locator('.history-notice')).toBeVisible();
  await navigate(page, 'Achievements');
  await expect(page.locator('.achievement-card.unlocked')).not.toHaveCount(0);
});
