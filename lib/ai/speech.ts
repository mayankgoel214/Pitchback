import { Modality } from '@google/genai';
import { gemini, MODELS } from './client';

/** What the speech model produces: 24 kHz, mono, 16-bit. */
const SAMPLE_RATE = 24_000;
const BYTES_PER_SAMPLE = 2;

/**
 * Browsers cannot play headerless PCM. The speech model documents WAV for a
 * plain request and bare PCM for a streamed one, so the header is added only
 * when it is missing.
 */
export function toWav(audio: Buffer): Buffer {
  if (audio.subarray(0, 4).toString('latin1') === 'RIFF') return audio;

  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(36 + audio.length, 4);
  header.write('WAVEfmt ', 8, 'latin1');
  header.writeUInt32LE(16, 16); // length of the format block
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * BYTES_PER_SAMPLE, 28);
  header.writeUInt16LE(BYTES_PER_SAMPLE, 32);
  header.writeUInt16LE(BYTES_PER_SAMPLE * 8, 34);
  header.write('data', 36, 'latin1');
  header.writeUInt32LE(audio.length, 40);
  return Buffer.concat([header, audio]);
}

/** Text in, a playable WAV out. Throws rather than returning silence. */
export async function synthesise(text: string, voice: string): Promise<Buffer> {
  const response = await gemini().models.generateContent({
    model: MODELS.speech,
    contents: [{ role: 'user', parts: [{ text }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const data = parts.find((p) => p.inlineData?.data)?.inlineData?.data;
  if (!data) throw new Error('Speech model returned no audio.');
  return toWav(Buffer.from(data, 'base64'));
}
