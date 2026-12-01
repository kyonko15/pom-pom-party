/**
 * Pure Web Audio API sound synthesizer — zero external audio assets required.
 * Generates crisp Orbal/Trails-inspired SFX for movement, swap, lock,
 * ascending-pitch chains, S-Pom sparkles, Craft Attack/Defense, warnings, and win/lose.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private volume = 0.45;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(
        muted ? 0 : this.volume,
        this.ctx.currentTime
      );
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(opts: {
    type: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    duration: number;
    delay?: number;
    gain?: number;
  }): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.freqStart, now);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.freqEnd),
        now + opts.duration
      );
    }

    const peak = opts.gain ?? 0.25;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + Math.min(0.012, opts.duration * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    osc.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + opts.duration + 0.02);
  }

  public playMove(): void {
    this.playTone({
      type: 'triangle',
      freqStart: 540,
      freqEnd: 700,
      duration: 0.04,
      gain: 0.14,
    });
  }

  public playSwap(): void {
    this.playTone({
      type: 'sine',
      freqStart: 440,
      freqEnd: 660,
      duration: 0.06,
      gain: 0.18,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 660,
      freqEnd: 880,
      duration: 0.055,
      delay: 0.035,
      gain: 0.14,
    });
  }

  public playLock(): void {
    this.playTone({
      type: 'sine',
      freqStart: 220,
      freqEnd: 115,
      duration: 0.075,
      gain: 0.22,
    });
  }

  /**
   * Escalating crystal pop chord scaled by Chain count + sparkling high arpeggio for S-Pom!
   */
  public playClear(chain: number, hasSpom: boolean): void {
    // Ascending pentatonic-bright scale (C5 -> D5 -> E5 -> G5 -> A5 -> C6 -> D6 -> E6)
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const idx = Math.min(scale.length - 1, Math.max(0, chain - 1));
    const root = scale[idx];

    // Main pop chime
    this.playTone({
      type: 'triangle',
      freqStart: root,
      freqEnd: root * 1.04,
      duration: 0.19,
      gain: 0.24,
    });
    this.playTone({
      type: 'sine',
      freqStart: root * 1.25,
      freqEnd: root * 1.5,
      duration: 0.22,
      delay: 0.045,
      gain: 0.22,
    });

    if (chain >= 2) {
      this.playTone({
        type: 'sine',
        freqStart: root * 1.5,
        freqEnd: root * 2.0,
        duration: 0.28,
        delay: 0.09,
        gain: 0.24,
      });
    }

    if (hasSpom) {
      // Sparkling Shining Pom chime (+100 CP!)
      const sparkle = [1318.5, 1661.2, 1975.5, 2637.0];
      sparkle.forEach((freq, i) => {
        this.playTone({
          type: 'sine',
          freqStart: freq,
          freqEnd: freq * 1.03,
          duration: 0.24,
          delay: 0.04 + i * 0.045,
          gain: 0.18,
        });
      });
    }
  }

  public playAttack(): void {
    // Orbal Craft surge!
    this.playTone({
      type: 'sawtooth',
      freqStart: 220,
      freqEnd: 660,
      duration: 0.22,
      gain: 0.2,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 440,
      freqEnd: 880,
      duration: 0.28,
      delay: 0.08,
      gain: 0.25,
    });
    this.playTone({
      type: 'sine',
      freqStart: 130,
      freqEnd: 65,
      duration: 0.22,
      delay: 0.06,
      gain: 0.28,
    });
  }

  public playDefense(): void {
    // Crystalline shield barrier clear
    const notes = [880, 659.25, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this.playTone({
        type: 'sine',
        freqStart: f,
        freqEnd: f * 0.98,
        duration: 0.22,
        delay: i * 0.04,
        gain: 0.2,
      });
    });
  }

  public playWarning(): void {
    this.playTone({
      type: 'square',
      freqStart: 780,
      freqEnd: 620,
      duration: 0.09,
      gain: 0.12,
    });
    this.playTone({
      type: 'square',
      freqStart: 780,
      freqEnd: 620,
      duration: 0.09,
      delay: 0.13,
      gain: 0.12,
    });
  }

  public playRise(): void {
    this.playTone({
      type: 'triangle',
      freqStart: 140,
      freqEnd: 260,
      duration: 0.12,
      gain: 0.2,
    });
  }

  public playWin(): void {
    const fanfare = [523.25, 659.25, 783.99, 1046.5];
    fanfare.forEach((freq, i) => {
      this.playTone({
        type: 'triangle',
        freqStart: freq,
        duration: i === fanfare.length - 1 ? 0.5 : 0.16,
        delay: i * 0.11,
        gain: 0.24,
      });
    });
  }

  public playLose(): void {
    const notes = [440, 392, 349.23, 261.63];
    notes.forEach((freq, i) => {
      this.playTone({
        type: 'sawtooth',
        freqStart: freq,
        freqEnd: freq * 0.94,
        duration: i === notes.length - 1 ? 0.45 : 0.17,
        delay: i * 0.13,
        gain: 0.16,
      });
    });
  }
}

export const soundEngine = new SoundEngine();
