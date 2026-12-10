import { z } from 'zod'

export const createProvisioningKeySchema = z.object({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/, 'Use letras minúsculas, números e -'),
  description: z.string().max(500).nullable().optional(),
}).strict()
