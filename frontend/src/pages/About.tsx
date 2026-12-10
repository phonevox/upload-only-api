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
 * Flor (vermelho): linhas 0 a 14, e o resto da linha 15 a partir da coluna 14.
 * Sépalas, folhas e caule (verde): o `.;;` do começo da linha 15 e tudo da linha 16 em diante.
 */
const isBloom = (line: number, col: number) => line < 15 || (line === 15 && col >= 14)

/** Uma linha em dois trechos no máximo (flor e verde), sem um <span> por caractere. */
function RoseLine({ text, line }: { text: string; line: number }) {
  const cut = line < 15 ? text.length : line === 15 ? 14 : 0
  return (
    <>
      {cut < text.length && cut > 0 ? (
        <><span className="text-success">{text.slice(0, cut)}</span><span className="text-danger">{text.slice(cut)}</span></>
      ) : (
        <span className={isBloom(line, 0) ? 'text-danger' : 'text-success'}>{text}</span>
      )}
      {'\n'}
    </>
  )
}

/** Sobre: uma rosa no meio da tela e a dedicatória lá embaixo. */
export function AboutPage() {
  return (
    <section aria-labelledby="about-title" className="flex min-h-[calc(100dvh-14rem)] flex-col items-center">
      <h1 id="about-title" className="sr-only">sobre</h1>

      <div className="flex flex-1 items-center justify-center py-8">
        <pre role="img" aria-label="Uma rosa vermelha com folhas, desenhada com caracteres por Susie Oviatt." className="text-left text-[clamp(6px,1.9vw,13px)] leading-[1.15] font-bold">
          {ROSE.map((text, i) => <RoseLine key={i} text={text} line={i} />)}
        </pre>
      </div>

      <footer className="flex flex-col items-center gap-1 pb-6 text-center text-sm text-muted">
        <p>
          feito por <a className="link" href="https://github.com/adriankubinyete" target="_blank" rel="noopener">adrian</a>, com uma mão do claude
        </p>
        <p>
          visual inspirado no cgit do <a className="link" href="https://git.symlinx.net/" target="_blank" rel="noopener">dacctal</a> · rosa por susie oviatt
        </p>
      </footer>
    </section>
  )
}
