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
    const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
    const language = body.language === 'hi' ? 'hi' : 'bn';

    if (!dataBase64 || !mimeType) {
      sendJson(res, 400, { error: 'Missing file dataBase64 or mimeType.' });
      return;
    }

    const isPdf = mimeType === 'application/pdf';
    const isImage = mimeType.startsWith('image/');
    if (!isPdf && !isImage) {
      sendJson(res, 400, { error: 'Unsupported file type. Upload an image or PDF.' });
      return;
    }

    const cleanBase64 = dataBase64.includes(',')
      ? dataBase64.split(',')[1]
      : dataBase64;

    const targetLang = language === 'bn' ? 'Bengali (বাংলা)' : 'Hindi (हिंदी)';
    const instruction = `Extract ALL story, dialogue, and narration text accurately in clean Unicode ${targetLang} (or both Bengali/Hindi if present). Preserve character speaker prefixes like "Speaker: dialogue" and any bracketed sound cues like [SFX: ...] or [দরজা খোলার শব্দ]. Do not summarize, translate, or add introductory comments—output ONLY the extracted script text.`;

    const ai = getAiClient();
    const contentBlock = isPdf
      ? {
          type: 'document' as const,
          mime_type: 'application/pdf' as const,
          data: cleanBase64,
        }
      : {
          type: 'image' as const,
          mime_type: mimeType,
          data: cleanBase64,
        };

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: [
        contentBlock,
        {
          type: 'text',
          text: instruction,
        },
      ],
      store: false,
    });

    const extractedText = interaction.output_text?.trim() ?? '';
    if (!extractedText) {
      sendJson(res, 422, { error: 'No readable Bengali or Hindi text found in this file.' });
      return;
    }

    sendJson(res, 200, { text: extractedText });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to extract text from document.';
    sendJson(res, 500, { error: message });
  }
}
