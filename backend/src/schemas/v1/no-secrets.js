import { z } from 'zod'

// tokens do UOE (central, chave, sessão do painel) e JWT de login: nunca em texto livre,
// que qualquer um com acesso ao painel lê. Pega o formato, não a palavra "token".
const SECRET = /uoe_(svc|prv|ses)_[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/
export const NO_SECRET_MESSAGE = 'Sem colar o token aqui, safado.'

export const hasSecret = (text) => typeof text === 'string' && SECRET.test(text)
/** Texto livre sem token. */
export const noSecret = (schema) => schema.refine((v) => !hasSecret(v), NO_SECRET_MESSAGE)
