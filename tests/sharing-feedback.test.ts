import { expect, it } from 'vitest';
import { shareText } from '../src/engine/share.ts';
import { feedbackReport, feedbackDestination } from '../src/features/feedback.ts';
import { createRun } from '../src/engine/state.ts';
import { syntheticGameData } from './fixtures.ts';
import { SLOTS } from '../src/engine/types.ts';
it('exports exact role provenance, frozen scores, champion-only MVP and URL without ratings', () => {
  const data = syntheticGameData();
  const run = createRun(1, data);
  SLOTS.forEach((slot, i) => { run.roster[slot] = data.cards[i].id; });
  run.status = 'champion'; run.screen = 'results'; run.groupWins = 2; run.groupLosses = 1; run.mvpCardId = run.roster.flex;
  const text = shareText(run, data, 'https://example.test');
  expect(text).toBe(`🏆 Champs Mayhem — World Champion\n\nDuelist: Synthetic 2021-synthetic-team-0 (Synthetic synthetic-team 2021)\nInitiator: Synthetic 2021-synthetic-team-1 (Synthetic synthetic-team 2021)\nController: Synthetic 2021-synthetic-team-2 (Synthetic synthetic-team 2021)\nSentinel: Synthetic 2021-synthetic-team-3 (Synthetic synthetic-team 2021)\nFlex: Synthetic 2021-synthetic-team-4 (Synthetic synthetic-team 2021)\n\nMVP: Synthetic 2021-synthetic-team-4 (2021)\n\nGroup Stage: 2W–1L\n\nhttps://example.test`);
  run.status = 'eliminated';
  expect(shareText(run, data)).not.toContain('MVP:');
  expect(text).not.toMatch(/rating|power|OVR/i);
});
it('feedback excludes diagnostics/contact unless explicitly supplied and allows only configured HTTPS destinations', () => {
  const report = feedbackReport({ category: 'Bug report', description: 'A button is clipped.', contact: '', playerId: '' });
  expect(report).toBe('Champs Mayhem Feedback\nCategory: Bug report\n\nA button is clipped.');
  expect(report).not.toMatch(/Browser|Seed|Resolution|Contact|localStorage/);
  expect(feedbackDestination('javascript:alert(1)')).toBeNull();
  expect(feedbackDestination('https://github.com/owner/repo/issues')).toBe('https://github.com/owner/repo/issues/new');
  expect(feedbackReport({ category: 'Bug report', description: 'Problem', contact: 'optional@example.test', playerId: 'card-1', diagnostics: { version: '1.7', screen: 'draft' } })).toContain('version: 1.7');
});
