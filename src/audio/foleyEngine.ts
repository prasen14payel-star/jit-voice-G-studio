import type { SfxId } from '../types/studio';

function createNoiseBuffer(
  ctx: BaseAudioContext,
  durationSec: number,
  color: 'white' | 'pink' | 'brown' = 'white'
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let lastOut = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (color === 'white') {
        data[i] = white;
      } else if (color === 'pink') {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      } else {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.5;
      }
    }
  }
  return buffer;
}

export function triggerFoleyEffect(
  ctx: BaseAudioContext,
  destination: AudioNode,
  sfxId: SfxId,
  startTime: number,
  masterGain = 0.45
): void {
  const bus = ctx.createGain();
  bus.gain.setValueAtTime(masterGain, startTime);
  bus.connect(destination);

  switch (sfxId) {
    case 'door_open': {
      // Metallic latch click
      const clickNoise = ctx.createBufferSource();
      clickNoise.buffer = createNoiseBuffer(ctx, 0.08, 'white');
      const clickFilter = ctx.createBiquadFilter();
      clickFilter.type = 'bandpass';
      clickFilter.frequency.setValueAtTime(2200, startTime);
      clickFilter.Q.setValueAtTime(4, startTime);
      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(0.8, startTime);
      clickGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.07);
      clickNoise.connect(clickFilter).connect(clickGain).connect(bus);
      clickNoise.start(startTime);
      clickNoise.stop(startTime + 0.08);

      // Eerie wooden creak (modulated sawtooth through resonant bandpass)
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(165, startTime + 0.12);
      osc.frequency.linearRampToValueAtTime(255, startTime + 0.55);
      osc.frequency.linearRampToValueAtTime(140, startTime + 1.15);

      const lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(18, startTime + 0.12);
      lfo.frequency.linearRampToValueAtTime(9, startTime + 1.2);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(32, startTime + 0.12);
      lfo.connect(lfoGain).connect(osc.frequency);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520, startTime + 0.12);
      bp.frequency.linearRampToValueAtTime(920, startTime + 0.7);
      bp.Q.setValueAtTime(6.5, startTime + 0.12);

      const creakGain = ctx.createGain();
      creakGain.gain.setValueAtTime(0.001, startTime + 0.12);
      creakGain.gain.linearRampToValueAtTime(0.65, startTime + 0.25);
      creakGain.gain.setValueAtTime(0.55, startTime + 0.85);
      creakGain.gain.exponentialRampToValueAtTime(0.001, startTime + 1.35);

      osc.connect(bp).connect(creakGain).connect(bus);
      osc.start(startTime + 0.12);
      lfo.start(startTime + 0.12);
      osc.stop(startTime + 1.38);
      lfo.stop(startTime + 1.38);
      break;
    }

    case 'dog_bark': {
      const barkOffsets = [0, 0.34, 0.72];
      barkOffsets.forEach((offset, idx) => {
        const t = startTime + offset;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        const basePitch = idx === 1 ? 390 : 350;
        osc.frequency.setValueAtTime(basePitch * 0.75, t);
        osc.frequency.exponentialRampToValueAtTime(basePitch, t + 0.035);
        osc.frequency.exponentialRampToValueAtTime(115, t + 0.19);

        const formant = ctx.createBiquadFilter();
        formant.type = 'bandpass';
        formant.frequency.setValueAtTime(760, t);
        formant.frequency.exponentialRampToValueAtTime(480, t + 0.19);
        formant.Q.setValueAtTime(3.2, t);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.95, t + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

        osc.connect(formant).connect(g).connect(bus);
        osc.start(t);
        osc.stop(t + 0.24);

        // Throaty growl burst
        const noise = ctx.createBufferSource();
        noise.buffer = createNoiseBuffer(ctx, 0.2, 'pink');
        const nf = ctx.createBiquadFilter();
        nf.type = 'bandpass';
        nf.frequency.setValueAtTime(620, t);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.45, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        noise.connect(nf).connect(ng).connect(bus);
        noise.start(t);
        noise.stop(t + 0.2);
      });
      break;
    }

    case 'rain': {
      const noise = ctx.createBufferSource();
      noise.buffer = createNoiseBuffer(ctx, 2.5, 'pink');
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(950, startTime);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(6200, startTime);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, startTime);
      g.gain.linearRampToValueAtTime(0.85, startTime + 0.35);
      g.gain.setValueAtTime(0.8, startTime + 1.8);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + 2.5);
      noise.connect(hp).connect(lp).connect(g).connect(bus);
      noise.start(startTime);
      noise.stop(startTime + 2.5);
      break;
    }

    case 'thunder': {
      // Sharp lightning snap
      const crack = ctx.createBufferSource();
      crack.buffer = createNoiseBuffer(ctx, 0.18, 'white');
      const crackFilter = ctx.createBiquadFilter();
      crackFilter.type = 'bandpass';
      crackFilter.frequency.setValueAtTime(1400, startTime);
      const crackGain = ctx.createGain();
      crackGain.gain.setValueAtTime(1.1, startTime);
      crackGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.16);
      crack.connect(crackFilter).connect(crackGain).connect(bus);
      crack.start(startTime);
      crack.stop(startTime + 0.18);

      // Deep rolling rumble
      const rumble = ctx.createBufferSource();
      rumble.buffer = createNoiseBuffer(ctx, 3.0, 'brown');
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(260, startTime);
      lp.frequency.exponentialRampToValueAtTime(55, startTime + 2.8);
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.001, startTime);
      rg.gain.linearRampToValueAtTime(1.35, startTime + 0.12);
      rg.gain.setValueAtTime(0.95, startTime + 0.65);
      rg.gain.linearRampToValueAtTime(1.1, startTime + 1.1);
      rg.gain.exponentialRampToValueAtTime(0.001, startTime + 3.0);
      rumble.connect(lp).connect(rg).connect(bus);
      rumble.start(startTime);
      rumble.stop(startTime + 3.0);
      break;
    }

    case 'night_wind': {
      const wind = ctx.createBufferSource();
      wind.buffer = createNoiseBuffer(ctx, 2.6, 'pink');
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340, startTime);
      bp.frequency.linearRampToValueAtTime(640, startTime + 1.2);
      bp.frequency.linearRampToValueAtTime(290, startTime + 2.5);
      bp.Q.setValueAtTime(2.6, startTime);
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.001, startTime);
      wg.gain.linearRampToValueAtTime(0.85, startTime + 0.5);
      wg.gain.exponentialRampToValueAtTime(0.001, startTime + 2.6);
      wind.connect(bp).connect(wg).connect(bus);
      wind.start(startTime);
      wind.stop(startTime + 2.6);

      // Night cricket chirps
      [0.3, 0.95, 1.65].forEach((offset) => {
        for (let p = 0; p < 3; p++) {
          const ct = startTime + offset + p * 0.065;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(4350, ct);
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(0.001, ct);
          cg.gain.linearRampToValueAtTime(0.28, ct + 0.012);
          cg.gain.exponentialRampToValueAtTime(0.001, ct + 0.045);
          osc.connect(cg).connect(bus);
          osc.start(ct);
          osc.stop(ct + 0.05);
        }
      });
      break;
    }

    case 'scream': {
      // Dissonant horror shriek + breathy noise
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(640, startTime);
      osc1.frequency.exponentialRampToValueAtTime(1180, startTime + 0.18);
      osc1.frequency.exponentialRampToValueAtTime(520, startTime + 1.5);
      osc2.frequency.setValueAtTime(668, startTime);
      osc2.frequency.exponentialRampToValueAtTime(1235, startTime + 0.2);
      osc2.frequency.exponentialRampToValueAtTime(542, startTime + 1.5);

      const vib = ctx.createOscillator();
      vib.frequency.setValueAtTime(24, startTime);
      const vibGain = ctx.createGain();
      vibGain.gain.setValueAtTime(35, startTime);
      vib.connect(vibGain).connect(osc1.frequency);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, startTime);
      bp.Q.setValueAtTime(2.2, startTime);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, startTime);
      g.gain.linearRampToValueAtTime(0.75, startTime + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + 1.6);

      osc1.connect(bp);
      osc2.connect(bp);
      bp.connect(g).connect(bus);
      osc1.start(startTime);
      osc2.start(startTime);
      vib.start(startTime);
      osc1.stop(startTime + 1.65);
      osc2.stop(startTime + 1.65);
      vib.stop(startTime + 1.65);
      break;
    }

    case 'glass_shatter': {
      // Impact noise
      const impact = ctx.createBufferSource();
      impact.buffer = createNoiseBuffer(ctx, 0.35, 'white');
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2200, startTime);
      const ig = ctx.createGain();
      ig.gain.setValueAtTime(0.95, startTime);
      ig.gain.exponentialRampToValueAtTime(0.001, startTime + 0.3);
      impact.connect(hp).connect(ig).connect(bus);
      impact.start(startTime);
      impact.stop(startTime + 0.35);

      // 12 crystalline shards
      for (let i = 0; i < 12; i++) {
        const t = startTime + i * 0.06 + (i % 3) * 0.02;
        const shard = ctx.createOscillator();
        shard.type = 'sine';
        const freq = 2400 + ((i * 733) % 5200);
        shard.frequency.setValueAtTime(freq, t);
        shard.frequency.exponentialRampToValueAtTime(freq * 0.85, t + 0.25);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.32, t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        shard.connect(sg).connect(bus);
        shard.start(t);
        shard.stop(t + 0.3);
      }
      break;
    }

    case 'ghost_laugh': {
      const pulses = [0, 0.28, 0.56, 0.84, 1.15];
      pulses.forEach((offset, i) => {
        const t = startTime + offset;
        const dur = i === pulses.length - 1 ? 0.65 : 0.22;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        const pitch = 440 - i * 42;
        osc.frequency.setValueAtTime(pitch, t);
        osc.frequency.exponentialRampToValueAtTime(pitch * 0.72, t + dur);

        const vib = ctx.createOscillator();
        vib.frequency.setValueAtTime(13, t);
        const vg = ctx.createGain();
        vg.gain.setValueAtTime(18, t);
        vib.connect(vg).connect(osc.frequency);

        const formant = ctx.createBiquadFilter();
        formant.type = 'bandpass';
        formant.frequency.setValueAtTime(820 - i * 60, t);
        formant.Q.setValueAtTime(4.0, t);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.68, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);

        osc.connect(formant).connect(g).connect(bus);
        osc.start(t);
        vib.start(t);
        osc.stop(t + dur + 0.02);
        vib.stop(t + dur + 0.02);
      });
      break;
    }

    case 'footsteps': {
      for (let step = 0; step < 5; step++) {
        const t = startTime + step * 0.42;
        // Low thud
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(125, t);
        osc.frequency.exponentialRampToValueAtTime(42, t + 0.09);
        const tg = ctx.createGain();
        tg.gain.setValueAtTime(0.9, t);
        tg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        osc.connect(tg).connect(bus);
        osc.start(t);
        osc.stop(t + 0.12);

        // Gravel crunch
        const crunch = ctx.createBufferSource();
        crunch.buffer = createNoiseBuffer(ctx, 0.07, 'pink');
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1750, t);
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.5, t);
        cg.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
        crunch.connect(bp).connect(cg).connect(bus);
        crunch.start(t);
        crunch.stop(t + 0.07);
      }
      break;
    }

    case 'water_splash': {
      // Plop bubble
      const bubble = ctx.createOscillator();
      bubble.type = 'sine';
      bubble.frequency.setValueAtTime(190, startTime);
      bubble.frequency.exponentialRampToValueAtTime(560, startTime + 0.09);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.65, startTime);
      bg.gain.exponentialRampToValueAtTime(0.001, startTime + 0.11);
      bubble.connect(bg).connect(bus);
      bubble.start(startTime);
      bubble.stop(startTime + 0.12);

      // Spray wash
      const spray = ctx.createBufferSource();
      spray.buffer = createNoiseBuffer(ctx, 1.35, 'white');
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, startTime + 0.02);
      bp.frequency.exponentialRampToValueAtTime(620, startTime + 1.1);
      bp.Q.setValueAtTime(1.1, startTime);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.001, startTime);
      sg.gain.linearRampToValueAtTime(0.9, startTime + 0.05);
      sg.gain.exponentialRampToValueAtTime(0.001, startTime + 1.3);
      spray.connect(bp).connect(sg).connect(bus);
      spray.start(startTime);
      spray.stop(startTime + 1.35);
      break;
    }

    case 'laugh': {
      [0, 0.22, 0.44, 0.66].forEach((offset, i) => {
        const t = startTime + offset;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        const f = 330 - i * 18;
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.78, t + 0.16);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(900, t);
        bp.Q.setValueAtTime(2.5, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.65, t + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(bp).connect(g).connect(bus);
        osc.start(t);
        osc.stop(t + 0.2);
      });
      break;
    }

    case 'cry': {
      [0, 0.55, 1.1].forEach((offset) => {
        const t = startTime + offset;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(410, t);
        osc.frequency.exponentialRampToValueAtTime(275, t + 0.42);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.45, t + 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
        osc.connect(g).connect(bus);
        osc.start(t);
        osc.stop(t + 0.48);
      });
      break;
    }

    case 'beep': {
      [0, 0.22].forEach((offset) => {
        const t = startTime + offset;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(940, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.5, t + 0.01);
        g.gain.setValueAtTime(0.5, t + 0.12);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.connect(g).connect(bus);
        osc.start(t);
        osc.stop(t + 0.16);
      });
      break;
    }
  }
}
