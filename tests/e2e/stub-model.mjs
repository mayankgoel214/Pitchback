/**
 * A stand-in for the Gemini API, for exercising the voice loop without spending
 * money at the real provider.
 *
 * Everything it returns is canned. It proves the plumbing — that a
 * MediaRecorder blob reaches the transcription model, that a buyer turn comes
 * back through the state machine, that TTS audio plays, and that the
 * latency instrument records a sample. It proves nothing whatsoever about
 * the quality of any model output, and the latency it produces is the app's
 * own overhead with the network and the models removed.
 *
 *   node tests/e2e/stub-model.mjs        # listens on :4599
 */
import { createServer } from 'node:http';

/** A quarter second of silence as 24 kHz mono 16-bit PCM. */
const SILENCE = Buffer.alloc(12_000).toString('base64');
const PORT = Number(process.env.STUB_PORT ?? 4599);

/** Walks the ladder up so a scripted run reaches `committed`. */
const SCRIPT = [
  { reply: "Fine. You've got a minute. What is this about?" },
  { reply: 'We do have a lot of escalations, yes. More than I would like.' },
  { reply: "Hm. That's not a number I'd thought about that way." },
  { reply: "Alright, that's more interesting than I expected." },
  { reply: "I'd want my ops lead in that conversation too." },
  { reply: "Thursday works. Send the invite and I'll accept it." },
];

let turn = 0;

function json(res, body, status = 200) {
  const s = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(s),
  });
  res.end(s);
}

const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const url = req.url ?? '';

  const reply = (part) =>
    json(res, { candidates: [{ content: { role: 'model', parts: [part] }, finishReason: 'STOP' }] });

  // Only v1beta accepts the speech and transcription settings.
  if (!url.startsWith('/v1beta/') || !url.includes(':generateContent')) {
    return json(res, { error: `unhandled stub route: ${url}` }, 404);
  }

  if (url.includes('-tts:')) {
    return reply({ inlineData: { mimeType: 'audio/L16;rate=24000', data: SILENCE } });
  }

  const body = JSON.parse(Buffer.concat(chunks).toString() || '{}');

  if (url.includes('-transcribe:')) {
    if (!body.contents?.[0]?.parts?.[0]?.inlineData?.data) {
      return json(res, { error: 'no audio was sent' }, 400);
    }
    return reply({ text: 'This is a stubbed transcription of what the rep said.' });
  }

  const system = body.systemInstruction?.parts?.[0]?.text ?? '';
  if (system.includes('You grade one thing only')) {
    return reply({
      text: JSON.stringify({
        score: 20,
        quote: '',
        note: 'You never proposed a concrete next step.',
      }),
    });
  }

  const step = SCRIPT[Math.min(turn, SCRIPT.length - 1)];
  turn += 1;
  reply({
    text: JSON.stringify({
      reply: step.reply,
      direction: 'warmed',
      acknowledged: true,
      askedForNextStep: turn >= SCRIPT.length,
    }),
  });
});

server.listen(PORT, () => console.log(`stub model on http://localhost:${PORT}`));

export { server };
