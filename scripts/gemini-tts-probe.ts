// The ticket-01 instrument: ask the speech model for one clip, then print what Google reported, so
// the daily cap is a measured number instead of a guess. Run with `npm run probe:tts`.
//
// The key is read from the environment and never printed. `GEMINI_TTS_KEY` is the speech key;
// `GEMINI_API_KEY` is the fallback the server itself would use. Nothing here is imported by the app:
// it exists to answer one question once, and to be re-run whenever Google changes its free tier.
import 'dotenv/config';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const MODEL = 'gemini-3.8-flash-lite-tts';
const VOICE = process.argv[2] || 'Kore';
const OUT = 'probe-gemini-tts.wav';

// Enough speech to judge the voice by ear, short enough that one clip is cheap.
const TEXT = [
  'The lead story this morning is a budget that took eleven months to agree and four minutes to announce.',
  'Its author says the numbers are honest; the opposition says they are rearranged.',
  'Both are reading the same paragraph and reaching different conclusions, which is what paragraphs are for.',
].join(' ');

const apiKey = process.env.GEMINI_TTS_KEY || process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error('No speech key found. Set GEMINI_TTS_KEY (or GEMINI_API_KEY) and run again.');
  process.exit(1);
}

const started = Date.now();
try {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: 'v1beta', headers: { 'User-Agent': 'the-news-curator' } },
  });

  // The Interactions API is the current speech path; the shapes are newer than the typed helpers,
  // so the request is cast rather than guessed at field by field.
  const interaction: any = await ai.interactions.create({
    model: MODEL,
    input: [{ type: 'user_input', content: [{ type: 'text', text: TEXT }] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: VOICE }] },
  } as any);

  const encoded: string | undefined = interaction?.output_audio?.data;
  if (!encoded) {
    console.error(`The model answered without audio. Fields present: ${Object.keys(interaction || {}).join(', ') || 'none'}`);
    process.exit(1);
  }

  const bytes = Buffer.from(encoded, 'base64');
  fs.writeFileSync(OUT, bytes);

  // A unary reply is a finished WAV at 24 kHz, mono, 16-bit, under a 44-byte header.
  const seconds = Math.max(0, bytes.byteLength - 44) / (24000 * 2);
  const usage = interaction?.usage || interaction?.usage_metadata || {};
  const words = TEXT.split(/\s+/).length;

  console.log(`Model:        ${MODEL}`);
  console.log(`Voice:        ${VOICE}`);
  console.log(`Request took: ${((Date.now() - started) / 1000).toFixed(1)}s`);
  console.log(`Clip:         ${OUT} — ${Math.round(bytes.byteLength / 1024)} KB, about ${seconds.toFixed(1)}s of speech`);
  console.log(`Text:         ${words} words, ${TEXT.length} characters`);
  console.log(`Words/minute: ${Math.round((words / seconds) * 60)} at this voice and pace`);
  console.log(`Tokens:       ${usage?.input_tokens ?? usage?.prompt_token_count ?? 'not reported'} in, `
    + `${usage?.output_tokens ?? usage?.candidates_token_count ?? 'not reported'} out`);
  console.log('Play the file, then read this project\'s free-tier limits for this model in AI Studio');
  console.log('(aistudio.google.com/rate-limit) and record them in .scratch/gemini-read-aloud/spec.md.');
} catch (error: any) {
  console.error(`The request failed: ${error?.message || error}`);
  process.exit(1);
}
