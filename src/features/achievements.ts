export const categories = ['Tournament', 'Drafting', 'Player Collection', 'Special Challenges', 'Daily Streak'] as const;
export type Category = typeof categories[number];
export type Group = 'Discovery' | 'Champion' | 'MVP';
type Rarity = 'Common' | 'Rare' | 'Epic' | 'Legendary';
export type Condition =
  | 'firstWin' | 'streak2' | 'streak5' | 'streak10' | 'complete50' | 'completed' | 'wins'
  | 'finalSweep' | 'finalDecider' | 'noRerolls' | 'lastChance' | 'classYear' | 'fiveYears' | 'fiveTeams'
  | 'draft50' | 'champion100' | 'mvpCards' | 'cardWins' | 'mvpYears' | 'fullRoster' | 'goldenGeneration'
  | 'noMapsLost' | 'upset' | 'lowestMvp' | 'redemption' | 'groupLoss' | 'perfectFinal' | 'airport'
  | 'reverseSweep' | 'choke' | 'overtime' | 'heartbreaker' | 'longWay' | 'daily' | 'completionist';

export interface AchievementDefinition {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: Category;
  condition: Condition;
  rarity: Rarity;
  group?: Group;
  target?: number;
  year?: number;
}

function collection(group: Group, condition: Condition, milestones: [number, string, Rarity, string?][]): AchievementDefinition[] {
  return milestones.map(([target, name, rarity, id]) => ({
    id: id ?? name.toLowerCase().replaceAll("'", '').replaceAll(' ', '-'),
    name, rarity, group, condition, target, category: 'Player Collection',
    icon: { Discovery: '⌕', Champion: '✦', MVP: '★' }[group],
    description: group === 'Discovery' ? `Discover ${target} unique cards.`
      : `Collect ${target} unique ${group} ${target === 1 ? 'card' : 'cards'}.`,
  }));
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  { id: 'world-champion', name: 'World Champion', description: 'Win your first tournament.', icon: '🏆', category: 'Tournament', condition: 'firstWin', rarity: 'Common' },
  { id: 'back-to-back', name: 'Back-to-Back', description: 'Win two consecutive tournaments.', icon: 'Ⅱ', category: 'Tournament', condition: 'streak2', target: 2, rarity: 'Rare' },
  { id: 'dynasty', name: 'Dynasty', description: 'Win five consecutive tournaments.', icon: '♛', category: 'Tournament', condition: 'streak5', target: 5, rarity: 'Epic' },
  { id: 'dynasty-builder', name: 'Dynasty Builder', description: 'Win ten consecutive tournaments.', icon: '♛', category: 'Tournament', condition: 'streak10', target: 10, rarity: 'Legendary' },
  { id: 'clean-sweep', name: 'Clean Sweep', description: 'Win the final 3–0.', icon: 'Ⅲ', category: 'Tournament', condition: 'finalSweep', rarity: 'Rare' },
  { id: 'down-to-the-wire', name: 'Down to the Wire', description: 'Win the final 3–2.', icon: '⚡', category: 'Tournament', condition: 'finalDecider', rarity: 'Rare' },
  { id: 'veteran-manager', name: 'Veteran Manager', description: 'Complete 50 tournaments.', icon: '▥', category: 'Tournament', condition: 'complete50', target: 50, rarity: 'Rare' },
  { id: 'veteran', name: 'Veteran', description: 'Complete 100 tournaments.', icon: '▥', category: 'Tournament', condition: 'completed', target: 100, rarity: 'Epic' },
  { id: 'centurion', name: 'Centurion', description: 'Win 100 tournaments.', icon: '♜', category: 'Tournament', condition: 'wins', target: 100, rarity: 'Legendary' },

  { id: 'trust-your-instincts', name: 'Trust Your Instincts', description: 'Win without using a reroll.', icon: '◎', category: 'Drafting', condition: 'noRerolls', rarity: 'Common' },
  { id: 'last-chance', name: 'Last Chance', description: 'Win after using all three rerolls.', icon: '↻', category: 'Drafting', condition: 'lastChance', rarity: 'Common' },
  ...[2021, 2022, 2023, 2024, 2025, 2026].map((year): AchievementDefinition => ({
    id: year === 2021 ? 'old-school' : `class-of-${year % 100}`,
    name: `Class of '${year % 100}`, description: `Win with five Champions ${year} cards.`,
    icon: `’${year % 100}`, category: 'Drafting', condition: 'classYear', year, rarity: 'Epic',
  })),
  { id: 'across-the-eras', name: 'Across the Eras', description: 'Win with five different Champions years.', icon: '◷', category: 'Drafting', condition: 'fiveYears', rarity: 'Rare' },
  { id: 'international-squad', name: 'International Squad', description: 'Win with five different organizations.', icon: '✧', category: 'Drafting', condition: 'fiveTeams', rarity: 'Common' },

  ...collection('Discovery', 'draft50', [
    [10, 'First Pages', 'Common'], [25, 'Prospect Hunter', 'Common'], [50, 'Talent Scout', 'Common', 'talent-scout'],
    [100, 'Archivist', 'Rare'], [200, 'Historian', 'Rare'], [350, 'VCT Encyclopedia', 'Epic'],
  ]),
  { id: 'complete-archive', name: 'Complete Archive', description: 'Discover every collectible card.', icon: '▤', category: 'Player Collection', group: 'Discovery', condition: 'draft50', rarity: 'Legendary' },
  ...collection('Champion', 'champion100', [
    [5, 'First Five', 'Common'], [15, 'Golden Fifteen', 'Common'], [30, "Winners' Circle", 'Rare'],
    [60, 'Golden Collection', 'Rare'], [100, 'Champion Collector', 'Epic', 'champion-collector'], [200, 'Golden Dynasty', 'Legendary'],
  ]),
  { id: 'dynasty-player', name: 'Dynasty Player', description: 'Win three tournaments with the same card.', icon: 'Ⅲ', category: 'Player Collection', group: 'Champion', condition: 'cardWins', target: 3, rarity: 'Rare' },
  { id: 'franchise-player', name: 'Franchise Player', description: 'Win ten tournaments with the same card.', icon: '♛', category: 'Player Collection', group: 'Champion', condition: 'cardWins', target: 10, rarity: 'Epic' },
  { id: 'full-roster', name: 'Full Roster', description: 'Collect every Champion card from one team and year.', icon: '⚑', category: 'Player Collection', group: 'Champion', condition: 'fullRoster', rarity: 'Epic' },
  ...collection('MVP', 'mvpCards', [
    [1, 'Star Player', 'Common'], [5, 'All-Star Five', 'Rare'], [10, 'Elite Ten', 'Rare'],
    [25, 'Star-Studded', 'Epic'], [50, 'Icon Collector', 'Epic'], [75, 'Hall of Legends', 'Legendary'],
  ]),
  { id: 'timeless-talent', name: 'Timeless Talent', description: 'Earn MVP with the same player in three Champions years.', icon: '◷', category: 'Player Collection', group: 'MVP', condition: 'mvpYears', target: 3, rarity: 'Legendary' },
  { id: 'golden-generation', name: 'Golden Generation', description: 'Collect every MVP card from one team and year.', icon: '★', category: 'Player Collection', group: 'MVP', condition: 'goldenGeneration', rarity: 'Legendary' },

  { id: 'invincible', name: 'Invincible', description: 'Win without losing a map.', icon: '◈', category: 'Special Challenges', condition: 'noMapsLost', rarity: 'Epic' },
  { id: 'against-all-odds', name: 'Against All Odds', description: 'Defeat a higher-powered final opponent.', icon: '↗', category: 'Special Challenges', condition: 'upset', rarity: 'Rare' },
  { id: 'unlikely-hero', name: 'Unlikely Hero', description: 'Your lowest-rated roster card wins tournament MVP.', icon: '★', category: 'Special Challenges', condition: 'lowestMvp', rarity: 'Rare' },
  { id: 'redemption', name: 'Redemption', description: 'Win immediately after a group-stage elimination.', icon: '↻', category: 'Special Challenges', condition: 'redemption', rarity: 'Rare' },
  { id: 'the-long-road', name: 'The Long Road', description: 'Win after losing a group-stage series.', icon: '⌁', category: 'Special Challenges', condition: 'groupLoss', rarity: 'Rare' },
  { id: 'perfect-final', name: 'Perfect Final', description: 'Win a Grand Final map 13–0.', icon: '✧', category: 'Special Challenges', condition: 'perfectFinal', rarity: 'Epic' },
  { id: 'airport-speedrun', name: 'Airport Speedrun', description: 'Lose a map 0–13 at any stage.', icon: '✈', category: 'Special Challenges', condition: 'airport', rarity: 'Rare' },
  { id: 'never-back-down', name: 'Never Back Down', description: 'Come back from 0–2 to win a best-of-five 3–2.', icon: '↗', category: 'Special Challenges', condition: 'reverseSweep', rarity: 'Epic' },
  { id: 'generational-choke', name: 'Generational Choke', description: 'Lead 2–0 and lose a best-of-five 2–3.', icon: '↘', category: 'Special Challenges', condition: 'choke', rarity: 'Epic' },
  { id: 'overtime-hero', name: 'Overtime Hero', description: 'Win a Grand Final map in overtime.', icon: '⚡', category: 'Special Challenges', condition: 'overtime', rarity: 'Rare' },
  { id: 'heartbreaker', name: 'Heartbreaker', description: 'Lose the deciding Grand Final map in overtime.', icon: '♡', category: 'Special Challenges', condition: 'heartbreaker', rarity: 'Epic' },
  { id: 'the-long-way-home', name: 'The Long Way Home', description: 'Win every playoff series on its deciding map to take the title.', icon: '⌁', category: 'Special Challenges', condition: 'longWay', rarity: 'Epic' },
  ...(['Getting Started', 'Perfect Week', 'Consistency', 'Unstoppable', 'One Hundred Days'] as const).map((name, index): AchievementDefinition => {
    const target = [3, 7, 14, 30, 100][index];
    return {
      id: name.toLowerCase().replaceAll(' ', '-'), name, target, icon: '◷', category: 'Daily Streak',
      condition: 'daily', description: `Win a championship on ${target} consecutive days.`,
      rarity: target === 3 ? 'Common' : target === 7 ? 'Rare' : target === 100 ? 'Legendary' : 'Epic',
    };
  }),
  { id: 'completionist', name: 'Completionist', description: 'Unlock every other achievement.', icon: '♛', category: 'Special Challenges', condition: 'completionist', rarity: 'Legendary' },
];

export const requiredAwards = ACHIEVEMENTS.filter(item => item.condition !== 'completionist');
