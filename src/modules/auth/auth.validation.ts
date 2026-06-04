import { z } from 'zod';

const trimmedString = z.string().trim();

export const registerSchema = z.object({
  name: trimmedString.min(1, 'name is required'),
  email: z.string().trim().email('email must be valid'),
  password: z.string().min(6, 'password must be at least 6 characters'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('email must be valid'),
  password: z.string().min(1, 'password is required'),
});