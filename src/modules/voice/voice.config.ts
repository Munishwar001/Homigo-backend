// Centralised, lazily-validated access to the env vars the voice pipeline
// needs. Reading throws only when a value is actually required, so the rest
// of the app keeps working if these are unset (e.g. while developing auth).

function requireEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

export function getPublicHostname(): string {
  return requireEnv('PUBLIC_HOSTNAME');
}

export function getMediaStreamUrl(): string {
  return `wss://${getPublicHostname()}/media-stream`;
}

export function getOpenAIApiKey(): string {
  return requireEnv('OPENAI_API_KEY');
}

export function getOpenAIRealtimeModel(): string {
  return process.env['OPENAI_REALTIME_MODEL'] ?? 'gpt-4o-realtime-preview-2024-12-17';
}

export function getOpenAITranscriptionModel(): string {
  return process.env['OPENAI_TRANSCRIPTION_MODEL'] ?? 'whisper-1';
}

export function getTwilioAuthToken(): string {
  return requireEnv('TWILIO_AUTH_TOKEN');
}
