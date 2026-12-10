const link = 'link'

// rosa desenhada aqui (não copiada de ninguém): a flor e o caule ficam em cores diferentes,
// mas na mesma grade de colunas, para o caule cair certinho embaixo da flor
const BLOOM = String.raw`
            _.-~~~~~-._
         .-~   .--.    ~-.
       .'   .-'  _ '-.    '.
      /    /   .' '.  \     \
     |    |   ( (@) )  |     |
     |     \   '._.'  /      |
      \     '-._____.'      /
       '.   ~-._____.-~   .'
         '-._          _.-'
             ~--.__.--~
`.slice(1, -1)

const STEM = String.raw`
                 ||
          __     ||
         (  '-.  ||
          '-._ '.||
              '-.||    _
                 ||  .' )
                 ||.-'.'
                 ||_.-'
                 ||
                _||_
`.slice(1, -1)

/** Sobre: só uma rosa, no meio da tela, e a dedicatória lá embaixo. */
export function AboutPage() {
  return (
    <section aria-labelledby="about-title" className="flex min-h-[calc(100dvh-14rem)] flex-col items-center">
      <h1 id="about-title" className="sr-only">sobre</h1>

      <div className="flex flex-1 items-center justify-center py-8">
        <pre role="img" aria-label="Uma rosa vermelha desenhada com caracteres." className="text-left text-[clamp(8px,2.4vw,15px)] leading-[1.15] font-bold">
          <span className="text-danger">{BLOOM}</span>
          {'\n'}
          <span className="text-success">{STEM}</span>
        </pre>
      </div>

      <footer className="flex flex-col items-center gap-1 pb-6 text-center text-sm text-muted">
        <p>feito com carinho pelo <b className="text-ink">Adrian</b>, com uma mãozinha do Claude.</p>
        <p>
          o visual é uma homenagem ao cgit do <a className={link} href="https://git.symlinx.net/daccfiles" target="_blank" rel="noopener">dacctal</a>, valeu!
        </p>
      </footer>
    </section>
  )
}
