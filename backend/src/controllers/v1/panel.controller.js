import { loginUserSchema } from "../../schemas/v1/user.schema.js";
import { comparePassword } from "../../utils/bcrypt/index.js";
import { prisma } from "../../prisma/client.js";
import { auditReq } from "../../services/v1/audit/request.js";
import { aegisOnly } from "../../services/v1/aegis/index.js";
import { createSession, endSession } from "../../services/v1/sessions/index.js";

/**
 * Login do painel: cria uma sessão que expira. Não mexe no token de API da pessoa,
 * então entrar no painel nunca derruba uma central que usa a mesma conta.
 */
export async function panelLogin(req, res) {
    if (aegisOnly()) return res.status(403).send({ error: "Entre pelo Aegis." });
    const parsed = loginUserSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).send({ error: parsed.error.format() });
    const { username, password } = parsed.data;

    const user = await prisma.user.findUnique({ where: { username } });
    if (!user || !(await comparePassword(password, user.password))) {
        // usuário inexistente: ator nulo (o campo pode ter a senha digitada no lugar errado)
        auditReq(req, 'auth.login', { actor: user ? username : null, ok: false, details: { reason: 'invalid_credentials', panel: true } });
        return res.status(401).send({ error: "Invalid credentials" });
    }

    if (user.disabledAt) {
        auditReq(req, 'auth.login', { actor: username, ok: false, details: { reason: 'disabled', panel: true } });
        return res.status(403).send({ error: "Esta conta está desativada." });
    }
    const { token } = await createSession(user.id);
    auditReq(req, 'auth.login', { actor: username, details: { role: user.role, panel: true } });
    return res.send({ token });
}

export async function panelLogout(req, res) {
    await endSession(req.headers.authorization?.slice(7));
    auditReq(req, 'auth.logout');
    return res.status(204).send();
}
