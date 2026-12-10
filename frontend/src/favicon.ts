// Ícone da aba: um quadrado com o fundo do tema, uma barra "/" grossa (a de "uoe/painel") e um
// cursor de terminal ao lado, as duas na cor de destaque. Acompanha o preset de cada um.
export function faviconHref({ bg, accent }: { bg: string; accent: string }): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">`
    + `<rect width="32" height="32" fill="${bg}"/>`
    + `<path d="M18 5 L9 27" stroke="${accent}" stroke-width="5" stroke-linecap="square"/>`
    + `<rect x="19" y="22" width="8" height="5" fill="${accent}"/>`
    + `</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/** Troca o ícone da aba (o <link rel="icon"> do index.html). */
export function setFavicon(colors: { bg: string; accent: string }) {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (link) link.href = faviconHref(colors)
}
