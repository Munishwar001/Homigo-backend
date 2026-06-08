import type { Request, Response } from 'express';
import twilio from 'twilio';
import { getMediaStreamUrl } from './voice.config.js';

const VoiceResponse = twilio.twiml.VoiceResponse;

/**
 * Twilio "voice webhook" handler. Twilio POSTs here as soon as someone
 * dials the configured phone number; whatever TwiML we reply with decides
 * what happens to the call next.
 *
 * `<Connect><Stream>` hands the live call audio to our WebSocket endpoint
 * over `wss://`, which is exactly what Phase 1 needs (capture + transcribe).
 * It also keeps the call open so a later phase can talk back to the caller
 * over the same stream.
 */
export function handleIncomingCall(_request: Request, response: Response): void {
  const twiml = new VoiceResponse();

  twiml.connect().stream({ url: getMediaStreamUrl() });

  response.type('text/xml').send(twiml.toString());
}
