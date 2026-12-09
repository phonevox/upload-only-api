import { classifyFolder } from './rotation.js';

const CATEGORY_META = {
  anchored: {
    label: '🔒 Ancorados',
    color: 0xed4245,
    description:
      'Os seguintes arquivos não foram rotacionados pois são os últimos arquivos salvos.\nÉ possivel que esteja ocorrendo algum problema para gerar backup nesses clientes.',
  },
  excess: {
    label: '📈 Acima do Esperado',
    color: 0xfaa61a,
    description:
      'Mais arquivos do que o esperado - a rotação de arquivos pode não estar removendo os antigos corretamente.',
  },
  starting: {
    label: '⏳ Abaixo do Esperado',
    color: 0xfee75c,
    description:
      'Menos arquivos do que o esperado - pode estar em fase de preenchimento ou com falha na geração de backups.',
  },
  healthy: {
    label: '✅ Saudável',
    color: 0x57f287,
    description: 'Quantidade de arquivos dentro do esperado.',
  },
};

/** Problemas mais críticos primeiro. "healthy" não gera embed: não exige ação. */
const REPORTED_CATEGORIES = ['anchored', 'excess', 'starting'];

/** Linha de uma pasta, adaptada à categoria (não repete "/esperado" quando é óbvio). */
export function formatLine(s, category) {
  let base;
  if (category === 'anchored') {
    base = `\n*\`🔒 ${s.anchoredFileName ?? 'anchoredFileNameMissing'}\`*`;
  } else if (category === 'healthy') {
    base = `${s.active}`;
  } else {
    base = `\`(${s.active}/${s.expectedCount})\``;
  }

  let line = `- **${s.rotableName}**${base}`;
  if (s.expired > 0) line += ` \`⟳${s.expired}\``;
  if (s.anchored) line += '\n';
  return line;
}

/** Quebra linhas em blocos que caibam na descrição de um embed (limite do Discord: 4096). */
export function chunkLines(lines, maxLen = 3500) {
  const chunks = [];
  let current = '';
  for (const line of lines) {
    if (current && (current + line + '\n').length > maxLen) {
      chunks.push(current.trimEnd());
      current = '';
    }
    current += line + '\n';
  }
  if (current.trim()) chunks.push(current.trimEnd());
  return chunks;
}

/** Relatório de saúde: um ou mais embeds por categoria com problema. */
export function buildHealthEmbeds(summaries, now) {
  const timestamp = now.toISOString();
  const lines = { anchored: [], excess: [], starting: [], healthy: [] };
  for (const s of summaries) {
    const category = classifyFolder(s);
    lines[category].push(formatLine(s, category));
  }

  const embeds = [];
  for (const key of REPORTED_CATEGORIES) {
    const categoryLines = lines[key];
    if (categoryLines.length === 0) continue;

    const meta = CATEGORY_META[key];
    const chunks = chunkLines(categoryLines);
    chunks.forEach((chunk, i) => {
      const embed = {
        title: `${meta.label} (${categoryLines.length})`,
        color: meta.color,
        description: i === 0 ? `${meta.description}\n\n${chunk}` : chunk,
        timestamp,
      };
      // "Parte X/Y" só quando a categoria precisou ser dividida
      if (chunks.length > 1) embed.footer = { text: `Parte ${i + 1}/${chunks.length}` };
      embeds.push(embed);
    });
  }
  return embeds;
}

/** Aviso de início de execução ("ROs encontrados"). */
export function buildStartEmbed({ serviceName, targetCount, dryRun, runId, now }) {
  const found = targetCount > 0 ? `\`${targetCount}\`` : 'nenhuma!?';
  return {
    title: `ℹ️ ${serviceName}: Executando...${dryRun ? ' (dry-run: nada será apagado)' : ''}`,
    description: `=> ROs encontrados: ${found}\n-# *execução ${runId}*`,
    color: 0x2b7fff,
    timestamp: now.toISOString(),
  };
}

/** Falhas durante a execução (listagem ou exclusão). */
export function buildFailureEmbed({ serviceName, failures, runId, now }) {
  const MAX = 15;
  const shown = failures.slice(0, MAX).map((f) => `- **${f.stage}** \`${f.target}\`: ${f.message.slice(0, 200)}`);
  if (failures.length > MAX) shown.push(`- ... e mais ${failures.length - MAX}`);
  return {
    title: `⚠️ ${serviceName}: ${failures.length} falha(s)`,
    description: `${shown.join('\n')}\n-# *execução ${runId}*`,
    color: 0xfb2c36,
    timestamp: now.toISOString(),
  };
}

/** Erro que abortou a execução inteira (ex.: credencial expirada, pasta de clientes inacessível). */
export function buildFatalEmbed({ serviceName, message, runId, now }) {
  return {
    title: `❌ ${serviceName}: execução abortada`,
    description: `\`\`\`${message.slice(0, 1500)}\`\`\`\n-# *execução ${runId}*`,
    color: 0xfb2c36,
    timestamp: now.toISOString(),
  };
}
