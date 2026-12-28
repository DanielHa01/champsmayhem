"""Synthetic source rows for the documented Champions 2023 statistics exception."""
import copy
import unittest

from extract_champions_v2 import aggregate, player_power, total


def synthetic_source(valid_rounds=(17, 17, 17), missing_key=('247096', '137389')):
    matches = [
        {'match_id': match_id, 'event': 'Valorant Champions 2023',
         'status': 'completed', 'showmatch': False}
        for match_id in dict.fromkeys(['100', missing_key[0]])
    ]
    maps = [
        {'match_id': '100', 'game_id': str(index), 'round_count': rounds,
         'score_a': None, 'score_b': None}
        for index, rounds in enumerate(valid_rounds)
    ] + [{'match_id': missing_key[0], 'game_id': missing_key[1],
          'round_count': 28, 'score_a': 13, 'score_b': 15}]
    rows = []
    for player_id in range(10):
        for index, map_row in enumerate(maps):
            missing = index == len(valid_rounds)
            rows.append({
                'player_id': str(player_id), 'team_id': '1',
                'match_id': map_row['match_id'], 'game_id': map_row['game_id'],
                'agent': 'sova' if missing else 'jett',
                'rating': None if missing else 1.1,
                'acs': None if missing else 100 * (index + 1),
                'adr': None if missing else 120,
                'kast': None if missing else 70,
                'kills': 10, 'deaths': 8, 'assists': 4,
                'first_kills': None if missing else 2,
                'first_deaths': None if missing else 1,
            })
    return {'matches': matches, 'maps': maps, 'rounds': [], 'player_map': rows,
            'players': [{'player_id': str(i), 'handle': f'Synthetic {i}'} for i in range(10)],
            'teams': [{'team_id': '1', 'name': 'Synthetic team'}]}


def export(source):
    return aggregate(source, {2023}, 'synthetic-source')


class ExtractionTests(unittest.TestCase):
    def test_documented_map_restores_eligibility_at_eighty_percent_policy(self):
        for valid_rounds, original_percent in [((17, 17, 17), 64.557), ((34, 34, 34), 78.4615)]:
            with self.subTest(valid_rounds=valid_rounds):
                result = export(synthetic_source(valid_rounds))
                self.assertTrue(all(card['draft_eligible'] for card in result['cards']))
                self.assertEqual(len(result['cards']), 10)
                self.assertEqual(result['report']['minimum_acs_coverage'], 0.8)
                acs = result['report']['coverage_adjustments'][0]['metrics']['acs']
                self.assertEqual(acs['original_percent'], original_percent)
                self.assertEqual(acs['adjusted_percent'], 100)
                self.assertEqual(acs['excluded_rounds'], 28)

    def test_kda_agents_roles_and_results_keep_the_excluded_map(self):
        source = synthetic_source()
        before = copy.deepcopy(source)
        result = export(source)
        card = result['cards'][0]
        self.assertEqual(card['rounds_played'], 79)
        self.assertEqual(card['maps_played'], 4)
        self.assertEqual(card['stats']['kills'], 40)
        self.assertEqual(card['stats']['deaths'], 32)
        self.assertEqual(card['stats']['assists'], 16)
        self.assertEqual(card['stats']['kpr'], 0.5063)
        self.assertEqual(card['stats']['dpr'], 0.4051)
        self.assertEqual(card['stats']['apr'], 0.2025)
        self.assertEqual(card['agents'], {'jett': 51, 'sova': 28})
        self.assertEqual(card['role_shares'], {'duelist': 0.6456, 'initiator': 0.3544})
        self.assertEqual(result['report']['by_year']['2023']['maps'], 4)
        self.assertEqual(result['report']['by_year']['2023']['matches'], 2)
        self.assertEqual(source, before)

    def test_missing_first_duel_counts_and_rates_use_their_own_denominators(self):
        card = export(synthetic_source())['cards'][0]
        self.assertEqual(card['stats']['acs'], 200)
        self.assertEqual(card['stats']['first_kills'], 6)
        self.assertEqual(card['stats']['first_deaths'], 3)
        self.assertEqual(card['stats']['fkpr'], 0.1176)
        self.assertEqual(card['stats']['fdpr'], 0.0588)
        for field in ('rating', 'acs', 'adr', 'kast', 'first_kills', 'first_deaths'):
            self.assertEqual(card['coverage_denominators'][field], 51)
            self.assertEqual(card['coverage_rounds'][field], 51)
        for field in ('kills', 'deaths', 'assists'):
            self.assertEqual(card['coverage_denominators'][field], 79)
            self.assertEqual(card['coverage_rounds'][field], 79)

    def test_exception_requires_both_identifiers(self):
        for missing_key in [('other-match', '137389'), ('247096', 'other-map')]:
            with self.subTest(missing_key=missing_key):
                result = export(synthetic_source(missing_key=missing_key))
                self.assertEqual(result['cards'], [])
                self.assertEqual(len(result['report']['excluded_cards']), 10)
                self.assertEqual(result['report']['metric_exclusions'], [])

    def test_unrelated_missing_acs_still_counts_against_coverage(self):
        source = synthetic_source()
        for row in source['player_map']:
            if row['game_id'] == '0':
                row['acs'] = None
        result = export(source)
        self.assertEqual(result['cards'], [])
        adjustment = result['report']['coverage_adjustments'][0]['metrics']['acs']
        self.assertEqual(adjustment['valid_rounds'], 34)
        self.assertEqual(adjustment['adjusted_denominator_rounds'], 51)
        self.assertEqual(adjustment['adjusted_percent'], 66.6667)

    def test_other_metric_missingness_does_not_reuse_the_acs_denominator(self):
        source = synthetic_source()
        for row in source['player_map']:
            if row['game_id'] == '0':
                row['adr'] = None
            elif row['game_id'] == '1':
                row['adr'] = 100
            elif row['game_id'] == '2':
                row['adr'] = 200
        result = export(source)
        metrics = result['report']['coverage_adjustments'][0]['metrics']
        self.assertEqual(metrics['adr']['valid_rounds'], 34)
        self.assertEqual(metrics['adr']['adjusted_denominator_rounds'], 51)
        self.assertEqual(metrics['adr']['adjusted_percent'], 66.6667)
        self.assertEqual(metrics['acs']['adjusted_percent'], 100)
        self.assertEqual(result['cards'][0]['stats']['adr'], 150)

    def test_global_coverage_threshold_remains_inclusive_eighty_percent(self):
        for valid_rounds, missing_rounds, eligible in [((40, 40), 20, True), ((40, 39), 21, False)]:
            with self.subTest(valid_rounds=valid_rounds):
                source = synthetic_source(valid_rounds)
                source['maps'].append({'match_id': '100', 'game_id': 'unapproved',
                                      'round_count': missing_rounds, 'score_a': None, 'score_b': None})
                for player_id in range(10):
                    row = next(r for r in source['player_map'] if r['player_id'] == str(player_id))
                    source['player_map'].append({**row, 'game_id': 'unapproved', 'acs': None})
                result = export(source)
                self.assertEqual(len(result['cards']), 10 if eligible else 0)

    def test_zero_remaining_acs_rounds_cannot_become_eligible(self):
        result = export(synthetic_source(valid_rounds=()))
        self.assertEqual(result['cards'], [])
        acs = result['report']['coverage_adjustments'][0]['metrics']['acs']
        self.assertEqual(acs['adjusted_denominator_rounds'], 0)
        self.assertIsNone(acs['adjusted_percent'])

    def test_no_recorded_counts_stay_null_instead_of_becoming_zero(self):
        self.assertEqual(total([], 'first_kills'), (None, 0))

    def test_exception_rejects_a_mismatched_year_or_round_count(self):
        for field, value in [('year', 2024), ('rounds', 27)]:
            with self.subTest(field=field):
                source = synthetic_source()
                if field == 'year':
                    for match in source['matches']:
                        match['event'] = 'Valorant Champions 2024'
                    years = {2024}
                else:
                    source['maps'][-1]['score_a'] = 12
                    years = {2023}
                with self.assertRaisesRegex(ValueError, 'unexpected year/rounds'):
                    aggregate(source, years, 'synthetic-source')

    def test_report_identifies_only_the_documented_map(self):
        result = export(synthetic_source())
        exclusions = result['report']['metric_exclusions']
        self.assertEqual(len(exclusions), 1)
        exclusion = exclusions[0]
        self.assertEqual(exclusion['match_id'], '247096')
        self.assertEqual(exclusion['map_id'], '137389')
        self.assertEqual(exclusion['rounds'], 28)
        self.assertIn('lobby remake', exclusion['reason'])
        self.assertEqual(set(exclusion['metrics']),
                         {'rating', 'acs', 'adr', 'kast', 'first_kills', 'first_deaths'})
        self.assertEqual(len(exclusion['affected_card_ids']), 10)
        self.assertEqual(result['report']['coverage']['acs'], 0.6456)
        self.assertEqual(result['report']['adjusted_coverage']['acs'], 1)

    def test_one_map_cards_stay_removed_without_changing_power_math(self):
        source = synthetic_source()
        row = {**source['player_map'][0], 'player_id': 'single-map'}
        source['players'].append({'player_id': 'single-map', 'handle': 'Synthetic one-map'})
        source['player_map'].append(row)
        result = export(source)
        self.assertNotIn('single-map', [c['player_id'] for c in result['cards']])
        self.assertEqual(result['report']['excluded_cards'][0]['player_id'], 'single-map')
        self.assertEqual(player_power(0.845, 150), 93.73)


if __name__ == '__main__':
    unittest.main()
