import { sleep } from './util.js';

/**
 * Notificações nunca devem derrubar a rotação: sendEmbeds não lança exceção.
 * Sem webhook configurado, só loga e ignora.
 */
export class DiscordWebhookNotifier {
  /** pauseMs: pausa entre mensagens para não bater no rate limit do Discord. */
  constructor(webhookUrl, log, pauseMs = 500) {
    this.webhookUrl = webhookUrl;
    this.log = log;
    this.pauseMs = pauseMs;
  }

  /** file (opcional): { name, content }, vai junto da primeira mensagem. */
  async sendEmbeds(embeds, file) {
    if (!this.webhookUrl) {
      this.log.warn({}, 'ROTATOR_DISCORD_WEBHOOK_URL não configurada; notificação ignorada');
      return;
    }
    for (let i = 0; i < embeds.length; i++) {
      try {
        await this.post(embeds[i], i === 0 ? file : undefined);
      } catch (err) {
        this.log.error({ err: String(err) }, 'falha ao enviar notificação ao Discord');
        return;
      }
      if (i < embeds.length - 1) await sleep(this.pauseMs);
    }
  }

  async post(embed, file) {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(this.webhookUrl, this.request(embed, file));
      if (res.ok) return;

      const body = await res.text();
      if (res.status === 429 && attempt < 3) {
        let waitMs = 2000;
        try {
          waitMs = Math.min(10_000, Number(JSON.parse(body).retry_after) * 1000 || waitMs);
        } catch {
          /* usa o padrão */
        }
        await sleep(waitMs);
        continue;
      }
      throw new Error(`Discord webhook retornou ${res.status}: ${body.slice(0, 300)}`);
    }
  }

  request(embed, file) {
    const signal = AbortSignal.timeout(15_000);
    if (!file) {
      return {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ embeds: [embed] }),
        signal,
      };
    }
    const form = new FormData();
    form.append('payload_json', JSON.stringify({ embeds: [embed] }));
    form.append('files[0]', new Blob([file.content], { type: 'application/json' }), file.name);
    return { method: 'POST', body: form, signal };
  }
}
