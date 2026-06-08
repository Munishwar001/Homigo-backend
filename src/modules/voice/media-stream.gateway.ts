import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import { OpenAIRealtimeTranscriber } from './openai-realtime.client.js';
import { TranscriptPrinter } from './transcript.printer.js';
import type { TwilioMediaStreamEvent } from './voice.types.js';

export const MEDIA_STREAM_PATH = '/media-stream';

/**
 * Attaches a `ws` WebSocket server to the existing HTTP server, listening
 * only on `/media-stream` — the path Twilio's `<Connect><Stream>` TwiML
 * connects to once a call comes in. Using `noServer` + the `upgrade` event
 * lets the plain Express HTTP API and the streaming socket share one port.
 */
export function attachMediaStreamGateway(httpServer: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const { pathname } = new URL(request.url ?? '', 'http://localhost');

    if (pathname !== MEDIA_STREAM_PATH) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (socket: WebSocket) => {
    new MediaStreamSession(socket).start();
  });

  return wss;
}

/**
 * One instance per phone call. Owns the lifecycle of:
 *   Twilio Media Stream WebSocket  --(audio frames)-->  OpenAI Realtime session
 *                                  <--(transcripts)--   TranscriptPrinter (console)
 */
class MediaStreamSession {
  private transcriber: OpenAIRealtimeTranscriber | undefined;
  private printer: TranscriptPrinter | undefined;
  private streamSid: string | undefined;

  constructor(private readonly socket: WebSocket) {}

  start(): void {
    this.log('connection opened');

    this.socket.on('message', (data) => this.handleTwilioMessage(data));
    this.socket.on('close', (code, reason) => {
      this.log(`connection closed (code=${code} reason=${reason.toString() || 'n/a'})`);
      this.teardown();
    });
    this.socket.on('error', (error) => {
      console.error('[media-stream] socket error', error);
      this.teardown();
    });
  }

  private handleTwilioMessage(data: RawData): void {
    const message = parseTwilioEvent(data);

    if (!message) {
      return;
    }

    switch (message.event) {
      case 'connected':
        this.log(`Twilio handshake (protocol=${message.protocol} version=${message.version})`);
        break;

      case 'start':
        this.handleStart(message.start.streamSid, message.start.callSid);
        break;

      case 'media':
        this.transcriber?.appendAudio(message.media.payload);
        break;

      case 'mark':
        break;

      case 'stop':
        this.log(`stream stopped (streamSid=${message.streamSid})`);
        this.teardown();
        break;
    }
  }

  private handleStart(streamSid: string, callSid: string): void {
    this.streamSid = streamSid;
    this.log(`stream started (streamSid=${streamSid} callSid=${callSid})`);

    this.printer = new TranscriptPrinter(callSid);

    const transcriber = new OpenAIRealtimeTranscriber();
    transcriber.on('transcript', (event) => this.printer?.handle(event));
    transcriber.on('error', (error) => console.error('[openai-realtime] error', error));
    transcriber.on('close', () => this.log('OpenAI Realtime session closed'));
    transcriber.connect();

    this.transcriber = transcriber;
  }

  private teardown(): void {
    this.transcriber?.close();
    this.transcriber = undefined;
    this.printer = undefined;
  }

  private log(message: string): void {
    const id = this.streamSid ? `stream=${this.streamSid}` : 'stream=pending';
    console.log(`[media-stream] (${id}) ${message}`);
  }
}

function parseTwilioEvent(data: RawData): TwilioMediaStreamEvent | undefined {
  try {
    return JSON.parse(data.toString()) as TwilioMediaStreamEvent;
  } catch {
    console.error('[media-stream] received a non-JSON message, ignoring it');
    return undefined;
  }
}
