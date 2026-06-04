import type { Request, Response } from 'express';
import { getUserByToken, loginUser, registerUser } from './auth.service.js';
import { loginSchema, registerSchema } from './auth.validation.js';

function getBearerToken(request: Request) {
  const authorization = request.header('authorization');

  if (!authorization) {
    return undefined;
  }

  const [scheme, token] = authorization.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return undefined;
  }

  return token;
}

export async function register(request: Request, response: Response) {
  const parsed = registerSchema.safeParse(request.body);

  if (!parsed.success) {
    return response.status(400).json({
      message: 'Invalid request body',
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  try {
    const user = await registerUser(parsed.data);
    return response.status(201).json({ user });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to register user';
    return response.status(409).json({ message });
  }
}

export async function login(request: Request, response: Response) {
  const parsed = loginSchema.safeParse(request.body);

  if (!parsed.success) {
    return response.status(400).json({
      message: 'Invalid request body',
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  try {
    const result = await loginUser(parsed.data);
    return response.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to log in';
    return response.status(401).json({ message });
  }
}

export async function me(request: Request, response: Response) {
  const token = getBearerToken(request);

  if (!token) {
    return response.status(401).json({ message: 'Missing bearer token' });
  }

  const user = await getUserByToken(token);

  if (!user) {
    return response.status(401).json({ message: 'Invalid or expired session' });
  }

  return response.json({ user });
}
