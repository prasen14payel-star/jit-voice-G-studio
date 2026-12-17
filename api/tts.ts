import { GoogleGenAI } from '@google/genai';
import type { IncomingMessage, ServerResponse } from 'node:http';

type ReqLike = IncomingMessage & {
  method?: string;
  body?: Record<string, unknown>;
};

type ResLike = ServerResponse & {
  status?: (code: number) => ResLike;
  json?: (payload: unknown) => void;
};

const ALLOWED_VOICES = new Set([
  'Zephyr',
  'Fenrir',
  'Puck',
  'Aoede',
  'Leda',
  'Charon',
  'Orus',
]);

const RETRY_DELAYS_MS = [1500, 3000, 4500];

const clientPool = new Map<string, GoogleGenAI>();

function getApiKeyPool(): string[] {
  const candidates: Array<string | undefined> = [
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEY_2,
    process.env.GEMINI_API_KEY_3,
  ];

  if (typeof process.env.GEMINI_API_KEYS === 'string' && process.env.GEMINI_API_KEYS.trim()) {
    for (const part of process.env.GEMINI_API_KEYS.split(',')) {
      candidates.push(part);
    }
  }

  const uniqueKeys: string[] = [];
  for (const raw of candidates) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (trimmed && !uniqueKeys.includes(trimmed)) {
      uniqueKeys.push(trimmed);
    }
  }
  return uniqueKeys;
}

function getAiClientForKey(apiKey: string): GoogleGenAI {
  let client = clientPool.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    clientPool.set(apiKey, client);
  }
  return client;
}

function sendJson(res: ResLike, statusCode: number, payload: unknown): void {
  if (typeof res.status === 'function') {
    const statusRes = res.status(statusCode);
    if (typeof statusRes.json === 'function') {
      statusRes.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

async function parseBody(req: ReqLike): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractStatusCode(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null) {
    const record = err as Record<string, unknown>;
    if (typeof record.status === 'number') return record.status;
    if (typeof record.statusCode === 'number') return record.statusCode;
    if (typeof record.code === 'number') return record.code;
    if (typeof record.error === 'object' && record.error !== null) {
      const nested = record.error as Record<string, unknown>;
      if (typeof nested.code === 'number') return nested.code;
      if (typeof nested.status === 'number') return nested.status;
    }
    const msg = (
      typeof record.message === 'string' ? record.message : JSON.stringify(record)
    ).toLowerCase();
    if (
      msg.includes('429') ||
      msg.includes('resource_exhausted') ||
      msg.includes('quota') ||
      msg.includes('rate limit') ||
      msg.includes('too many requests')
    ) {
      return 429;
    }
    if (
      msg.includes('503') ||
      msg.includes('unavailable') ||
      msg.includes('overloaded')
    ) {
      return 503;
    }
  }
  return undefined;
}

export default async function handler(req: ReqLike, res: ResLike): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const apiKeys = getApiKeyPool();
  if (apiKeys.length === 0) {
    sendJson(res, 500, {
      error: 'GEMINI_API_KEY is missing. Configure it in Settings > Secrets.',
    });
    return;
  }

  try {
    const body = await parseBody(req);
    const rawText = typeof body.text === 'string' ? body.text : '';
    const language = body.language === 'hi' ? 'hi' : body.language === 'bn' ? 'bn' : null;
    const requestedVoice = typeof body.voiceName === 'string' ? body.voiceName : 'Zephyr';
    const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Zephyr';
    const emotion =
      typeof body.emotion === 'string' && body.emotion.trim().length > 0
        ? body.emotion.trim()
        : 'Warm';

    if (!language) {
      sendJson(res, 400, {
        error: 'Only Bengali (bn) and Hindi (hi) spoken output languages are supported.',
      });
      return;
    }

    const cleanText = rawText
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\([^)]*(?:sfx|sound|শব্দ|আওয়াজ|आवाज|ध्वनि|music|bgm)[^)]*\)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanText) {
      sendJson(res, 400, { error: 'Spoken text is empty after stripping sound cues.' });
      return;
    }

    const sanitizedQuoted = cleanText.replace(/"/g, "'");
    const langLabel = language === 'bn' ? 'Bengali' : 'Hindi';
    const directivePrompt = `You are a pure Text-to-Speech voice actor. Read ONLY the exact quoted text below word-for-word in natural, fluent Indian ${langLabel} with realistic emotion (${emotion}). NEVER reply, agree, comment, or add extra words: "${sanitizedQuoted}"`;

    let lastError: unknown = null;
    const keyLastStatuses: Array<number | undefined> = new Array(apiKeys.length).fill(undefined);

    for (let round = 0; round <= RETRY_DELAYS_MS.length; round++) {
      let shouldAbortAll = false;

      for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx++) {
        const ai = getAiClientForKey(apiKeys[keyIdx]);

        try {
          const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash-preview-tts',
            contents: [{ role: 'user', parts: [{ text: directivePrompt }] }],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName,
                  },
                },
              },
            },
          });

          const parts = response.candidates?.[0]?.content?.parts ?? [];
          let validBase64: string | null = null;
          let validMime = 'audio/L16;codec=pcm;rate=24000';

          for (const part of parts) {
            const data = part?.inlineData?.data;
            if (typeof data === 'string' && data.length > 0) {
              const byteLen = Buffer.from(data, 'base64').length;
              if (byteLen > 100) {
                validBase64 = data;
                if (part.inlineData?.mimeType) {
                  validMime = part.inlineData.mimeType;
                }
                break;
              }
            }
          }

          if (validBase64) {
            sendJson(res, 200, {
              audioBase64: validBase64,
              mimeType: validMime,
              voiceName,
            });
            return;
          }

          keyLastStatuses[keyIdx] = 503;
          lastError = new Error('TTS returned empty or insufficient audio payload.');
        } catch (err) {
          lastError = err;
          const code = extractStatusCode(err);
          keyLastStatuses[keyIdx] = code;

          // Immediately rotate to next key on 429, 503, or auth errors (401/403)
          if (code === 429 || code === 503 || code === 401 || code === 403) {
            continue;
          }
          // Request-level errors (400/404) won't succeed on another key
          if (code === 400 || code === 404) {
            shouldAbortAll = true;
            break;
          }
        }
      }

      if (shouldAbortAll) {
        break;
      }

      if (round < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[round]);
      }
    }

    const allHitQuota =
      keyLastStatuses.length > 0 && keyLastStatuses.every((code) => code === 429);
    const status = allHitQuota ? 429 : (extractStatusCode(lastError) ?? 503);

    if (allHitQuota || status === 429) {
      sendJson(res, 429, {
        error: 'Quota limit reached. Wait a moment or switch GEMINI_API_KEY.',
        code: 429,
      });
      return;
    }

    const message =
      lastError instanceof Error
        ? lastError.message
        : 'TTS generation failed after retries.';
    sendJson(res, status, { error: message, code: status });
  } catch (err) {
    const status = extractStatusCode(err) ?? 500;
    if (status === 429) {
      sendJson(res, 429, {
        error: 'Quota limit reached. Wait a moment or switch GEMINI_API_KEY.',
        code: 429,
      });
      return;
    }
    const message = err instanceof Error ? err.message : 'Unexpected TTS server error.';
    sendJson(res, status, { error: message, code: status });
  }
}
