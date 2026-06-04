import { createApp } from './app.js';

const port = Number(process.env.PORT) || 5100;
const app = createApp();

app.listen(port, () => {
  console.log(`Server is running on http://localhost:${port}`);
});