import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { prisma } from '../../lib/prisma.js';
import type { PublicUser } from './auth.types.js';

type RegisterInput = {
  name: string;
  email: string;
  password: string;
};

type LoginInput = {
  email: string;
  password: string;
};

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function hashPassword(password: string, salt: string) {
  return scryptSync(password, salt, 64).toString('hex');
}

function toPublicUser(user: { id: string; name: string; email: string; createdAt: Date }): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function registerUser(input: RegisterInput) {
  const email = normalizeEmail(input.email);

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new Error('Email is already registered');
  }

  const salt = randomBytes(16).toString('hex');
  const user = await prisma.user.create({
    data: {
      id: randomUUID(),
      name: input.name.trim(),
      email,
      passwordHash: hashPassword(input.password, salt),
      passwordSalt: salt,
    },
  });

  return toPublicUser(user);
}

export async function loginUser(input: LoginInput) {
  const email = normalizeEmail(input.email);
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    throw new Error('Invalid email or password');
  }

  const attemptedHash = hashPassword(input.password, user.passwordSalt);
  const storedHash = Buffer.from(user.passwordHash, 'hex');
  const candidateHash = Buffer.from(attemptedHash, 'hex');

  if (storedHash.length !== candidateHash.length || !timingSafeEqual(storedHash, candidateHash)) {
    throw new Error('Invalid email or password');
  }

  const session = await prisma.session.create({
    data: {
      token: randomUUID(),
      userId: user.id,
    },
  });

  return {
    token: session.token,
    user: toPublicUser(user),
  };
}

export async function getUserByToken(token: string) {
  const session = await prisma.session.findUnique({
    where: { token },
    include: { user: true },
  });

  if (!session) {
    return undefined;
  }

  return toPublicUser(session.user);
}
