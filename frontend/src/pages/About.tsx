import { version } from '../../package.json'

// rosa de Susie Oviatt (via asciiart.eu); a arte fica intacta, a cor vem da regra abaixo
const ROSE = `                   .,,.
            .,v%;mmmmmmmm;%%vv,.
         ,vvv%;mmmvv;vvvmmm;%vvvv,    .,,.
  ,, ,vvvnnv%;mmmvv;%%;vvmmm;%vvvv%;mmmmmmm,
,mmmmmm;%%vv%;mmmvv;%%;vvmmm;%v%;mmmmmmmmmmm
mmmmmmmmmmm;%%;mmmvv%;vvmmm;%mmmmmmmmmmmmmm'
\`mmmmmmmmmmmmmm%;mmv;vmmm;mmmmmmm;%vvvvvv'
    \`%%%%%;mmmmmmmm;v%v;mmmmmm;%vvvnnvv'
     vvvvvv%%%%;mmmm%;mmmmmm;%vvvnnnnvv
     \`vvnnnnvvv%%%;m;mmmmm;%vvnnmmnnvv'
      vvnmmnnnnvvv%%mmmm;%vvnnmmmnnnvv
      \`vvnmmmnnvvv%mmm;%vvnnmmmmnnnvv'
       \`vvnmmmmvv%mmm;%vvnnmmmmnnnvv'
        \`vvnmmmvv%mm;%vvvnnmmmnnvvv'
          \`vvnmmvv%m;%vvvvnmnvvvv'
           .;;vvvvvm;%vvvvvvvv'
        .;;;;;;;;;;;;;;;;;;;;,
       ;;;;;;';;;;;;;;;;;'\`;;;;;,
      .;;;'    \`;;;;;;;;'   \`;;;;;.
     .;;'        \`;;;;;'      \`;;;;
     ;'           :\`;;'         ;;'
     ;            : ;'    ,    ,'             .
      \`           :'.:   .;;,.        .,;;;;;;'
                  ::::   ;;,;;;,     ;;;,;;;;'
                  ;;;;   \`;;;,;;    .,';;;;'
                  ;;;;      \`';; ,;;'
                ,;;;;;         .;',.
                  \`;;;;       .;'  ';,.
                   \`;;;.     .;'   ,;;,;;,.
                    ;;;;    .;'    \`;;;;,;;;
                    ;;;;   .;'       \`;;,;;'
                    \`;;;,;;'           \`;'
                     ;;;;
                     ;;;;.
                     \`;;;;;,.
                      ;;;;'
                      ;;;;
                      ;;;;`.split('\n')

/**
 * Flor: linhas 0 a 14, e o resto da linha 15 a partir da coluna 14.
 * Sépalas, folhas e caule: o `.;;` do começo da linha 15 e tudo da linha 16 em diante.
 */
const isBloom = (line: number, col: number) => line < 15 || (line === 15 && col >= 14)

// tons a partir das cores do tema (acompanham a aparência de cada um)
const mixWith = (base: string, other: string, pct: number) => `color-mix(in oklab, var(${base}) ${pct}%, ${other})`
const TONES = {
  // o vermelho do tema é o mais vivo; os outros só escurecem (clarear com branco deixava lavado)
  light: 'var(--color-danger)', // v: o vermelho vivo
  petal: mixWith('--color-danger', 'black', 82), // m: a pétala, um pouco mais fechada
  deep: mixWith('--color-danger', 'black', 58), // n: dobra funda
  shadow: mixWith('--color-danger', 'var(--color-bg)', 50), // % e ;: sombra entre pétalas
  rim: mixWith('--color-danger', 'var(--color-ink)', 75), // . , ' `: borda, só um toque mais clara
  leaf: 'var(--color-success)', // ;: folha
  stem: mixWith('--color-success', 'black', 65), // :: caule
  tip: mixWith('--color-success', 'var(--color-ink)', 60), // . , ' `: ponta
} as const
type Tone = keyof typeof TONES

/** O tom de cada caractere: na flor, pelo tipo de traço; na folhagem, folha, caule ou ponta. */
function toneOf(line: number, col: number, ch: string): Tone {
  if (isBloom(line, col)) return ch === 'm' ? 'petal' : ch === 'v' ? 'light' : ch === 'n' ? 'deep' : ch === '%' || ch === ';' ? 'shadow' : 'rim'
  return ch === ';' ? 'leaf' : ch === ':' ? 'stem' : 'tip'
}

/** Uma linha em trechos do mesmo tom (espaço segue o tom anterior: não muda nada na tela). */
function RoseLine({ text, line }: { text: string; line: number }) {
  const runs: { tone: Tone; text: string }[] = []
  for (let col = 0; col < text.length; col++) {
    const ch = text[col]
    const tone = ch === ' ' && runs.length ? runs[runs.length - 1].tone : toneOf(line, col, ch)
    const last = runs[runs.length - 1]
    if (last && last.tone === tone) last.text += ch
    else runs.push({ tone, text: ch })
  }
  return (
    <>
      {runs.map((r, i) => <span key={i} style={{ color: TONES[r.tone] }}>{r.text}</span>)}
      {'\n'}
    </>
  )
}

/** Sobre: a dedicatória em cima, a rosa no meio da tela e o crédito dela embaixo. */
export function AboutPage() {
  return (
    <section aria-labelledby="about-title" className="flex min-h-[calc(100dvh-14rem)] flex-col items-center">
      <h1 id="about-title" className="sr-only">sobre</h1>

      <header className="flex flex-col items-center gap-1 pt-2 text-center text-sm text-muted">
        <p>
          feito por <a className="link" href="https://github.com/adriankubinyete" target="_blank" rel="noopener">adrian</a>, com uma mão do claude
        </p>
        <p>
          visual inspirado no cgit do <a className="link" href="https://git.symlinx.net/" target="_blank" rel="noopener">dacctal</a>
        </p>
      </header>

      <div className="flex flex-1 items-center justify-center py-8">
        <pre role="img" aria-label="Uma rosa vermelha com folhas, desenhada com caracteres por Susie Oviatt." className="text-left text-[clamp(6px,1.9vw,13px)] leading-[1.15] font-bold">
          {ROSE.map((text, i) => <RoseLine key={i} text={text} line={i} />)}
        </pre>
      </div>

      <footer className="pb-6 text-center text-xs text-muted">
        <p>rosa por <a className="link" href="https://www.asciiart.eu/art/ea502c33c41faf92" target="_blank" rel="noopener">susie oviatt</a></p>
        <p>v{version}</p>
      </footer>
    </section>
  )
}
