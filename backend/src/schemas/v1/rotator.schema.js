import { z } from 'zod'
import cron from 'node-cron'

const driveId = z.string().regex(/^[\w-]{10,}$/, 'ID de pasta do Drive inválido')

export const updateRotatorConfigSchema = z.object({
  schedulerEnabled: z.boolean(),
  cronSchedule: z.string().refine((v) => cron.validate(v), 'Expressão cron inválida'),
  rotatePeriodDays: z.number().int().min(1),
  keepLastFile: z.boolean(),
  clientsFolderId: driveId.nullable(), // opcional: sem ela, a rotação roda só nas outras pastas
  configurationFolderName: z.string().min(1),
  manualRotate: z.array(z.object({ id: driveId, name: z.string().min(1) }).strict()),
  concurrency: z.number().int().min(1).max(20),
}).partial().strict();

export const listRotatorRunsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
}).strict();
