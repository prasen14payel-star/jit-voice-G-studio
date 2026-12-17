import { Mp3Encoder } from '@breezystack/lamejs';
import type { ScriptCard } from '../types/studio';
import {
  AMBIENCE_DUCKED_GAIN,
  AMBIENCE_IDLE_GAIN,
  buildAmbienceBed,
  type ResolvedAmbienceId,
} from './ambienceEngine';
import { triggerFoleyEffect } from './foleyEngine';

const SAMPLE_RATE = 44100;
const CHANNELS = 2;
const BITRATE_KBPS = 192;
const LINE_PADDING_SEC = 0.35; // 350ms silence padding between lines

export interface Mp3ExportResult {
  blob: Blob;
  durationSec: number;
  sizeBytes: number;
}

function floatToInt16(channelData: Float32Array): Int16Array {
  const output = new Int16Array(channelData.length);
  for (let i = 0; i < channelData.length; i++) {
    // Soft clip / clamp to prevent digital distortion
    const s = Math.max(-1, Math.min(1, channelData[i]));
    output[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
  }
  return output;
}

export async function exportRadioDramaMp3(params: {
  cards: ScriptCard[];
  ambience: ResolvedAmbienceId;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<Mp3ExportResult> {
  const { cards, ambience, onProgress } = params;
  const readyCards = cards.filter((c) => c.audioBuffer && c.text.trim().length > 0);
  if (readyCards.length === 0) {
    throw new Error('Generate voice audio for at least one line before exporting.');
  }

  onProgress?.(5, 'Building 44.1kHz stereo mix timeline...');

  // Calculate timeline offsets
  const introPad = 0.45;
  const outroPad = 0.9;
  let cursor = introPad;

  interface TimelineItem {
    card: ScriptCard;
    sfxStart: number;
    voiceStart: number;
    voiceEnd: number;
  }

  const timeline: TimelineItem[] = [];

  for (const card of readyCards) {
    const buffer = card.audioBuffer!;
    const sfxLead = card.sfx.length > 0 ? 0.2 : 0;
    const sfxStart = cursor;
    const voiceStart = cursor + sfxLead;
    const voiceEnd = voiceStart + buffer.duration;

    timeline.push({
      card,
      sfxStart,
      voiceStart,
      voiceEnd,
    });

    cursor = voiceEnd + LINE_PADDING_SEC;
  }

  const totalDuration = cursor + outroPad;
  const totalSamples = Math.ceil(totalDuration * SAMPLE_RATE);

  const offlineCtx = new OfflineAudioContext(CHANNELS, totalSamples, SAMPLE_RATE);

  // Master compressor to ensure broadcast loudness without clipping
  const compressor = offlineCtx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-14, 0);
  compressor.knee.setValueAtTime(18, 0);
  compressor.ratio.setValueAtTime(3.2, 0);
  compressor.attack.setValueAtTime(0.005, 0);
  compressor.release.setValueAtTime(0.18, 0);
  compressor.connect(offlineCtx.destination);

  // 1. Continuous background ambience bed with smart ducking
  const ambienceNodes = buildAmbienceBed(
    offlineCtx,
    compressor,
    ambience,
    0,
    totalDuration
  );

  const ambGain = ambienceNodes.masterGain.gain;
  ambGain.setValueAtTime(0.001, 0);
  ambGain.linearRampToValueAtTime(AMBIENCE_IDLE_GAIN, Math.min(0.4, introPad));

  for (const item of timeline) {
    // Duck down smoothly just before voice starts
    const duckStart = Math.max(0, item.voiceStart - 0.12);
    ambGain.setValueAtTime(AMBIENCE_IDLE_GAIN, duckStart);
    ambGain.linearRampToValueAtTime(AMBIENCE_DUCKED_GAIN, item.voiceStart);
    ambGain.setValueAtTime(AMBIENCE_DUCKED_GAIN, item.voiceEnd);
    ambGain.linearRampToValueAtTime(
      AMBIENCE_IDLE_GAIN,
      Math.min(totalDuration - 0.4, item.voiceEnd + 0.25)
    );
  }

  // Gentle fade-out at end
  ambGain.setValueAtTime(AMBIENCE_IDLE_GAIN, Math.max(0, totalDuration - 0.7));
  ambGain.linearRampToValueAtTime(0.0001, totalDuration);

  // 2. Schedule Foley SFX and Gemini voice buffers
  for (const item of timeline) {
    item.card.sfx.forEach((sfxId, sfxIdx) => {
      triggerFoleyEffect(
        offlineCtx,
        compressor,
        sfxId,
        item.sfxStart + sfxIdx * 0.22,
        0.45
      );
    });

    const source = offlineCtx.createBufferSource();
    source.buffer = item.card.audioBuffer!;
    const voiceGain = offlineCtx.createGain();
    voiceGain.gain.setValueAtTime(1.05, item.voiceStart);
    source.connect(voiceGain).connect(compressor);
    source.start(item.voiceStart);
  }

  onProgress?.(25, 'Rendering 44.1kHz stereo master...');
  const renderedBuffer = await offlineCtx.startRendering();

  onProgress?.(55, 'Encoding 192kbps Stereo MP3...');
  const leftInt16 = floatToInt16(renderedBuffer.getChannelData(0));
  const rightInt16 = floatToInt16(renderedBuffer.getChannelData(1));

  const mp3Encoder = new Mp3Encoder(CHANNELS, SAMPLE_RATE, BITRATE_KBPS);
  const mp3Chunks: BlobPart[] = [];
  const blockSize = 1152;
  const totalBlocks = Math.ceil(leftInt16.length / blockSize);

  for (let blockIdx = 0; blockIdx < totalBlocks; blockIdx++) {
    const start = blockIdx * blockSize;
    const end = Math.min(start + blockSize, leftInt16.length);
    const leftChunk = leftInt16.subarray(start, end);
    const rightChunk = rightInt16.subarray(start, end);

    const mp3buf = mp3Encoder.encodeBuffer(leftChunk, rightChunk);
    if (mp3buf.length > 0) {
      mp3Chunks.push(new Uint8Array(mp3buf));
    }

    if (blockIdx % 120 === 0) {
      const pct = 55 + Math.round((blockIdx / totalBlocks) * 40);
      onProgress?.(pct, 'Encoding 192kbps Stereo MP3...');
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const finalBuf = mp3Encoder.flush();
  if (finalBuf.length > 0) {
    mp3Chunks.push(new Uint8Array(finalBuf));
  }

  onProgress?.(100, 'MP3 ready');
  const blob = new Blob(mp3Chunks, { type: 'audio/mpeg' });

  return {
    blob,
    durationSec: renderedBuffer.duration,
    sizeBytes: blob.size,
  };
}
