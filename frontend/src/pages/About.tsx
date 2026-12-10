const link = 'link'

// letras "uoe" em blocos; desenhadas aqui, não copiadas de fonte nenhuma
const LOGO = String.raw`
██    ██    ██████    ████████
██    ██  ██      ██  ██
██    ██  ██      ██  ██████
██    ██  ██      ██  ██
  ████      ██████    ████████
`.slice(1, -1)

// o caminho de um backup, do começo ao fim
const FLOW = String.raw`
central ──https──▶ uoe ──▶ google drive
                    │
                    └──▶ rotator apaga o que venceu
`.slice(1, -1)

/** Sobre: página inteira centralizada, com a marca em ASCII. */
export function AboutPage() {
  return (
    <section aria-labelledby="about-title" className="flex min-h-[65vh] flex-col items-center justify-center gap-8 py-10 text-center">
      <h1 id="about-title" className="sr-only">sobre o uoe</h1>
      <pre aria-hidden="true" className="text-[clamp(7px,2.2vw,14px)] leading-[1.15] font-bold text-link">{LOGO}</pre>

      <p className="max-w-prose text-sm text-muted">backups das centrais, guardados no drive e rotacionados</p>

      <pre aria-label="Uma central manda o backup por https para o uoe, que guarda no Google Drive; o rotator apaga o que venceu." className="max-w-full overflow-x-auto bg-surface px-5 py-4 text-left text-[clamp(9px,1.6vw,13px)] text-ink">
        {FLOW}
      </pre>

      <div className="flex flex-col gap-1 text-sm">
        <p>feito por <b>Adrian K.</b>, com ajuda do Claude</p>
        <p className="text-muted">
          visual inspirado no cgit do <a className={link} href="https://git.symlinx.net/daccfiles" target="_blank" rel="noopener">dacctal</a>
        </p>
      </div>
    </section>
  )
}
