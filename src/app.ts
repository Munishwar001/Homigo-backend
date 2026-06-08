import express from 'express';
import { authRouter } from './modules/auth/auth.routes.js';
import { voiceRouter } from './modules/voice/voice.routes.js';

export function createApp() {
  const app = express();

  app.use(express.json());
  // Twilio posts voice webhooks as application/x-www-form-urlencoded.
  app.use(express.urlencoded({ extended: false }));

  app.get('/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  app.use('/auth', authRouter);
  app.use('/voice', voiceRouter);

  return app;
}