import { GoogleGenAI } from '@google/genai';

/**
 * Models are pinned rather than floating. A silent model swap changes both
 * the latency figures in the README and the behaviour of the grader, and
 * neither should move without a commit.
 */
export const MODELS = {
  /** The buyer's turn. Needs to be fast — it sits in the voice loop. */
  buyer: 'gemini-3.5-flash-lite',
  /** End-of-run grading. Off the hot path, so accuracy over speed. */
  grader: 'gemini-3.8-flash',
  transcription: 'gemini-3.5-transcribe',
  speech: 'gemini-3.8-flash-lite-tts',
} as const;

/** Bounds on anything a visitor can send us, because every call costs money. */
export const LIMITS = {
  /** Longest single audio clip accepted, in bytes (~30s of webm/opus). */
  maxAudioBytes: 1_000_000,
  /** Longest rep turn accepted as text. */
  maxTurnChars: 2_000,
  /** Turns per run before the call is closed out and graded. */
  maxTurns: 12,
  /** Characters per TTS request. */
  maxSpeechChars: 600,
} as const;

/** Per-request ceiling, kept under the routes' 30s `maxDuration`. */
const TIMEOUT_MS = 25_000;

let client: GoogleGenAI | null = null;

/**
 * Throws when the key is absent rather than returning a stub. A missing key
 * must fail loudly at the first call, not produce a demo that appears to
 * work and quietly says nothing.
 */
export function gemini(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not set. Voice and grading are unavailable; ' +
        'this is a configuration failure, not a degraded mode.',
    );
  }
  // Left configurable so the app can be driven end to end against a stub
  // during development without spending money. Unset in production, where it
  // defaults to Google itself.
  const baseUrl = process.env.GEMINI_BASE_URL || undefined;

  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        baseUrl,
        timeout: TIMEOUT_MS,
        // The SDK defaults to v1, which rejects the speech and transcription
        // settings with a 400. They exist only on v1beta.
        apiVersion: 'v1beta',
      },
    });
  }
  return client;
}
