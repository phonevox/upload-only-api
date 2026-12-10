import { z } from 'zod'
import { PERMISSIONS } from '../../services/v1/permissions/index.js'
import { noSecret } from './no-secrets.js'

// nota livre do painel: vazio vira null; token colado é recusado
const description = noSecret(z.string().trim().max(500)).nullable().transform((v) => v || null)

export const registerUserSchema = z.object({
  username: z.string().min(1, 'User name is required').regex(/^[a-zA-Z0-9_-]+$/, 'Username can only contain letters, numbers, underscores, and hyphens'),
  email: z.email('Invalid email address').optional(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(['user', 'admin', 'superadmin']).optional().default('user'),
  permissions: z.array(z.enum(PERMISSIONS)).optional(),
  root_path: z.string().regex(/^\/?([a-zA-Z0-9_\-\/]+)$/, 'Invalid path format').optional(),
  description: description.optional(),
}).strict();

export const loginUserSchema = z.object({
  username: z.string().min(1, 'User name is required'),
  password: z.string()
}).strict();

export const updateUserSchema = z.object({
  username: z.string().min(1, 'User name is required'),
  email: z.string().email('Invalid email address').optional(),
  password: z.string().min(6, 'Password must be at least 6 characters').optional(),
  role: z.enum(['user', 'admin', 'superadmin']).optional(),
  permissions: z.array(z.enum(PERMISSIONS)).optional(),
  root_path: z.string().regex(/^\/?([a-zA-Z0-9_\-\/]+)$/, 'Invalid path format').optional(),
  description: description.optional(),
}).strict();

export const deleteUserSchema = z.object({
  username: z.string().min(1, 'User name is required')
}).strict();

// Aparência do painel por usuário (tabela UserPreference). Formato v1; ver docs do painel.
export const APPEARANCE_TOKENS = ['bg', 'surface', 'surface-2', 'row-hover', 'nav', 'line', 'ink', 'muted', 'accent', 'accent-ink', 'hover', 'hover-ink', 'link', 'danger', 'success', 'warning', 'warning-ink'];

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a color in the #rrggbb format').transform((s) => s.toLowerCase());
const tokenMap = z.object(Object.fromEntries(APPEARANCE_TOKENS.map((t) => [t, hex.optional()]))).strict();

export const appearanceSchema = z.object({
  v: z.literal(1),
  mode: z.enum(['system', 'dark', 'light']),
  preset: z.string().regex(/^[a-z0-9-]{1,32}$/, 'Invalid preset id'),
  base: z.object({ bgDark: hex, bgLight: hex, c30: hex, c10: hex }).strict(),
  font: z.enum(['jetbrains-mono', 'ibm-plex-mono', 'space-mono']),
  advanced: z.object({ dark: tokenMap.optional(), light: tokenMap.optional() }).strict().optional(),
}).strict();
