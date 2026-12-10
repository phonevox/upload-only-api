import { updateAlertConfigSchema } from "../../schemas/v1/alerts.schema.js";
import { computeAlerts, getAlertConfig, publicConfig, sendAlerts, sendPing, updateAlertConfig } from "../../services/v1/alerts/index.js";
import { auditReq, diff } from "../../services/v1/audit/request.js";

const TIMEZONE = () => process.env.ROTATOR_TIMEZONE || "America/Sao_Paulo";

export async function getAlerts(req, res) {
    return res.send(await computeAlerts(new Date()));
}

export async function getAlertSettings(req, res) {
    return res.send(publicConfig(await getAlertConfig()));
}

export async function updateAlertSettings(req, res) {
    const parsed = updateAlertConfigSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).send({ error: parsed.error.format() });
    const before = publicConfig(await getAlertConfig());
    const after = publicConfig(await updateAlertConfig(parsed.data));
    // o webhook em si nunca vai para a auditoria, só se passou a existir ou não
    auditReq(req, 'alerts.update', { details: { changes: diff(before, after) } });
    return res.send(after);
}

/** Manda uma mensagem curta de teste, só para conferir o webhook. */
export async function pingAlerts(req, res) {
    const cfg = await getAlertConfig();
    if (!cfg.webhookUrl) return res.status(400).send({ error: "Configure o webhook do Discord antes de testar." });
    try {
        await sendPing(cfg.webhookUrl);
    } catch (err) {
        auditReq(req, 'alerts.ping', { ok: false, details: { error: err?.message || String(err) } });
        return res.status(502).send({ error: `Não deu para mandar: ${err?.message || err}` });
    }
    auditReq(req, 'alerts.ping');
    return res.send({ sent: true });
}

/** Manda o resumo agora, para conferir o webhook (mesmo sem alerta nenhum). */
export async function testAlerts(req, res) {
    const cfg = await getAlertConfig();
    if (!cfg.webhookUrl) return res.status(400).send({ error: "Configure o webhook do Discord antes de testar." });
    try {
        await sendAlerts(cfg.webhookUrl, await computeAlerts(new Date(), cfg), { timezone: TIMEZONE() });
    } catch (err) {
        auditReq(req, 'alerts.test', { ok: false, details: { error: err?.message || String(err) } });
        return res.status(502).send({ error: `Não deu para mandar: ${err?.message || err}` });
    }
    auditReq(req, 'alerts.test');
    return res.send({ sent: true });
}
