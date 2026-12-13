import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// speechMetadata and speechConfig require v1beta.
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const FEMALE_VOICE_CONFIG: Record<
  string,
  { voiceName: 'Kore' | 'Zephyr'; style: string }
> = {
  nadia: {
    voiceName: 'Kore',
    style:
      'Natural, clear, polite young Bangladeshi female voice speaking fluent Dhaka/Rangpur Bengali.',
  },
  farhana: {
    voiceName: 'Zephyr',
    style:
      'Soft, calm, formal Bangladeshi female voice speaking polite Bengali gently.',
  },
  sumaiya: {
    voiceName: 'Kore',
    style:
      'Crisp, confident, bright Bangladeshi female coordinator voice speaking clear Bengali.',
  },
  nusrat: {
    voiceName: 'Zephyr',
    style:
      'Warm, friendly, caring Bangladeshi female voice speaking natural conversational Bengali.',
  },
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/tts', async (req: Request, res: Response) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(403).json({
          error:
            'GEMINI_API_KEY is not configured. Please add your key in Settings > Secrets.',
        });
        return;
      }

      const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const voiceId = typeof req.body?.voiceId === 'string' ? req.body.voiceId : 'nadia';

      if (!rawText) {
        res.status(400).json({ error: 'Speech text is required.' });
        return;
      }

      const safeText = rawText.slice(0, 2500);
      const voicePreset = FEMALE_VOICE_CONFIG[voiceId] || FEMALE_VOICE_CONFIG.nadia;

      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: safeText,
                speechMetadata: {
                  style: voicePreset.style,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: voicePreset.voiceName,
              },
            },
          },
        },
      });

      const inlinePart = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const audioBase64 = inlinePart?.data;
      const mimeType = inlinePart?.mimeType || 'audio/wav';

      if (!audioBase64) {
        res.status(502).json({
          error: 'No audio was returned by the voice service. Please try again.',
        });
        return;
      }

      res.json({ audioBase64, mimeType });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate female Bangla voice.';
      const status =
        /PERMISSION_DENIED|API_KEY_INVALID|403/i.test(message)
          ? 403
          : /RESOURCE_EXHAUSTED|429/i.test(message)
          ? 429
          : /INVALID_ARGUMENT|400/i.test(message)
          ? 400
          : 500;
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*all', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
