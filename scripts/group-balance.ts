import assert from 'node:assert/strict';
import { readPreparedData } from './validate-data.ts';
import { getSlotPools } from '../src/engine/draft.ts';
import { SLOTS } from '../src/engine/types.ts';
import { draftOpponent } from '../src/engine/opponent.ts';
import { createRng, seriesStreams } from '../src/engine/random.ts';
import { selectSeriesWinner } from '../src/engine/balance.ts';
import { groupPowers, groupOdds, sampleGroup, groupWinner, comebackProbability } from '../src/engine/group.ts';
import { planSeries } from '../src/engine/scores.ts';

const trials = 100_000;
const { data } = readPreparedData();
const pools = getSlotPools(data);
const powers = [75, 77, 80, 82, 85, 86, 88, 90, 92, 95, 100];
const rows = powers.map(power => ({
  power, expected: 0, previous: 0, qualified: 0, deciders: 0, oldDeciders: 0,
  scores: new Set<string>(), maps: new Set<string>(), paths: new Set<string>(),
}));

// Paired power comparison on the same prepared opponent schedules.
for (let seed = 0; seed < trials; seed++) {
  const rng = createRng(seed);
  const ids: string[] = [];
  for (const slot of SLOTS) {
    const pool = pools[slot];
    let index = seed % pool.length;
    while (ids.includes(pool[index].player_id)) index = (index + 1) % pool.length;
    ids.push(pool[index].player_id);
  }
  const first = draftOpponent('group', data, ids, [], rng);
  assert(first.ok);
  const start = rng.state();
  const opponents = groupPowers(data, ids, first, start);
  const seeds = [start];
  const faced = [first.signature];
  for (let i = 1; i < 3; i++) {
    rng.next();
    const next = draftOpponent('group', data, ids, faced, rng);
    assert(next.ok && next.power === opponents[i]);
    faced.push(next.signature);
    seeds.push(rng.state());
  }
  const draws = seeds.map(value => seriesStreams(createRng(value)).outcome.next());
  for (const row of rows) {
    const { power } = row;
    const wins = opponents.map((other, i) => selectSeriesWinner(power, other, 'group', draws[i]) === 'user');
    const passed = wins.filter(Boolean).length >= 2;
    row.previous += Number(passed);
    row.oldDeciders += Number(passed && wins[0] !== wins[1]);
    row.expected += groupOdds(power, opponents).qualify;
    const path = sampleGroup(power, opponents, start);
    assert.equal(path, sampleGroup(power, opponents, start));
    row.paths.add(path);
    row.qualified += Number(path.endsWith('W'));
    row.deciders += Number(path.endsWith('W') && path.length === 3);
    for (let i = 0; i < path.length; i++) {
      const play = () => {
        const streams = seriesStreams(createRng(seeds[i]));
        return planSeries('group', power, opponents[i], streams.outcome, streams.scores, undefined, groupWinner(path, i));
      };
      const series = play();
      if (seed < 100) assert.deepEqual(series, play());
      const score = [0, 0];
      for (const map of series.maps) {
        const rounds = [0, 0];
        for (const side of map.rounds) {
          rounds[side === 'user' ? 0 : 1]++;
          const high = Math.max(...rounds);
          const margin = Math.abs(rounds[0] - rounds[1]);
          if (high >= 13 && margin >= 2) assert.equal(high + Math.min(...rounds), map.rounds.length);
        }
        const side = map.winner === 'user' ? 0 : 1;
        assert(rounds[side] >= 13 && rounds[side] - rounds[1 - side] >= 2);
        assert(rounds[0] === map.score[0] && rounds[1] === map.score[1]);
        row.maps.add(map.score.join('-'));
        score[side]++;
      }
      assert(score[0] === series.score[0] && score[1] === series.score[1]);
      assert(score[path[i] === 'W' ? 0 : 1] === 2 && Math.min(...score) < 2 && series.maps.at(-1)?.winner === series.winner);
      row.scores.add(score.join('-'));
    }
  }
}
for (const row of rows) {
  const { power, expected, previous, qualified, deciders, oldDeciders, maps, scores, paths } = row;
  console.log({ power, expected: expected / trials, previous, qualified, deciders, oldDeciders,
    conditional: deciders / qualified, maps: maps.size, scores: [...scores], paths: [...paths] });
  assert(Math.abs(qualified - expected) < 5 * Math.sqrt(expected * (1 - expected / trials)) + 1);
  const rate = comebackProbability(power);
  assert(Math.abs(deciders - qualified * rate) < 5 * Math.sqrt(qualified * rate * (1 - rate)));
  assert(scores.size >= 2 && maps.size >= 10);
}
