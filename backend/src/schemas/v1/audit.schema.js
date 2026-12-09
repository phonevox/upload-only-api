import { z } from 'zod'

const iso = z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Data inválida (use ISO 8601)')

export const listAuditSchema = z.object({
  category: z.enum(['users', 'auth', 'services', 'retention', 'rotator', 'upload']).optional(),
  actor: z.string().trim().min(1).max(100).optional(),
  ok: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  from: iso.optional(),
  to: iso.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.coerce.number().int().min(1).optional(),
}).strict()
