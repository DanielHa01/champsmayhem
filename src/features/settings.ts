import { createContext } from 'react';
export type Speed = 'normal' | 'fast' | 'veryFast' | 'instant';
export interface Settings { version: 2; speed: Speed; sound: boolean; volume: number; tutorialDone: boolean }
export const SETTINGS_KEY = 'cm:settings';
export const DEFAULT_SETTINGS: Settings = { version: 2, speed: 'normal', sound: false, volume: .35, tutorialDone: false };
export function parseSettings(raw: string | null): Settings {
  try {
    const value = JSON.parse(raw ?? 'null');
    if (!value || ![1, 2].includes(value.version)) return { ...DEFAULT_SETTINGS };
    return { version: 2, speed: ['normal', 'fast', 'veryFast', 'instant'].includes(value.speed) ? value.speed : 'normal', sound: value.sound === true,
      volume: typeof value.volume === 'number' && Number.isFinite(value.volume) && value.volume >= 0 && value.volume <= 1 ? value.volume : DEFAULT_SETTINGS.volume,
      tutorialDone: value.tutorialDone === true };
  } catch { return { ...DEFAULT_SETTINGS }; }
}
export function speedDelay(delay: number, speed: Speed) { return speed === 'instant' ? 0 : delay / (speed === 'veryFast' ? 4 : speed === 'fast' ? 2 : 1); }
export const ExperienceContext = createContext<{ settings: Settings; update: (patch: Partial<Settings>) => void }>({ settings: DEFAULT_SETTINGS, update: () => {} });
