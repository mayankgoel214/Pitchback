import { describe, expect, it } from 'vitest';
import { toWav } from '@/lib/ai/speech';

describe('toWav', () => {
  it('gives bare PCM a header describing 24 kHz mono 16-bit audio', () => {
    const wav = toWav(Buffer.alloc(48_000));
    expect(wav).toHaveLength(48_044);
    expect(wav.subarray(0, 4).toString()).toBe('RIFF');
    expect(wav.subarray(8, 16).toString()).toBe('WAVEfmt ');
    expect(wav.readUInt32LE(4)).toBe(48_036);
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(24_000);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.readUInt32LE(40)).toBe(48_000);
  });

  it('leaves audio that is already WAV alone', () => {
    const wav = toWav(Buffer.alloc(100));
    expect(toWav(wav)).toBe(wav);
  });
});
