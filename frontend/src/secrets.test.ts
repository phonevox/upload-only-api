import { describe, expect, it } from 'vitest'
import { hasSecret } from './secrets'

describe('hasSecret', () => {
  it('acha token do UOE e JWT no meio do texto', () => {
    expect(hasSecret('convertida // uoe_svc_PZgiClv2gL6xi-hqm9644RNH2pHKYlzuQQFRGNQzL-s')).toBe(true)
    expect(hasSecret('eyJhbGciOiJIUzI1NiJ9.eyJ1c2VybmFtZSI6ImFuYSJ9.c2lnbmF0dXJl')).toBe(true)
  })
  it('texto comum passa', () => {
    expect(hasSecret('token trocado em 09/12')).toBe(false)
    expect(hasSecret('uoe_svc_ curto')).toBe(false)
  })
})
