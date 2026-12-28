import manifest from '../../src/image-assets.json' with { type: 'json' };
import { test, expect } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { loadDataset } from '../../src/engine/data.ts';
import { createRun, reduceRun } from '../../src/engine/state.ts';
import { emptyRoster, getEligibleTeams, getLegalSlots } from '../../src/engine/draft.ts';
import { restoreSave, SAVE_KEY } from '../../src/engine/save.ts';
import { portraitFraming } from '../../src/components/portrait-presentation.ts';

const data = loadDataset(JSON.parse(readFileSync(new URL('../../data/champions.json', import.meta.url), 'utf8')));
const output = 'portrait-reports/2023/application';

test('eligible 2023 cards use historical portraits through draft and reload', async ({ page }, info) => {
  test.setTimeout(300000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  mkdirSync(`${output}/cards`, { recursive: true });
  let inspected = 0;
  const eligible = new Set(getEligibleTeams(emptyRoster(), data).map(team => team.id));
  for (const team of data.team_versions.filter(team => team.year === 2023)) {
    if (!eligible.has(team.id)) {
      expect(team.player_card_ids.every(id => getLegalSlots(data.cardById.get(id)!, emptyRoster(), data).length === 0)).toBe(true);
      continue;
    }
    let run = createRun(1, data);
    for (let seed = 2; seed <= 1000 && !run.offers.includes(team.id); seed++) run = createRun(seed, data);
    expect(run.offers).toContain(team.id);
    run = reduceRun(run, { type: 'CHOOSE_TEAM', teamId: team.id }, data);
    expect(restoreSave(JSON.stringify(run), data).ok).toBe(true);
    await page.evaluate(({ key, run }) => localStorage.setItem(key, JSON.stringify(run)), { key: SAVE_KEY, run });
    await page.reload();
    await page.locator('.picker-player').first().waitFor();
    for (const card of await page.locator('.picker-player').all()) {
      const id = (await card.getAttribute('data-card-id'))!;
      const path = manifest.portraits[id as keyof typeof manifest.portraits][page.viewportSize()!.width < 480 ? 'thumbnail' : 'standard'].url;
      const available = existsSync(`public${path}`);
      const image = card.locator('.player-portrait-image');
      await expect(image).toHaveAttribute('src', /.+/);
      await image.evaluate(async node => { const image = node as HTMLImageElement; image.loading = 'eager'; await image.decode(); });
      await expect(image).toHaveAttribute('src', available ? path : '/portraits/player-card-placeholder.svg');
      await expect(card.locator('.player-portrait-stage')).toHaveAttribute('data-placeholder', String(!available));
      expect(await image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      if (available) expect(portraitFraming[id]?.method, id).toBe('pipeline');
      if (info.project.name === 'desktop') await card.screenshot({ path: `${output}/cards/${id.replaceAll(':', '-')}.png` });
      inspected++;
    }
    await page.locator('.picker-panel').screenshot({ path: `${output}/picker-${team.team_id}-${info.project.name}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    const first = data.cardById.get(team.player_card_ids[0])!;
    const slot = getLegalSlots(first, run.roster, data)[0];
    run = reduceRun(run, { type: 'PICK', cardId: first.id, slot, pick: 0 }, data);
    expect(restoreSave(JSON.stringify(run), data).ok).toBe(true);
    await page.evaluate(({ key, run }) => localStorage.setItem(key, JSON.stringify(run)), { key: SAVE_KEY, run });
    await page.reload();
    await expect(page.locator(`.roster-slot[data-card-id="${first.id}"]`)).toBeVisible();
  }
  expect(inspected).toBe(data.cards.filter(card => card.year === 2023 && getLegalSlots(card, emptyRoster(), data).length).length);
});
