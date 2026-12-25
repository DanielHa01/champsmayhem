export type SoundEvent = 'select' | 'reroll' | 'draft' | 'start' | 'mapWin' | 'mapLoss' | 'seriesWin' | 'seriesLoss' | 'champion' | 'mvp' | 'achievement';
// Original oscillator cues. No third-party recordings or game audio.
const notes: Record<SoundEvent, number[]> = { select: [550], reroll: [330, 440], draft: [440, 660], start: [330, 495], mapWin: [523, 659], mapLoss: [330, 262], seriesWin: [440, 554, 659], seriesLoss: [392, 330, 262], champion: [523, 659, 784, 1047], mvp: [659, 988], achievement: [587, 740, 1175] };
export class AudioManager {
  private context: AudioContext | null = null;
  private enabled = false;
  private volume = .35;
  private seen = new Set<string>();
  private voices: OscillatorNode[] = [];
  constructor(private factory = () => new AudioContext()) {}
  configure(enabled: boolean, volume: number) { this.enabled = enabled; this.volume = Math.max(0, Math.min(1, volume)); if (!enabled) this.stop(); }
  unlock() {
    if (!this.enabled) return;
    try { this.context ??= this.factory(); void this.context.resume().catch(() => {}); } catch { /* Audio never blocks play. */ }
  }
  play(event: SoundEvent, key: string) {
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (this.seen.size > 1000) this.seen.delete(this.seen.values().next().value!);
    if (!this.enabled || !this.context || this.context.state !== 'running' || this.volume === 0) return;
    try {
      this.stop();
      const context = this.context;
      notes[event].forEach((frequency, index) => {
        const oscillator = context.createOscillator(), gain = context.createGain();
        const at = context.currentTime + index * .085;
        oscillator.type = 'sine'; oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(this.volume * .12, at + .009); gain.gain.exponentialRampToValueAtTime(.0001, at + .13);
        oscillator.connect(gain); gain.connect(context.destination); oscillator.start(at); oscillator.stop(at + .14);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
        this.voices.push(oscillator);
      });
    } catch { /* Unsupported/suspended audio is silent. */ }
  }
  stop() { for (const voice of this.voices) { try { voice.stop(); voice.disconnect(); } catch { /* Already stopped. */ } } this.voices = []; }
}
export const audio = new AudioManager();
