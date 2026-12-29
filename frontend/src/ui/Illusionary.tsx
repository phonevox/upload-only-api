import { useEffect, useState } from 'react'

const between = (min: number, max: number) => min + Math.random() * (max - min)

/** Texto parado em que, ao acaso, uma letra acende por 50 a 250 ms. As cores vêm da classe (`.lit` é a letra acesa). */
export function Illusionary({ text, className }: { text: string; className: string }) {
  const [lit, setLit] = useState(-1)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer: ReturnType<typeof setTimeout>
    const off = () => { setLit(-1); timer = setTimeout(on, between(300, 2500)) }
    const on = () => { setLit(Math.floor(Math.random() * text.length)); timer = setTimeout(off, between(50, 250)) }
    timer = setTimeout(on, between(300, 2500))
    return () => clearTimeout(timer)
  }, [text])
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">{[...text].map((ch, i) => <span key={i} className={i === lit ? 'lit' : undefined}>{ch}</span>)}</span>
    </span>
  )
}
