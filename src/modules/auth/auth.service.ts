import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import type { AuthSession, AuthUser, PublicUser } from './auth.types.js';

type RegisterInput = {
  name: string;
  email: string;
  password: string;
};

type LoginInput = {
  email: string;
  password: string;
};

const usersByEmail = new Map<string, AuthUser>();
const usersById = new Map<string, AuthUser>();
const sessionsByToken = new Map<string, AuthSession>();

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function hashPassword(password: string, salt: string) {
  return scryptSync(password, salt, 64).toString('hex');
}

function toPublicUser(user: AuthUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

export function registerUser(input: RegisterInput) {
  const email = normalizeEmail(input.email);

  if (usersByEmail.has(email)) {
    throw new Error('Email is already registered');
  }

  const salt = randomBytes(16).toString('hex');
  const user: AuthUser = {
    id: randomUUID(),
    name: input.name.trim(),
    email,
    passwordHash: hashPassword(input.password, salt),
    passwordSalt: salt,
    createdAt: new Date().toISOString(),
  };

  usersByEmail.set(email, user);
  usersById.set(user.id, user);

  return toPublicUser(user);
}

export function loginUser(input: LoginInput) {
  const email = normalizeEmail(input.email);
  const user = usersByEmail.get(email);

  if (!user) {
    throw new Error('Invalid email or password');
  }

  const attemptedHash = hashPassword(input.password, user.passwordSalt);
  const storedHash = Buffer.from(user.passwordHash, 'hex');
  const candidateHash = Buffer.from(attemptedHash, 'hex');

  if (storedHash.length !== candidateHash.length || !timingSafeEqual(storedHash, candidateHash)) {
    throw new Error('Invalid email or password');
  }

  const session: AuthSession = {
    token: randomUUID(),
    userId: user.id,
    createdAt: new Date().toISOString(),
  };

  sessionsByToken.set(session.token, session);

  return {
    token: session.token,
    user: toPublicUser(user),
  };
}

export function getUserByToken(token: string) {
  const session = sessionsByToken.get(token);

  if (!session) {
    return undefined;
  }

  const user = usersById.get(session.userId);

  if (!user) {
    return undefined;
  }

  return toPublicUser(user);
}