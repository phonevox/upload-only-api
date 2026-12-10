// rosa de Joan G. Stark ("jgs"), via asciiart.eu: a assinatura dela fica na arte.
// a flor e o caule ficam em cores diferentes, na mesma grade de colunas
const BLOOM = `         .-""--.,
       /\` \\.-.{/ \\
      /  .' ; '.  \\
      | /       \\ |
      |/         \\|
      T      :    Y
      |      :    ;
      |      :    |
|\\.   \\     :     /
| \\'.  '.  .    .'`

const STEM = `| |  \\   \`"T=T"\`
| /   \\    | |
|\` :   |   | |
\\   :  |   | |    _
 |   .  \\  | |  /\` \`-._
 |   :   | | | |   .'  /'.
 \\   .   | | | |  .   |   \`\\
 |       | | | |      /     |
 |   '    \\| | | :   /'-.   |
  \\   '   || |/  ;   |   \\  /
  |   :   ;| ||  .   |   '-'
  \\   :   || |/ ;    /
   |   '  ;| |  '   |
    \\  :  || | '   /
     \`\\ ' \\| ;'   /
   jgs \`\\' | |  /\`
         \`\\| |/\`
           | |
           | |
           | |
           |/`

/** Sobre: uma rosa no meio da tela e a dedicatória lá embaixo. */
export function AboutPage() {
  return (
    <section aria-labelledby="about-title" className="flex min-h-[calc(100dvh-14rem)] flex-col items-center">
      <h1 id="about-title" className="sr-only">sobre</h1>

      <div className="flex flex-1 items-center justify-center py-8">
        <pre role="img" aria-label="Uma rosa desenhada com caracteres, por Joan G. Stark." className="text-left text-[clamp(7px,2.1vw,14px)] leading-[1.15] font-bold">
          <span className="text-danger">{BLOOM}</span>
          {'\n'}
          <span className="text-success">{STEM}</span>
        </pre>
      </div>

      <footer className="flex flex-col items-center gap-1 pb-6 text-center text-sm text-muted">
        <p>
          feito por <a className="link" href="https://github.com/adriankubinyete" target="_blank" rel="noopener">adrian</a>, com uma mão do claude
        </p>
        <p>
          visual inspirado no cgit do <a className="link" href="https://git.symlinx.net/daccfiles" target="_blank" rel="noopener">dacctal</a> · rosa por joan g. stark
        </p>
      </footer>
    </section>
  )
}
