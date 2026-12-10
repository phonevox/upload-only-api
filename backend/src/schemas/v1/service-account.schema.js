import { z } from 'zod'
import { noSecret } from './no-secrets.js'

const description = noSecret(z.string().max(500)).nullable()
// nome amigável para o painel (o "name" continua sendo a chave); vazio vira null
const displayName = noSecret(z.string().trim().max(100)).nullable().transform((v) => v || null)
// mesma regra do root_path de usuário (user.schema.js): letras, números, _, - e /
const rootPath = z.string().trim().regex(/^\/?([a-zA-Z0-9_\-\/]+)$/, 'Use só letras sem acento, números, _, - e /')

export const createServiceAccountSchema = z.object({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/, 'Use letras minúsculas, números e -'),
  root_path: rootPath,
  description: description.optional(),
  displayName: displayName.optional(),
}).strict()

export const updateServiceAccountSchema = z.object({
  root_path: rootPath,
  description,
  displayName,
}).partial().strict()
