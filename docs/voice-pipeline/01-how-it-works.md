# Voice Pipeline — Phase 1: How It Works

Phase 1 scope only: **Phone Call → Audio Stream → Speech-to-Text → Real-Time Transcript**.
No booking, database, providers, payments, RAG, CRM, or dashboards live here.

## End-to-end flow

```
Customer phone ──▶ Twilio Voice ──(webhook POST)──▶ Express  /voice/incoming-call
                                                          │  responds with TwiML
                                                          ▼
                                          <Connect><Stream url="wss://…/media-stream">
                                                          │
Twilio Media Streams ──(WebSocket, μ-law/8kHz frames)──▶ media-stream.gateway.ts
                                                          │  forwards audio as-is
                                                          ▼
                                          OpenAI Realtime API (transcription session)
                                                          │  delta + completed events
                                                          ▼
                                          transcript.printer.ts ──▶ terminal
```

In one line: **caller speaks → Twilio encodes to μ-law/8kHz → base64 JSON frames over a
WebSocket → our gateway relays them untouched to OpenAI → OpenAI streams text back → we
print it live.**

## File map

```
src/
  app.ts                                  # mounts /voice router + urlencoded body parser
  index.ts                                # creates the http.Server, attaches the WS gateway
  modules/voice/
    voice.routes.ts                       # POST /voice/incoming-call
    voice.controller.ts                   # builds the <Connect><Stream> TwiML reply
    voice.config.ts                       # lazy, validated env var access
    voice.types.ts                        # Twilio media-stream event shapes + transcript types
    media-stream.gateway.ts               # ws server; owns each call's connection lifecycle
    openai-realtime.client.ts             # OpenAI Realtime WS client (transcription-only)
    transcript.printer.ts                 # live console transcript rendering
```

## 1. Incoming call → TwiML

[`voice.routes.ts`](../../src/modules/voice/voice.routes.ts) registers
`POST /voice/incoming-call` — the URL you give Twilio as the number's "voice webhook".
Twilio POSTs here the instant someone dials your number.
[`voice.controller.ts`](../../src/modules/voice/voice.controller.ts) replies with TwiML:

```xml
<Response><Connect><Stream url="wss://your-host/media-stream"/></Connect></Response>
```

`<Connect><Stream>` hands the *entire* call over to our WebSocket. We chose this (over
`<Start><Stream>`, which only mirrors audio alongside other TwiML) because it keeps the
call open end-to-end — exactly what a future "talk back" phase will need, with no rework.

In production the route is wrapped in `twilio.webhook(authToken)`, which checks the
`X-Twilio-Signature` header so random POSTs can't trigger TwiML. It's skipped outside
`NODE_ENV=production` so local/ngrok testing doesn't need the auth token configured.

## 2. Twilio Media Streams — the audio side-channel

Once Twilio sees `<Connect><Stream>`, it opens a **separate WebSocket connection** —
from Twilio *to* our server, at `wss://<host>/media-stream` — and starts pushing JSON
messages. Each has an `event` field (shapes captured in
[`voice.types.ts`](../../src/modules/voice/voice.types.ts)):

| Event | What it carries |
|---|---|
| `connected` | One-time handshake: protocol/version |
| `start` | `streamSid`, `callSid`, `accountSid`, and `mediaFormat` — Twilio always sends **8kHz mono G.711 μ-law audio, base64-encoded** |
| `media` | The actual audio: one ~20ms frame per message (~50/sec), base64 in `media.payload` |
| `mark` | Echo of a "mark" *we* would send back — used to sync playback in bidirectional flows; unused in Phase 1 since we never talk back |
| `stop` | Stream ended (caller hung up, or the `<Stream>` verb finished) |

## 3. The WebSocket server

[`media-stream.gateway.ts`](../../src/modules/voice/media-stream.gateway.ts) attaches a
`ws.WebSocketServer({ noServer: true })` to the *same* `http.Server` Express runs on
([`index.ts`](../../src/index.ts) creates it with `http.createServer(app)`), listening
only for upgrade requests on `/media-stream`. One process, one port, one TLS cert —
Twilio only needs to know about a single host.

Each inbound connection becomes a `MediaStreamSession` that owns the full lifecycle:

- **`connected` / `start`** → spins up a per-call `OpenAIRealtimeTranscriber` and
  `TranscriptPrinter`
- **`media`** → forwards `payload` straight to OpenAI via `appendAudio(...)`
- **`stop`**, or socket **`close`/`error`** → `teardown()`: closes the OpenAI session and
  drops references, so nothing leaks between calls
- Any non-JSON message is logged and ignored rather than crashing the session

> Twilio doesn't "reconnect" mid-call — if the WebSocket drops, the stream (and usually
> the call) ends. "Handling reconnects" here means **tearing down cleanly** so the next
> call starts from a blank slate, which `teardown()` guarantees.

## 4. Speech-to-text via the OpenAI Realtime API

[`openai-realtime.client.ts`](../../src/modules/voice/openai-realtime.client.ts) wraps a
WebSocket session to `wss://api.openai.com/v1/realtime`.

**Key shortcut:** the Realtime API accepts `g711_ulaw` as a *native* input format — the
exact encoding Twilio sends — so audio frames are relayed byte-for-byte with **zero
transcoding/resampling**.

On connect it sends a transcription-only session config:

```json
{
  "type": "session.update",
  "session": {
    "modalities": ["text"],
    "input_audio_format": "g711_ulaw",
    "input_audio_transcription": { "model": "whisper-1" },
    "turn_detection": { "type": "server_vad" }
  }
}
```

`modalities: ["text"]` plus never sending `response.create` means OpenAI only
transcribes — it never tries to speak back. Server-side VAD (voice activity detection)
decides where each utterance starts and ends. Audio sent before the session
acknowledges `session.update` is queued and flushed automatically.

Two event types flow back and become `TranscriptEvent`s:

- `conversation.item.input_audio_transcription.delta` → a streaming partial chunk —
  this is what makes the transcript feel "live"
- `conversation.item.input_audio_transcription.completed` → the final text once VAD
  detects the end of an utterance

Connection problems (bad/missing API key, network errors) are caught and emitted as
`error`/`close` on the per-call session — they don't crash the process.

## 5. Real-time transcript in the terminal

[`transcript.printer.ts`](../../src/modules/voice/transcript.printer.ts) rewrites the
current terminal line as `delta` events arrive (the line visibly grows as the customer
talks), then "freezes" it with a newline on `completed`:

```
Customer [CAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx]: Hello
Customer [CAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx]: I need AC repair
```

## Why this design makes Phase 2 easy

Because we used `<Connect><Stream>` (keeps the call open) and a transcription-only
OpenAI session (no spoken replies yet), bolting on "talk back" later is additive, not a
rewrite: switch `modalities` to `["text", "audio"]`, send `response.create`, and pipe the
resulting `response.audio.delta` events back to Twilio as outbound `media` messages on
the same socket.
