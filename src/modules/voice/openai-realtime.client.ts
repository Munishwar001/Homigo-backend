import { EventEmitter } from 'node:events';
import { WebSocket, type RawData } from 'ws';
import {
  getOpenAIApiKey,
  getOpenAIRealtimeModel,
  getOpenAITranscriptionModel,
} from './voice.config.js';
import type { TranscriptEvent } from './voice.types.js';

const REALTIME_URL = 'wss://api.openai.com/v1/realtime';

type RealtimeServerEvent = {
  type: string;
  delta?: string;
  transcript?: string;
  error?: { message?: string };
};

/**
 * Thin wrapper around an OpenAI Realtime API WebSocket session, configured
 * for transcription only (no model audio/text replies — that belongs to a
 * later "talk back" phase). Emits `transcript`, `error` and `close`.
 *
 * Twilio sends call audio as 8kHz mono G.711 mu-law, which the Realtime API
 * accepts directly via `input_audio_format: "g711_ulaw"` — so audio frames
 * are forwarded to OpenAI as-is, with no resampling/transcoding required.
 */
export class OpenAIRealtimeTranscriber extends EventEmitter {
  private socket: WebSocket | undefined;
  private sessionReady = false;
  private readonly pendingAudio: string[] = [];

  connect(): void {
    let socket: WebSocket;

    try {
      // Reading config can throw (e.g. OPENAI_API_KEY unset) — keep that
      // local to this call's session instead of crashing the whole process.
      socket = new WebSocket(`${REALTIME_URL}?model=${getOpenAIRealtimeModel()}`, {
        headers: {
          Authorization: `Bearer ${getOpenAIApiKey()}`,
          'OpenAI-Beta': 'realtime=v1',
        },
      });
    } catch (error) {
      queueMicrotask(() => this.emit('error', error));
      return;
    }

    this.socket = socket;
    socket.on('open', () => this.handleOpen());
    socket.on('message', (data) => this.handleMessage(data));
    socket.on('error', (error) => this.emit('error', error));
    socket.on('close', () => this.handleClose());
  }

  /** Forward one base64-encoded G.711 mu-law audio frame from Twilio to OpenAI. */
  appendAudio(base64Audio: string): void {
    this.sendOrQueue({ type: 'input_audio_buffer.append', audio: base64Audio });
  }

  close(): void {
    const socket = this.socket;
    this.socket = undefined;
    this.sessionReady = false;
    this.pendingAudio.length = 0;

    if (!socket) {
      return;
    }

    if (socket.readyState === WebSocket.CONNECTING) {
      // Aborting mid-handshake makes `ws` emit an async "closed before the
      // connection was established" error — expected during teardown
      // (e.g. a call ends before OpenAI accepts the session), not a real
      // failure, so swallow it instead of forwarding it as one.
      socket.removeAllListeners('error');
      socket.once('error', () => undefined);
    }

    socket.removeAllListeners('open');
    socket.removeAllListeners('message');
    socket.removeAllListeners('close');
    socket.close();
  }

  private handleOpen(): void {
    // Configure a text-only, transcription-focused session: no spoken replies,
    // server-side voice activity detection decides where each utterance ends.
    this.send({
      type: 'session.update',
      session: {
        modalities: ['text'],
        input_audio_format: 'g711_ulaw',
        input_audio_transcription: {
          model: getOpenAITranscriptionModel(),
        },
        turn_detection: {
          type: 'server_vad',
        },
      },
    });

    this.sessionReady = true;
    this.drainPendingAudio();
  }

  private drainPendingAudio(): void {
    for (const audio of this.pendingAudio.splice(0)) {
      this.send({ type: 'input_audio_buffer.append', audio });
    }
  }

  private sendOrQueue(message: { type: string; audio: string }): void {
    if (this.sessionReady) {
      this.send(message);
    } else {
      this.pendingAudio.push(message.audio);
    }
  }

  private send(message: unknown): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  private handleMessage(data: RawData): void {
    let event: RealtimeServerEvent;

    try {
      event = JSON.parse(data.toString()) as RealtimeServerEvent;
    } catch {
      return;
    }

    const transcriptEvent = toTranscriptEvent(event);

    if (transcriptEvent) {
      this.emit('transcript', transcriptEvent);
      return;
    }

    if (event.type === 'error') {
      this.emit('error', new Error(event.error?.message ?? 'OpenAI Realtime API error'));
    }
  }

  private handleClose(): void {
    this.sessionReady = false;
    this.emit('close');
  }
}

function toTranscriptEvent(event: RealtimeServerEvent): TranscriptEvent | undefined {
  switch (event.type) {
    // Streamed as the customer is still talking — what makes the transcript "live".
    case 'conversation.item.input_audio_transcription.delta':
      return event.delta ? { kind: 'partial', text: event.delta } : undefined;

    // Sent once OpenAI's server-side VAD detects the end of an utterance.
    case 'conversation.item.input_audio_transcription.completed':
      return event.transcript !== undefined ? { kind: 'final', text: event.transcript } : undefined;

    default:
      return undefined;
  }
}
