// Copia os usuários do SQLite antigo para o Postgres (DATABASE_URL), preservando senha (hash), token,
// papel, email e pasta raiz. Upsert por username: rodar de novo é seguro; o root criado pelo seed
// é sobrescrito pelo root antigo (senha e token antigos voltam a valer).
//
// Uso: node src/scripts/migrate-sqlite-users.js /caminho/para/db.sqlite
// Requisito: o mesmo JWT_SECRET do deploy antigo, senão os tokens copiados não validam.
import 'dotenv/config'
import { DatabaseSync } from 'node:sqlite'
import { prisma } from '../prisma/client.js'

const file = process.argv[2]
if (!file) {
    console.error('uso: node src/scripts/migrate-sqlite-users.js /caminho/para/db.sqlite')
    process.exit(1)
}

const sqlite = new DatabaseSync(file, { readOnly: true })
const users = sqlite.prepare('SELECT username, password, email, role, root_path, token FROM "User"').all()
sqlite.close()

const ROLES = ['user', 'admin', 'superadmin']
let copied = 0
for (const u of users) {
    if (!ROLES.includes(u.role)) {
        console.warn(`pulando ${u.username}: papel desconhecido "${u.role}"`)
        continue
    }
    const data = { password: u.password, email: u.email, role: u.role, root_path: u.root_path, token: u.token }
    await prisma.user.upsert({ where: { username: u.username }, create: { username: u.username, ...data }, update: data })
    copied++
}
await prisma.$disconnect()
console.log(`${copied} de ${users.length} usuários copiados.`)
