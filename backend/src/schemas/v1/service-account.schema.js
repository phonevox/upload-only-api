import { z } from 'zod'

const description = z.string().max(500).nullable()
const rootPath = z.string().trim().min(1).regex(/^[\/A-Za-z]/, 'A pasta começa com / ou com uma letra')

export const createServiceAccountSchema = z.object({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/, 'Use letras minúsculas, números e -'),
  root_path: rootPath,
  description: description.optional(),
}).strict()

export const updateServiceAccountSchema = z.object({
  root_path: rootPath,
  description,
}).partial().strict()
