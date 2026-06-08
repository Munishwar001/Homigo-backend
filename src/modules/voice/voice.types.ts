// Shape of the JSON messages Twilio Media Streams sends over the
// `<Connect><Stream>` WebSocket. Reference:
// https://www.twilio.com/docs/voice/media-streams/websocket-messages

export type TwilioMediaStreamEvent =
  | TwilioConnectedEvent
  | TwilioStartEvent
  | TwilioMediaEvent
  | TwilioMarkEvent
  | TwilioStopEvent;

export type TwilioConnectedEvent = {
  event: 'connected';
  protocol: string;
  version: string;
};

export type TwilioStartEvent = {
  event: 'start';
  sequenceNumber: string;
  streamSid: string;
  start: {
    streamSid: string;
    accountSid: string;
    callSid: string;
    tracks: string[];
    mediaFormat: {
      encoding: string;
      sampleRate: number;
      channels: number;
    };
  };
};

export type TwilioMediaEvent = {
  event: 'media';
  sequenceNumber: string;
  streamSid: string;
  media: {
    track: string;
    chunk: string;
    timestamp: string;
    /** Base64-encoded audio frame, encoded as 8kHz mono G.711 mu-law (~20ms per chunk). */
    payload: string;
  };
};

export type TwilioMarkEvent = {
  event: 'mark';
  sequenceNumber: string;
  streamSid: string;
  mark: {
    name: string;
  };
};

export type TwilioStopEvent = {
  event: 'stop';
  sequenceNumber: string;
  streamSid: string;
  stop: {
    accountSid: string;
    callSid: string;
  };
};

export type TranscriptEvent =
  | { kind: 'partial'; text: string }
  | { kind: 'final'; text: string };
