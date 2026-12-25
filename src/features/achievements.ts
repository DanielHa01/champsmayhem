export type Category = 'Tournament' | 'Drafting' | 'Player Collection' | 'Special Challenges';
export type Condition = 'firstWin' | 'streak2' | 'streak5' | 'noMapsLost' | 'finalSweep' | 'finalDecider' | 'upset' | 'noRerolls' | 'year2021' | 'fiveYears' | 'fiveTeams' | 'oneTeam' | 'lowestMvp' | 'redemption' | 'groupLoss' | 'draft50' | 'complete50' | 'champion100';
export interface AchievementDefinition { id: string; name: string; description: string; icon: string; category: Category; condition: Condition; target?: number }
export const ACHIEVEMENTS: AchievementDefinition[] = [
  { id: 'world-champion', name: 'World Champion', description: 'Win your first tournament.', icon: '🏆', category: 'Tournament', condition: 'firstWin' },
  { id: 'back-to-back', name: 'Back-to-Back', description: 'Win two consecutive tournaments.', icon: 'Ⅱ', category: 'Tournament', condition: 'streak2', target: 2 },
  { id: 'dynasty', name: 'Dynasty', description: 'Win five consecutive tournaments.', icon: '♛', category: 'Tournament', condition: 'streak5', target: 5 },
  { id: 'invincible', name: 'Invincible', description: 'Win without losing a map.', icon: '◈', category: 'Special Challenges', condition: 'noMapsLost' },
  { id: 'clean-sweep', name: 'Clean Sweep', description: 'Win the final 3–0.', icon: 'Ⅲ', category: 'Tournament', condition: 'finalSweep' },
  { id: 'down-to-the-wire', name: 'Down to the Wire', description: 'Win the final 3–2.', icon: '⚡', category: 'Tournament', condition: 'finalDecider' },
  { id: 'against-all-odds', name: 'Against All Odds', description: 'Defeat a higher-powered final opponent.', icon: '↗', category: 'Special Challenges', condition: 'upset' },
  { id: 'trust-your-instincts', name: 'Trust Your Instincts', description: 'Win without using a reroll.', icon: '◎', category: 'Drafting', condition: 'noRerolls' },
  { id: 'old-school', name: 'Old School', description: 'Win with five Champions 2021 cards.', icon: '’21', category: 'Drafting', condition: 'year2021' },
  { id: 'across-the-eras', name: 'Across the Eras', description: 'Win with five different Champions years.', icon: '◷', category: 'Drafting', condition: 'fiveYears' },
  { id: 'international-squad', name: 'International Squad', description: 'Win with five different organizations.', icon: '✧', category: 'Drafting', condition: 'fiveTeams' },
  { id: 'team-loyalty', name: 'Team Loyalty', description: 'Win with five cards from the same organization.', icon: '⚑', category: 'Drafting', condition: 'oneTeam' },
  { id: 'unlikely-hero', name: 'Unlikely Hero', description: 'Your lowest-rated roster card wins tournament MVP.', icon: '★', category: 'Special Challenges', condition: 'lowestMvp' },
  { id: 'redemption', name: 'Redemption', description: 'Win immediately after a group-stage elimination.', icon: '↻', category: 'Special Challenges', condition: 'redemption' },
  { id: 'the-long-road', name: 'The Long Road', description: 'Win after losing a group-stage series.', icon: '⌁', category: 'Special Challenges', condition: 'groupLoss' },
  { id: 'talent-scout', name: 'Talent Scout', description: 'Complete runs with 50 unique historical cards.', icon: '⌕', category: 'Player Collection', condition: 'draft50', target: 50 },
  { id: 'veteran-manager', name: 'Veteran Manager', description: 'Complete 50 tournaments.', icon: '▥', category: 'Tournament', condition: 'complete50', target: 50 },
  { id: 'champion-collector', name: 'Champion Collector', description: 'Win with 100 unique historical cards.', icon: '✦', category: 'Player Collection', condition: 'champion100', target: 100 },
];
