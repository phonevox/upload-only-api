import { z } from 'zod'
import { noSecret } from './no-secrets.js'

const name = z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/, 'Use letras minúsculas, números e -')
const description = noSecret(z.string().max(500)).nullable()

export const createProvisioningKeySchema = z.object({ name, description: description.optional() }).strict()
// o token não muda ao editar; para trocar, crie outra chave e apague esta
export const updateProvisioningKeySchema = z.object({ name: name.optional(), description: description.optional() }).strict()
