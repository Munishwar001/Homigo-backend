import { Router, type NextFunction, type Request, type Response } from 'express';
import twilio from 'twilio';
import { handleIncomingCall } from './voice.controller.js';
import { getTwilioAuthToken } from './voice.config.js';

export const voiceRouter = Router();

function passThrough(_request: Request, _response: Response, next: NextFunction): void {
  next();
}

// Twilio signs every webhook request with X-Twilio-Signature; this verifies
// it against the configured auth token so random POSTs can't trigger TwiML.
// Skipped outside production so local/ngrok testing doesn't need the token set.
const validateTwilioRequest =
  process.env['NODE_ENV'] === 'production' ? twilio.webhook(getTwilioAuthToken()) : passThrough;

voiceRouter.post('/incoming-call', validateTwilioRequest, handleIncomingCall);
