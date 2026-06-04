# Homigo Backend

Minimal Express backend built with TypeScript.

## Scripts

- `npm run dev` - Start the development server with TypeScript watch mode.
- `npm run build` - Compile TypeScript to `dist/`.
- `npm start` - Run the compiled server.

## Endpoints

- `GET /health` - Health check endpoint.
- `POST /auth/register` - Create a user with `name`, `email`, and `password`.
- `POST /auth/login` - Log in with `email` and `password`.
- `GET /auth/me` - Fetch the current user with `Authorization: Bearer <token>`.