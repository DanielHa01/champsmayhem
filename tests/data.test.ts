import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadDataset } from '../src/engine/data';
import { syntheticCard, syntheticDataset, syntheticLineup, syntheticYears } from './fixtures';

describe('runtime dataset', () => {
  it('loads the prepared game data and keeps historical rating and game power separate', () => {
    const prepared: unknown = JSON.parse(readFileSync(new URL('../data/champions.json', import.meta.url), 'utf8'));
    const data = loadDataset(prepared);
    expect(data.years).toEqual([2021, 2022, 2023, 2024, 2025, 2026]);
    expect(data.cards.length).toBeGreaterThan(0);
    expect(data.team_versions.length).toBeGreaterThan(0);
    expect(data.cardById.get('champions-2021:188:474'))
      .toMatchObject({ stats: { rating: 1.07 }, overall_rating: 84.85 });
    expect(data.cards.some((card) => card.overall_rating === null && !card.draft_eligible)).toBe(true);
  });

  it('fingerprints used fields and ignores legacy opponent metadata', () => {
    const dataset = syntheticDataset();
    const original = loadDataset(dataset);
    const legacy = {
      ...dataset,
      team_versions: dataset.team_versions.map((team) => ({
        ...team, lineup_ids: ['broken-reference'], opponent_eligible: 'ignored',
      })),
    };
    expect(loadDataset(legacy).fingerprint).toBe(original.fingerprint);
    const adjusted = syntheticDataset();
    adjusted.cards[0].overall_rating = 76.01;
    expect(loadDataset(adjusted).fingerprint).not.toBe(original.fingerprint);
  });

  it.each([
    { field: 'schema_version', value: 2, error: /schema_version/ },
    { field: 'rating_version', value: 'v3', error: /rating_version/ },
    { field: 'data_version', value: '', error: /data_version/ },
    { field: 'years', value: [2021, 2022, 2023, 2024, 2025, 2025], error: /years/ },
  ])('rejects invalid $field', ({ field, value, error }) => {
    expect(() => loadDataset({ ...syntheticDataset(), [field]: value })).toThrow(error);
  });

  it.each([
    { field: 'overall_rating', value: '85.00', error: /overall_rating/ },
    { field: 'overall_rating', value: 85.001, error: /overall_rating/ },
    { field: 'overall_rating', value: 99.01, error: /overall_rating/ },
    { field: 'overall_rating', value: null, error: /draft_eligible/ },
    { field: 'primary_role', value: 'flex', error: /primary_role/ },
    { field: 'role_shares', value: { duelist: 1.1 }, error: /role_shares/ },
    { field: 'role_shares', value: { duelist: 0.7, flex: 0.3 }, error: /role_shares/ },
    { field: 'role_shares', value: { duelist: 0.60001 }, error: /role_shares/ },
    { field: 'id', value: 'fake', error: /id/ },
    { field: 'player_id', value: ' ', error: /player_id/ },
  ])('rejects bad card $field ($value)', ({ field, value, error }) => {
    const dataset = syntheticDataset();
    expect(() => loadDataset({
      ...dataset,
      cards: [{ ...dataset.cards[0], [field]: value }, ...dataset.cards.slice(1)],
    })).toThrow(error);
  });

  it('rejects duplicate membership and unresolved roster references', () => {
    const dataset = syntheticDataset();
    const team = dataset.team_versions[0];
    team.player_card_ids.push(team.player_card_ids[0]);
    expect(() => loadDataset(dataset)).toThrow(/player_card_ids/);
    team.player_card_ids.pop();
    team.player_card_ids[0] = 'missing-card';
    expect(() => loadDataset(dataset)).toThrow(/player_card_ids/);
  });

  it('rejects missing represented years and cards outside their own team membership', () => {
    const dataset = syntheticDataset();
    const absentYear = syntheticDataset(dataset.cards.filter((card) => card.year !== 2025));
    expect(() => loadDataset(absentYear)).toThrow(/2025/);
    dataset.team_versions[0].player_card_ids.pop();
    expect(() => loadDataset(dataset)).toThrow(/membership/);
  });

  it('rejects pools with no complete roster, no >90 roster or infeasible opponent bands', () => {
    const noFlex = syntheticDataset(syntheticYears.flatMap((year) => syntheticLineup(90, year).slice(0, 4)));
    const capped = syntheticDataset(syntheticYears.flatMap((year) => syntheticLineup(90, year)));
    const noGroups = syntheticDataset(syntheticYears.flatMap((year) => syntheticLineup(95, year)));
    expect(() => loadDataset(noFlex)).toThrow(/complete roster/i);
    expect(() => loadDataset(capped)).toThrow(/above 90/i);
    expect(() => loadDataset(noGroups)).toThrow(/group/i);
  });

  it('preserves nulls and tolerates independent rounding of the known role shares', () => {
    const dataset = syntheticDataset();
    dataset.cards[0].role_shares = { duelist: 0.5001, initiator: 0.5 };
    const unevaluated = syntheticCard('duelist', 'unrated', null);
    const data = loadDataset(syntheticDataset([...dataset.cards, unevaluated]));
    expect(data.cardById.get(unevaluated.id)).toMatchObject({
      overall_rating: null, stats: { rating: 1.12, first_kills: null },
    });
    expect(data.cardById.get(dataset.cards[0].id)?.role_shares).toEqual({ duelist: 0.5001, initiator: 0.5 });
  });
});
