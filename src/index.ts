import { createApp } from './app.js';

console.log('Starting server...');
console.log(`Number(process.env.PORT): ${Number(process.env.PORT)}`);
const port = Number(process.env.PORT) || 5000;
const app = createApp();

app.listen(port, () => {
  console.log(`Server is running on http://localhost:${port}`);
});