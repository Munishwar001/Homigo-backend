# Voice Pipeline — Phase 1: Setup & What To Do Next

Follow these in order. Each step assumes the previous one is done.

## 1. Install dependencies & set environment variables

Dependencies (`ws`, `twilio`, `@types/ws`) are already in `package.json` — just run:

```sh
npm install
```

Copy `.env.example` → `.env` and fill in the **voice pipeline** block at the bottom:

| Variable | Where to get it | Notes |
|---|---|---|
| `PUBLIC_HOSTNAME` | ngrok output (dev) or your domain (prod) | **No protocol, no path** — e.g. `abcd-1234.ngrok-free.app`. Used to build the `wss://…/media-stream` URL returned in TwiML. |
| `TWILIO_ACCOUNT_SID` | Twilio Console → account dashboard | Starts with `AC…` |
| `TWILIO_AUTH_TOKEN` | Twilio Console → account dashboard | Keep secret — used to verify webhook signatures |
| `OPENAI_API_KEY` | OpenAI dashboard → API keys | Needs Realtime API access |
| `OPENAI_REALTIME_MODEL` | optional | Defaults to `gpt-4o-realtime-preview-2024-12-17` |
| `OPENAI_TRANSCRIPTION_MODEL` | optional | Defaults to `whisper-1` |

## 2. Get a Twilio number & credentials

1. Twilio Console → **Phone Numbers → Manage → Buy a number** — make sure **Voice** is
   checked as a capability.
2. Account SID and Auth Token are on the Console dashboard home page → drop them into
   `.env`.

## 3. Run the server locally

```sh
npm run dev
```

Confirm:
- `GET http://localhost:5100/health` → `{"status":"ok"}`
- `POST http://localhost:5100/voice/incoming-call` → returns the `<Connect><Stream>` TwiML XML

## 4. Expose your machine with ngrok (so Twilio can reach it)

Twilio needs a public HTTPS/WSS URL — your laptop isn't reachable directly.

```sh
ngrok http 5100
```

Copy the **host** from the `https://xxxx-xx-xx-xx-xx.ngrok-free.app` forwarding URL
(no `https://`, no trailing slash) into `PUBLIC_HOSTNAME`, then restart `npm run dev` so
the TwiML response builds the correct `wss://xxxx….ngrok-free.app/media-stream` URL.

> Free ngrok URLs change every restart — update `PUBLIC_HOSTNAME` and the Twilio webhook
> (next step) each time, or use a reserved ngrok domain.

## 5. Point the Twilio number at your webhook

Either via the Console:
- Open your number → **Voice Configuration** → "A call comes in" → **Webhook**
- URL: `https://xxxx….ngrok-free.app/voice/incoming-call`, method **HTTP POST** → Save

…or via the Twilio CLI:

```sh
twilio phone-numbers:update <YOUR_NUMBER_SID> \
  --voice-url="https://xxxx….ngrok-free.app/voice/incoming-call"
```

## 6. Make a real test call

Dial your Twilio number from any phone and talk. Watch the terminal running `npm run dev`:

- `[media-stream] … connection opened` / `stream started` — Twilio connected
- `Customer [CAxxxx]: …` — live transcript growing as you speak, freezing per utterance

If nothing appears:
- Check the Twilio Console → **Monitor → Logs → Errors** for webhook failures
- Confirm `PUBLIC_HOSTNAME` matches the *current* ngrok host (it rotates on restart)
- Confirm `OPENAI_API_KEY` is valid and has Realtime API access — connection errors are
  logged as `[openai-realtime] error …`

## 7. Test without making phone calls (mock audio)

You can drive the WebSocket gateway directly with a small script that mimics Twilio,
without a phone or Twilio account in the loop:

```ts
// scripts/mock-twilio-call.ts (example — not included; write as needed)
import WebSocket from 'ws';

const ws = new WebSocket('ws://localhost:5100/media-stream');

ws.on('open', () => {
  ws.send(JSON.stringify({ event: 'connected', protocol: 'Call', version: '1.0.0' }));
  ws.send(JSON.stringify({
    event: 'start',
    sequenceNumber: '1',
    streamSid: 'MZ_test',
    start: {
      streamSid: 'MZ_test', accountSid: 'AC_test', callSid: 'CA_test',
      tracks: ['inbound'],
      mediaFormat: { encoding: 'audio/x-mulaw', sampleRate: 8000, channels: 1 },
    },
  }));

  // Read a sample 8kHz mono G.711 µ-law (.ulaw/.raw) file, slice it into ~160-byte
  // (20ms) chunks, base64-encode each, and send one `media` event every ~20ms to
  // simulate real-time pacing:
  //
  // ws.send(JSON.stringify({
  //   event: 'media', sequenceNumber: String(n), streamSid: 'MZ_test',
  //   media: { track: 'inbound', chunk: String(n), timestamp: String(n * 20), payload: base64Chunk },
  // }));

  ws.send(JSON.stringify({ event: 'stop', sequenceNumber: '999', streamSid: 'MZ_test', stop: { accountSid: 'AC_test', callSid: 'CA_test' } }));
});
```

Run it with `npx tsx scripts/mock-twilio-call.ts` and watch the same `[media-stream]`
and `Customer […]: …` logs appear — this is exactly how the gateway was verified during
development, with `ffmpeg -i sample.wav -ar 8000 -ac 1 -f mulaw sample.ulaw` to produce a
suitable test file.

## 8. Verify transcripts

- Speak (or feed) a short known script and confirm the printed `delta` lines build up to
  the expected final `completed` text, in order, per utterance.
- If text looks wrong/garbled, the most common causes are: wrong `input_audio_format`
  (must stay `g711_ulaw` to match Twilio), or sending audio before `session.update` is
  acknowledged (already handled by the internal queue in
  [`openai-realtime.client.ts`](../../src/modules/voice/openai-realtime.client.ts)).
- For deep debugging, temporarily log every raw `event.type` received from OpenAI in
  `handleMessage` to see the full event stream.

## 9. Deploying to production

1. **Host** something that keeps long-lived WebSocket connections open — a VPS / EC2 /
   Fly.io / Railway / Render instance running Node via pm2/systemd, or a container.
   Avoid short-timeout serverless platforms (each active call holds one inbound WS *and*
   one outbound WS to OpenAI for its duration).
2. **TLS/SSL** — Twilio requires `https://` + `wss://` in production. Terminate TLS at a
   reverse proxy (nginx/Caddy) or your platform's managed TLS (e.g. Let's Encrypt), in
   front of the same Express + `http.Server` port — the webhook and the media stream
   share one TLS-terminated host by design.
3. **Twilio config** — update the number's voice webhook to the production HTTPS URL,
   set `PUBLIC_HOSTNAME` to your real domain, and set `NODE_ENV=production` so
   `twilio.webhook(...)` signature validation is enforced (it's skipped in dev).
4. **Operational basics** — auto-restart on crash, capacity planning (size for
   concurrent call volume — 1 call ≈ 2 long-lived sockets), sticky routing if you run
   multiple instances (a call's WebSocket must stay pinned to one instance), centralized
   structured logging (swap the console printer for a real sink), and secret management
   for `OPENAI_API_KEY` / `TWILIO_AUTH_TOKEN`.

## What's intentionally *not* here (future phases)

Booking creation, persistence, providers, payments, RAG, CRM/dashboards, and any spoken
reply back to the caller. See [`01-how-it-works.md`](01-how-it-works.md#why-this-design-makes-phase-2-easy)
for how the current design sets up "talk back" as an additive change.
