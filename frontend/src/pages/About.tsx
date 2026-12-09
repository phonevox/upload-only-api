import { PageHeader } from '../ui/ui'

const link = 'text-link hover:bg-hover hover:text-hover-ink hover:underline'

export function AboutPage() {
  return (
    <>
      <PageHeader title="sobre" description="Painel do upload-only-api: uploads para o Google Drive e o rotator de backups." />
      <div className="flex max-w-2xl flex-col gap-3 leading-relaxed">
        <p>Feito por Adrian K., com ajuda do Claude.</p>
        <p>
          Visual inspirado no cgit do <a className={link} href="https://git.symlinx.net/daccfiles" target="_blank" rel="noopener">dacctal</a>.
        </p>
      </div>
    </>
  )
}
