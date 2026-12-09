import 'dotenv/config'
import { prisma } from '../prisma/client.js'
import crypto from 'crypto'
import bcrypt from 'bcrypt'

async function main() {
    const existing = await prisma.user.findUnique({
        where: { username: 'root' }
    })

    if (existing) {
        console.log('ℹ️ Usuário root já existe. Nenhuma ação necessária.')
        return
    }

    const rawPassword = process.env.DATABASE_ROOT_PASSWORD || 'root'
    const hashedPassword = await bcrypt.hash(rawPassword, 10)

    const user = await prisma.user.create({
        data: {
            username: 'root',
            password: hashedPassword,
            role: 'superadmin',
            token: crypto.randomUUID()
        }
    })

    // nunca imprime senha nem token: o log do container fica visível no painel do Dokploy/Docker
    const from = process.env.DATABASE_ROOT_PASSWORD ? 'DATABASE_ROOT_PASSWORD' : 'padrão "root" (troque já)'
    console.log(`✅ Usuário root criado (superadmin). Senha: ${from}.`)
}

main()
    .catch(err => {
        console.error('❌ Seed falhou:', err)
        process.exit(1)
    })
    .finally(() => prisma.$disconnect())
