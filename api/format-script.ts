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

let cachedAi: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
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

  if (!process.env.GEMINI_API_KEY) {
    sendJson(res, 500, {
      error: 'GEMINI_API_KEY is missing. Configure it in Settings > Secrets.',
    });
    return;
  }

  try {
    const body = await parseBody(req);
    const storyText = typeof body.storyText === 'string' ? body.storyText.trim() : '';
    const language = body.language === 'hi' ? 'hi' : 'bn';

    if (!storyText) {
      sendJson(res, 400, { error: 'Story text is required.' });
      return;
    }

    const langLabel = language === 'bn' ? 'Bengali (বাংলা)' : 'Hindi (हिंदी)';
    const ai = getAiClient();

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: `You are a Radio Drama Script Director for ${langLabel} audio storytelling. Convert the user's story into a sequence of playable spoken lines for a radio drama. Preserve the original ${langLabel} words and meaning faithfully (do NOT translate to English or add filler dialogue). Strip any bracketed sound directions from the spoken text and place matching sound cues into the sfx array using ONLY these exact IDs when appropriate: door_open, dog_bark, rain, thunder, night_wind, scream, glass_shatter, ghost_laugh, footsteps, water_splash, laugh, cry, beep.`,
      input: `Convert this ${langLabel} story into radio drama lines:\n\n${storyText}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            lines: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  speaker: {
                    type: 'string',
                    description: 'Character name or Narrator in the story language.',
                  },
                  role: {
                    type: 'string',
                    enum: ['Narrator', 'Male', 'Male 2', 'Female', 'Child', 'Old Man', 'Old Woman', 'Villain'],
                  },
                  emotion: {
                    type: 'string',
                    enum: ['Warm', 'Dramatic', 'Suspenseful', 'Whispering', 'Fearful', 'Angry', 'Sad', 'Joyful', 'Mysterious'],
                  },
                  text: {
                    type: 'string',
                    description: `Pure spoken ${langLabel} line without speaker prefix or [SFX] tags.`,
                  },
                  sfx: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                },
                required: ['speaker', 'role', 'emotion', 'text', 'sfx'],
              },
            },
          },
          required: ['lines'],
        },
      },
    });

    const rawJson = interaction.output_text?.trim() ?? '{"lines":[]}';
    const parsed = JSON.parse(rawJson) as { lines?: unknown[] };
    sendJson(res, 200, { lines: parsed.lines ?? [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to cast radio drama script.';
    sendJson(res, 500, { error: message });
  }
}
