import { NextResponse } from 'next/server';
import { route } from '@/lib/http';
import { LIMITS, MODELS, gemini } from '@/lib/ai/client';
import { consume, tooMany } from '@/lib/ratelimit';

/**
 * Speech to text. This is the half of the voice loop that did not exist
 * before — `transcribeAudio()` threw `Not implemented`, and no route
 * accepted audio at all.
 */
export const runtime = 'nodejs';
export const maxDuration = 30;

/**
 * The recorder reports codecs ("audio/webm;codecs=opus") and Safari records
 * audio/mp4. Gemini lists neither form, so drop the codec and use the name
 * it has for the same container.
 */
function audioMimeType(recorded: string): string {
  const base = recorded.split(';')[0].trim().toLowerCase();
  if (base === 'audio/mp4') return 'audio/m4a';
  return base || 'audio/webm';
}

export const POST = route(async (req: Request) => {
  const limit = await consume(req, 'transcribe');
  if (!limit.ok) return tooMany(limit);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      { error: 'bad_request', message: 'Expected multipart form data with an "audio" field.' },
      { status: 400 },
    );
  }

  const audio = form.get('audio');
  if (!(audio instanceof File)) {
    return NextResponse.json(
      { error: 'bad_request', message: 'Missing "audio" file field.' },
      { status: 400 },
    );
  }

  if (audio.size === 0) {
    return NextResponse.json(
      { error: 'empty_audio', message: 'The recording was empty.' },
      { status: 400 },
    );
  }

  if (audio.size > LIMITS.maxAudioBytes) {
    return NextResponse.json(
      {
        error: 'audio_too_large',
        message: `Recordings are capped at ${Math.round(LIMITS.maxAudioBytes / 1000)} KB (about 30 seconds). Say less, and say it faster — that is the exercise.`,
      },
      { status: 413 },
    );
  }

  const startedAt = Date.now();

  const response = await gemini().models.generateContent({
    model: MODELS.transcription,
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              data: Buffer.from(await audio.arrayBuffer()).toString('base64'),
              mimeType: audioMimeType(audio.type),
            },
          },
        ],
      },
    ],
    // The buyer and rep are talking business English, so the model is told
    // rather than left to detect it.
    config: { audioTranscriptionConfig: { languageCodes: ['en-US'] } },
  });

  const text = response.text?.trim() ?? '';

  // Speech models can answer silence with a short stock phrase instead of an
  // empty string. Whisper, used here before, returned "you" for digital
  // silence every time it was measured; what Gemini does is not documented
  // and has not been measured. Passing one through would put a word the user
  // never said into the transcript and the score, so these are treated as
  // silence.
  const artefact = text
    .toLowerCase()
    .replace(/[.!?,\s]/g, '');
  const SILENCE_ARTEFACTS = new Set([
    '', 'you', 'thankyou', 'thanksforwatching', 'thankyouforwatching',
    'bye', 'byebye', 'sohello', 'uh', 'um',
  ]);

  // An empty transcription is a real outcome — the mic picked up nothing.
  // Report it as such rather than passing an empty turn to the buyer.
  if (!text || SILENCE_ARTEFACTS.has(artefact)) {
    return NextResponse.json(
      { error: 'no_speech', message: 'Nothing was picked up. Check your microphone and try again.' },
      { status: 422 },
    );
  }

  return NextResponse.json({
    text,
    ms: Date.now() - startedAt,
    remaining: limit.remaining,
  });
});
