import { z } from 'zod'

// webhook do Discord: só https e só o endereço de webhook (ninguém aponta o resumo para outro lugar)
const webhook = z.string().trim().regex(/^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\d+\/[\w-]+$/, 'Use o endereço de webhook do Discord (https://discord.com/api/webhooks/...)')

export const updateAlertConfigSchema = z.object({
  discordEnabled: z.boolean(),
  webhookUrl: webhook.nullable(), // null apaga
  staleEnabled: z.boolean(),
  multiIpEnabled: z.boolean(),
  staleHours: z.number().int().min(1).max(720),
  ipWindowDays: z.number().int().min(1).max(90),
  sendTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use o formato HH:MM'),
}).partial().strict()
