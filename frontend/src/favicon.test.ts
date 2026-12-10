import { describe, expect, it } from 'vitest'
import { faviconHref } from './favicon'

describe('faviconHref', () => {
  it('svg em data URL, com o fundo e o destaque do tema', () => {
    const href = faviconHref({ bg: '#121314', accent: '#1954b3' })
    expect(href.startsWith('data:image/svg+xml,')).toBe(true)
    const svg = decodeURIComponent(href.slice('data:image/svg+xml,'.length))
    expect(svg).toContain('fill="#121314"')
    expect(svg).toContain('stroke="#1954b3"')
    expect(svg).toContain('fill="#1954b3"')
  })
})
