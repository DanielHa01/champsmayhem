import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings, speedDelay } from '../src/features/settings.ts';
import { AudioManager } from '../src/features/audio.ts';
describe('presentation preferences', () => {
  it('migrates v1 and rejects invalid values without changing gameplay', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(JSON.stringify({ version: 1, speed: 'fast', sound: true, volume: .3 }))).toMatchObject({ version: 2, speed: 'fast', sound: true, volume: .3 });
    expect(parseSettings('{broken')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(JSON.stringify({ version: 2, speed: 'bad', volume: 9 }))).toEqual(DEFAULT_SETTINGS);
    expect([speedDelay(200, 'normal'), speedDelay(200, 'fast'), speedDelay(200, 'veryFast'), speedDelay(200, 'instant')]).toEqual([200, 100, 50, 0]);
  });
  it('audio is opt-in, deduplicates events and never throws on failure', () => {
    const factory = vi.fn(() => { throw new Error('audio unavailable'); });
    const audio = new AudioManager(factory);
    audio.play('select', 'pick-1');
    expect(factory).not.toHaveBeenCalled();
    audio.configure(true, .4);
    expect(() => audio.unlock()).not.toThrow();
    expect(() => audio.play('select', 'pick-1')).not.toThrow();
    audio.stop();
  });
});

it('plays each committed audio event once, limits overlap and stops voices when disabled', () => {
  const start = vi.fn(), stop = vi.fn();
  const context = { state: 'running', currentTime: 0, destination: {}, resume: async () => {}, createOscillator: () => ({ frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(), start, stop, type: 'sine' }), createGain: () => ({ gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }) } as unknown as AudioContext;
  const manager = new AudioManager(() => context);
  manager.configure(true, .5); manager.unlock();
  manager.play('mapWin', 'map1'); manager.play('mapWin', 'map1');
  expect(start).toHaveBeenCalledTimes(2);
  manager.play('select', 'pick1'); expect(start).toHaveBeenCalledTimes(3); expect(stop.mock.calls.length).toBeGreaterThanOrEqual(5);
  manager.configure(false, .5); manager.play('champion', 'title1'); expect(start).toHaveBeenCalledTimes(3);
});
