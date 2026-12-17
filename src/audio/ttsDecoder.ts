import type { EmotionType, LanguageCode, VoiceName } from '../types/studio';

export async function decodeTtsBase64ToAudioBuffer(
  ctx: BaseAudioContext,
  base64Data: string,
  mimeType = 'audio/L16;codec=pcm;rate=24000'
): Promise<AudioBuffer> {
  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  // Check if WAV RIFF header is present
  const isWav =
    bytes.length > 44 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;

  if (isWav) {
    const wavCopy = bytes.buffer.slice(0);
    return await ctx.decodeAudioData(wavCopy);
  }

  // Parse sample rate from mimeType (default 24000 Hz mono 16-bit signed LE PCM)
  const rateMatch = mimeType.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
  const numSamples = Math.floor(bytes.byteLength / 2);

  if (numSamples <= 0) {
    throw new Error('Empty PCM audio payload.');
  }

  const audioBuffer = ctx.createBuffer(1, numSamples, sampleRate);
  const channelData = audioBuffer.getChannelData(0);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  for (let i = 0; i < numSamples; i++) {
    const sample = view.getInt16(i * 2, true);
    channelData[i] = sample < 0 ? sample / 32768 : sample / 32767;
  }

  return audioBuffer;
}

export class TtsHttpError extends Error {
  code: number;

  constructor(message: string, code: number) {
    super(message);
    this.name = 'TtsHttpError';
    this.code = code;
  }
}

export async function fetchTtsLine(params: {
  text: string;
  language: LanguageCode;
  voiceName: VoiceName;
  emotion: EmotionType;
  audioContext: BaseAudioContext;
}): Promise<AudioBuffer> {
  const response = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: params.text,
      language: params.language,
      voiceName: params.voiceName,
      emotion: params.emotion,
    }),
  });

  let payload: {
    audioBase64?: string;
    mimeType?: string;
    error?: string;
    code?: number;
  } = {};

  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    payload = {};
  }

  const statusCode = payload.code ?? response.status;
  if (!response.ok || !payload.audioBase64) {
    if (statusCode === 429) {
      throw new TtsHttpError(
        payload.error || 'Quota limit reached. Wait a moment or switch GEMINI_API_KEY.',
        429
      );
    }
    throw new TtsHttpError(
      payload.error || `TTS error (${response.status})`,
      statusCode
    );
  }

  return await decodeTtsBase64ToAudioBuffer(
    params.audioContext,
    payload.audioBase64,
    payload.mimeType
  );
}

/**
 * Process async tasks with strict max concurrency (1-2 lines) and gentle pacing
 * to avoid triggering immediate 429 rate-limit spikes.
 */
export async function runWithConcurrency<T>(
  items: T[],
  maxConcurrency: number,
  worker: (item: T, index: number) => Promise<void>,
  staggerMs = 300
): Promise<void> {
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, maxConcurrency), items.length);

  async function next(workerIdx: number): Promise<void> {
    if (workerIdx > 0 && staggerMs > 0) {
      await new Promise((r) => setTimeout(r, workerIdx * staggerMs));
    }
    while (nextIndex < items.length) {
      const current = nextIndex++;
      await worker(items[current], current);
      if (nextIndex < items.length && staggerMs > 0) {
        await new Promise((r) => setTimeout(r, staggerMs));
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, (_, idx) => next(idx)));
}
