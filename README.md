# Homigo Backend

Minimal Express backend built with TypeScript.

## Environment

- Copy `.env.example` to `.env` before running the app.
- Set `DATABASE_URL` to your PostgreSQL connection string.
- `PORT` is optional and defaults to `5100`.

## Scripts

- `npm run dev` - Start the development server with TypeScript watch mode.
- `npm run build` - Compile TypeScript to `dist/`.
- `npm start` - Run the compiled server.

## Endpoints

- `GET /health` - Health check endpoint.
- `POST /auth/register` - Create a user with `name`, `email`, and `password`.
- `POST /auth/login` - Log in with `email` and `password`.
- `GET /auth/me` - Fetch the current user with `Authorization: Bearer <token>`.