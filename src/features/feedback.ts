export const FEEDBACK_CATEGORIES = ['Bug report', 'Incorrect player statistics', 'Incorrect portrait or team logo', 'Gameplay balance', 'Feature suggestion', 'General feedback'] as const;
export interface FeedbackInput { category: string; description: string; contact: string; playerId: string; diagnostics?: Record<string, string> }
export function feedbackReport(input: FeedbackInput): string {
  return ['Champs Mayhem Feedback', `Category: ${input.category}`, '', input.description.trim(), ...(input.playerId ? ['', `Historical player card: ${input.playerId}`] : []), ...(input.contact.trim() ? ['', `Contact: ${input.contact.trim()}`] : []), ...(input.diagnostics ? ['', 'Diagnostics', ...Object.entries(input.diagnostics).map(([key, value]) => `${key}: ${value}`)] : [])].join('\n');
}
export function feedbackDestination(raw: string | undefined): string | null {
  try { const url = new URL(raw ?? ''); if (url.protocol !== 'https:' || url.username || url.password) return null; if (url.hostname === 'github.com' && /\/issues\/?$/.test(url.pathname)) url.pathname = url.pathname.replace(/\/?$/, '/new'); return url.href; } catch { return null; }
}
