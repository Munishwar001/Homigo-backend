import { createServer } from 'node:http';
import { createApp } from './app.js';
import { attachMediaStreamGateway } from './modules/voice/media-stream.gateway.js';

const port = Number(process.env.PORT) || 5100;
const app = createApp();

// A plain http.Server is required so the WebSocket gateway can hook into
// its `upgrade` event — Twilio's media stream and the Express HTTP API
// then share the same port.
const server = createServer(app);
attachMediaStreamGateway(server);

server.listen(port, () => {
  console.log(`Server is running on http://localhost:${port}`);
});
