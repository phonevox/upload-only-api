// Mesmo teste do backend (schemas/v1/no-secrets.js): token do UOE ou JWT não vai em texto livre.
const SECRET = /uoe_(svc|prv|ses)_[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/
export const NO_SECRET_MESSAGE = 'Sem colar o token aqui, safado.'
export const hasSecret = (text: string) => SECRET.test(text)
