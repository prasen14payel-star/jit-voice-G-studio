import type { AmbienceId } from '../types/studio';

export type ResolvedAmbienceId = Exclude<AmbienceId, 'auto'>;

export const AMBIENCE_IDLE_GAIN = 0.17;
export const AMBIENCE_DUCKED_GAIN = 0.095;

function createStereoNoiseBuffer(
  ctx: BaseAudioContext,
  durationSec: number,
  color: 'pink' | 'brown'
): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sr * durationSec));
  const buffer = ctx.createBuffer(2, length, sr);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (color === 'pink') {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      } else {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        out[i] = lastOut * 3.2;
      }
    }
    // Crossfade loop seam for click-free seamless looping
    const fadeSamples = Math.min(Math.floor(sr * 0.15), Math.floor(length / 8));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      out[i] = out[i] * t + out[length - fadeSamples + i] * (1 - t);
    }
  }
  return buffer;
}

interface AmbienceNodes {
  masterGain: GainNode;
  stop: () => void;
}

export function buildAmbienceBed(
  ctx: BaseAudioContext,
  destination: AudioNode,
  ambienceType: ResolvedAmbienceId,
  startTime: number,
  durationSec?: number
): AmbienceNodes {
  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(AMBIENCE_IDLE_GAIN, startTime);
  masterGain.connect(destination);

  const stoppers: Array<() => void> = [];
  const loop = durationSec === undefined;
  const endTime = durationSec !== undefined ? startTime + durationSec : undefined;

  const scheduleStop = (node: AudioScheduledSourceNode) => {
    node.start(startTime);
    if (endTime !== undefined) {
      node.stop(endTime);
    }
    stoppers.push(() => {
      try {
        node.stop();
      } catch {
        // already stopped
      }
      node.disconnect();
    });
  };

  if (ambienceType === 'clean_host') {
    // Soft, warm studio ambient pad (harmonic drone + subtle studio room air)
    const freqs = [110, 164.81, 220, 329.63];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, startTime);
    lp.connect(masterGain);

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, startTime);
      const g = ctx.createGain();
      g.gain.setValueAtTime(idx === 0 ? 0.34 : idx === 1 ? 0.22 : 0.12, startTime);
      osc.connect(g).connect(lp);
      scheduleStop(osc);
    });

    // Subtle warm studio air bed
    const air = ctx.createBufferSource();
    air.buffer = createStereoNoiseBuffer(ctx, 4.0, 'brown');
    air.loop = true;
    const airLp = ctx.createBiquadFilter();
    airLp.type = 'lowpass';
    airLp.frequency.setValueAtTime(280, startTime);
    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.22, startTime);
    air.connect(airLp).connect(airGain).connect(masterGain);
    scheduleStop(air);
  } else if (ambienceType === 'night_wind') {
    const wind = ctx.createBufferSource();
    wind.buffer = createStereoNoiseBuffer(ctx, 5.0, 'pink');
    wind.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(380, startTime);
    bp.Q.setValueAtTime(2.2, startTime);

    const lfo = ctx.createOscillator();
    lfo.frequency.setValueAtTime(0.16, startTime);
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(160, startTime);
    lfo.connect(lfoGain).connect(bp.frequency);

    const wg = ctx.createGain();
    wg.gain.setValueAtTime(1.15, startTime);
    wind.connect(bp).connect(wg).connect(masterGain);

    scheduleStop(wind);
    scheduleStop(lfo);

    // Periodic subtle crickets if offline/duration known, or lightweight shimmer
    if (!loop && durationSec) {
      for (let t = 0.8; t < durationSec - 0.5; t += 2.6) {
        for (let p = 0; p < 3; p++) {
          const ct = startTime + t + p * 0.07;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(4200, ct);
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(0.001, ct);
          cg.gain.linearRampToValueAtTime(0.18, ct + 0.012);
          cg.gain.exponentialRampToValueAtTime(0.001, ct + 0.045);
          osc.connect(cg).connect(masterGain);
          osc.start(ct);
          osc.stop(ct + 0.05);
        }
      }
    }
  } else if (ambienceType === 'rain' || ambienceType === 'thunderstorm') {
    const rainNoise = ctx.createBufferSource();
    rainNoise.buffer = createStereoNoiseBuffer(ctx, 4.5, 'pink');
    rainNoise.loop = true;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(750, startTime);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(ambienceType === 'thunderstorm' ? 6800 : 4800, startTime);

    const rg = ctx.createGain();
    rg.gain.setValueAtTime(ambienceType === 'thunderstorm' ? 1.15 : 0.95, startTime);
    rainNoise.connect(hp).connect(lp).connect(rg).connect(masterGain);
    scheduleStop(rainNoise);

    // Low rain rumble bed
    const rumble = ctx.createBufferSource();
    rumble.buffer = createStereoNoiseBuffer(ctx, 4.5, 'brown');
    rumble.loop = true;
    const rlp = ctx.createBiquadFilter();
    rlp.type = 'lowpass';
    rlp.frequency.setValueAtTime(220, startTime);
    const rbg = ctx.createGain();
    rbg.gain.setValueAtTime(ambienceType === 'thunderstorm' ? 0.9 : 0.45, startTime);
    rumble.connect(rlp).connect(rbg).connect(masterGain);
    scheduleStop(rumble);

    if (ambienceType === 'thunderstorm' && !loop && durationSec) {
      for (let t = 2.0; t < durationSec - 2.5; t += 7.5) {
        const thunderTime = startTime + t;
        const tBuf = ctx.createBufferSource();
        tBuf.buffer = createStereoNoiseBuffer(ctx, 2.4, 'brown');
        const tlp = ctx.createBiquadFilter();
        tlp.type = 'lowpass';
        tlp.frequency.setValueAtTime(160, thunderTime);
        const tg = ctx.createGain();
        tg.gain.setValueAtTime(0.001, thunderTime);
        tg.gain.linearRampToValueAtTime(1.4, thunderTime + 0.18);
        tg.gain.exponentialRampToValueAtTime(0.001, thunderTime + 2.3);
        tBuf.connect(tlp).connect(tg).connect(masterGain);
        tBuf.start(thunderTime);
        tBuf.stop(thunderTime + 2.4);
      }
    }
  } else if (ambienceType === 'river_water') {
    const stream = ctx.createBufferSource();
    stream.buffer = createStereoNoiseBuffer(ctx, 5.0, 'pink');
    stream.loop = true;

    const bp1 = ctx.createBiquadFilter();
    bp1.type = 'bandpass';
    bp1.frequency.setValueAtTime(860, startTime);
    bp1.Q.setValueAtTime(0.9, startTime);

    const lfo = ctx.createOscillator();
    lfo.frequency.setValueAtTime(0.45, startTime);
    const lfoG = ctx.createGain();
    lfoG.gain.setValueAtTime(280, startTime);
    lfo.connect(lfoG).connect(bp1.frequency);

    const sg = ctx.createGain();
    sg.gain.setValueAtTime(1.05, startTime);
    stream.connect(bp1).connect(sg).connect(masterGain);
    scheduleStop(stream);
    scheduleStop(lfo);
  } else {
    // suspense_drone
    const droneFreqs = [55, 82.41, 110, 116.54];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, startTime);

    const lfo = ctx.createOscillator();
    lfo.frequency.setValueAtTime(0.12, startTime);
    const lfoG = ctx.createGain();
    lfoG.gain.setValueAtTime(120, startTime);
    lfo.connect(lfoG).connect(lp.frequency);
    lp.connect(masterGain);

    droneFreqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx < 2 ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(f, startTime);
      const g = ctx.createGain();
      g.gain.setValueAtTime(idx === 0 ? 0.36 : 0.16, startTime);
      osc.connect(g).connect(lp);
      scheduleStop(osc);
    });
    scheduleStop(lfo);
  }

  return {
    masterGain,
    stop: () => {
      stoppers.forEach((fn) => fn());
      masterGain.disconnect();
    },
  };
}

export class LiveAmbienceController {
  private currentNodes: AmbienceNodes | null = null;
  private activeType: ResolvedAmbienceId | null = null;
  private isPlaying = false;

  start(
    ctx: AudioContext,
    destination: AudioNode,
    type: ResolvedAmbienceId
  ): void {
    if (this.isPlaying && this.activeType === type && this.currentNodes) {
      return;
    }
    this.stop();
    this.currentNodes = buildAmbienceBed(ctx, destination, type, ctx.currentTime);
    this.activeType = type;
    this.isPlaying = true;
  }

  duck(ctx: AudioContext, ducked: boolean): void {
    if (!this.currentNodes) return;
    const target = ducked ? AMBIENCE_DUCKED_GAIN : AMBIENCE_IDLE_GAIN;
    this.currentNodes.masterGain.gain.setTargetAtTime(
      target,
      ctx.currentTime,
      0.12
    );
  }

  stop(): void {
    if (this.currentNodes) {
      this.currentNodes.stop();
      this.currentNodes = null;
    }
    this.activeType = null;
    this.isPlaying = false;
  }
}
