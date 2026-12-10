# Upload-Only Endpoint API

API de upload para o Google Drive, rotator de backups e painel web.

```
backend/    API (Fastify + Prisma/PostgreSQL) e worker do rotator. Mesma imagem, modo por APP_MODE.
frontend/   painel (React + Vite), servido por nginx em produção.
docker-compose.yml   sobe tudo numa máquina.
```

## Subindo

**Tudo numa máquina** (Postgres + backend com API e 1 worker + painel):

```sh
cp backend/.env.example backend/.env   # preencha Google, JWT_SECRET, ROTATOR_*
docker compose up -d --build
```

Painel e API em `http://localhost:8080` (o nginx do painel repassa `/v1` para a API, que não publica porta própria). Porta: `PANEL_PORT`. Restrição de IP: `PANEL_ALLOWED_IPS` (o `/v1/upload` fica sempre aberto). Senha do Postgres: `POSTGRES_PASSWORD`.

### Migrando do deploy antigo (SQLite) — faça antes de liberar os scripts

O banco agora é PostgreSQL e nasce vazio (só com o `root`). Sem migrar, **todo token de script de upload para de funcionar**.

1. Mantenha o **mesmo `JWT_SECRET`** do deploy antigo, senão os tokens copiados não validam.
2. Desligue o container antigo. O arquivo fica em `<repo>/db.sqlite/db.sqlite` (o compose antigo montava a pasta `./db.sqlite`).
3. Suba o novo (`docker compose up -d --build`) e copie os usuários:

```sh
docker compose cp ./db.sqlite/db.sqlite backend:/tmp/old.sqlite
docker compose exec backend node src/scripts/migrate-sqlite-users.js /tmp/old.sqlite
```

Copia senha, token, papel, email e pasta raiz. Pode rodar de novo sem duplicar. O `root` antigo substitui o criado no boot. Na primeira subida, use `docker compose up -d --build --remove-orphans` para remover o serviço antigo `app`.

**Mais workers na mesma máquina:** `docker compose --profile scale up -d --scale worker=3`.

**Worker em outra máquina:** mesma imagem do backend, só com o worker:

```sh
docker build -t upload-backend ./backend
docker run -d --env-file backend/.env \
  -e APP_MODE=worker \
  -e DATABASE_URL=postgresql://upload:SENHA@HOST_DO_POSTGRES:5432/upload \
  upload-backend
```

O Postgres precisa estar acessível dessa máquina (descomente `ports` do serviço `db` e restrinja no firewall).

**Frontend separado:** `docker build -t upload-panel ./frontend` e rode com `-e API_UPSTREAM=http://HOST_DA_API:3000`. O nginx repassa `/v1` para lá.

### Modos do backend (`APP_MODE`)

| Modo | O que sobe |
|---|---|
| `all` (padrão) | API + 1 worker no mesmo processo |
| `api` | só a API. Execuções ficam na fila até algum worker pegar |
| `worker` | só o worker do rotator, sem porta HTTP |

Só os modos `api` e `all` criam/atualizam as tabelas (`prisma db push`) e o usuário root no boot.

### Desenvolvimento

```sh
# Postgres local rodando, DATABASE_URL no backend/.env
pnpm install && pnpm -C backend install && pnpm -C frontend install
cd backend && pnpm exec prisma generate && pnpm seed && cd ..
pnpm dev     # na raiz: API + worker em :3000 e painel em :5173 (proxy /v1 -> :3000), num terminal só
```

Ou separado: `cd backend && pnpm dev` e `cd frontend && pnpm dev`.

Testes: `cd backend && pnpm test` e `cd frontend && pnpm test` (cores e contraste do tema). Os testes de concorrência da fila rodam contra um Postgres real se `TEST_DATABASE_URL` estiver definida (as tabelas do rotator desse banco são apagadas).

### Painel

Só admin e superadmin entram. **Cada login invalida o token anterior do mesmo usuário**, então use contas próprias para o painel e nunca a conta de um script de upload. Só superadmin cria, promove, edita ou remove superadmin.

### Contas de serviço (centrais)

Cada central de cliente pode ter uma conta de serviço própria, criada no painel em `#/centrais`. Ela tem um token `uoe_svc_…` que não expira, não é derrubado por login nenhum e só serve para `POST /v1/upload`, sempre dentro da pasta da conta; não entra no painel nem em outra rota. O token aparece uma vez só, ao criar ou ao gerar um novo (o banco guarda apenas o hash). Na central, rode o `pvx autobackup setup` e cole o token.

Revogar bloqueia a central sem apagar a conta, e reativar devolve o mesmo token. As centrais configuradas antes disso, com conta de usuário, continuam funcionando como sempre.

### Chaves de provisionamento

Para o técnico criar a central pela própria central, sem senha de admin: em contas → chaves, crie uma chave `uoe_prv_…` (precisa de `panel.operate`). Na central, o `pvx autobackup setup` pede a chave, o nome e a pasta, e chama `POST /v1/provision/centrals`, que cria a conta de serviço e devolve o token dela.

- A chave só cria centrais: não entra no painel, não envia backup, não lista nada.
- Central que já existe dá `409`, e nada muda nela: uma chave vazada não derruba nenhuma central. Para reinstalar, gere um token novo no painel.
- A rota fica aberta para qualquer IP no nginx (como o `/v1/upload`); o resto da API segue o `PANEL_ALLOWED_IPS`.
- Revogar ou apagar a chave não afeta as centrais criadas com ela.

### Permissões

Cada pessoa tem uma lista de permissões, marcada em caixas no formulário de usuário. Os papéis viram atalhos que marcam as caixas de um jeito pronto; mexer numa caixa deixa a pessoa como "personalizado".

| Grupo | Permissão | O que libera |
|---|---|---|
| API | `upload` | enviar arquivos com login de pessoa |
| API | `download` | reservada, ainda não faz nada |
| Painel | `panel.view` | entrar no painel e ver rotator, retenção e centrais |
| Painel | `panel.audit` | ver a auditoria |
| Painel | `panel.operate` | rodar o rotator e mexer nas centrais |
| Painel | `panel.configure` | mudar a retenção |
| Usuários | `users.list`, `users.create`, `users.edit`, `users.delete` | ver, criar, editar e apagar pessoas |

- **Atalhos:** Usuário tem só `upload`. Admin tem tudo menos `download`. Superadmin tem tudo e é o único que mexe em outro superadmin.
- **Regras:** ninguém concede uma permissão que não tem, ninguém mexe em quem tem alguma permissão que ele não tem, e ninguém muda as próprias permissões. Operar, configurar e ver auditoria puxam junto "ver o painel"; criar, editar e apagar usuários puxam junto "listar".
- **Migração:** nenhuma conta é reescrita. Enquanto ninguém mexer nas caixas de uma pessoa, ela segue o atalho do papel que já tinha, então as centrais antigas que entram como pessoa continuam enviando.
- Permissão nova vale na próxima requisição, sem precisar logar de novo. Toda mudança aparece na auditoria como diff.

### Auditoria

Tudo o que acontece fica registrado na tabela `AuditEvent` e aparece na aba `#/auditoria` do painel (só admin e superadmin):

- **Pessoas:** contas criadas, editadas e apagadas.
- **Logins:** os que deram certo e os que falharam.
- **Centrais:** criadas, editadas, com token novo, revogadas, reativadas e apagadas.
- **Retenção:** cada mudança, com o valor antes e depois.
- **Rotator:** execuções pedidas e o resultado de cada uma.
- **Uploads:** os que deram certo e os que falharam (token recusado, conta revogada, erro no Drive).

O filtro "só falhas" é o jeito rápido de ver se algo saiu do normal. O registro nunca guarda senha nem token, não pode ser editado pela API e o worker apaga sozinho o que passa de 180 dias. Leitura pela API: `GET /v1/audit?category=&ok=&actor=&from=&to=&limit=&cursor=`.

### Painel: aparência

Cada usuário escolhe o tema em `#/aparencia`: modo (sistema, escuro ou claro), um preset ou as próprias cores pela regra 60-30-10 (fundo, secundária, destaque) e, no avançado, cada cor separada por tema. Fica salvo na conta (tabela `UserPreference`, rotas `PUT`/`DELETE /v1/users/me/appearance`), então vale em qualquer navegador. Quem nunca escolheu usa o preset padrão, lima + violeta.

## Créditos

Visual do painel inspirado no cgit do **dacctal**: https://git.symlinx.net/daccfiles

---

## Descrição

Este projeto oferece uma API para upload de arquivos, onde o usuário pode enviar arquivos (um a um) e indicar um caminho (path) para armazená-los em um Google Drive configurado via .env.

Além disso, o projeto possui autenticação de usuários com diferentes níveis de permissão (admin, superadmin, etc), com rotas para login, cadastro, atualização e remoção de usuários.

Para o upload, é necessário estar autenticado com o token de um usuário. Por decisão arbitrária para meu projeto, o token não tem expiração, e é gerado um novo a cada login daquele usuário, invalidando o antigo.

---

## Tecnologias

- Node.js (ES Modules)  
- Fastify (framework web)  
- Prisma ORM com PostgreSQL  
- Google Drive API para armazenamento de arquivos  
- Autenticação JWT com roles (utilizado apenas nas rotas de usuários) e permissões  
- Logging customizado ([logging-js](https://github.com/adriankubinyete/logging-js))

---

### Modo de Uso da API

1. **Autenticação**

Faça um `POST` para `/v1/users/login` com o JSON contendo usuário e senha para obter o token do usuário:
> ⚠️ Quando o banco é criado na primeira vez, é gerado um usuário root, com senha definida pelo que está na variável `DATABASE_ROOT_PASSWORD`. Caso o banco já exista, por questão de segurança essa senha não será respeitada. Recomenda-se a remoção do banco de dados, e reconstrução do contêiner, ou correção manual.

> A partir de um usuário inicial com permissão ADMIN ou SUPERADMIN, é possível criar outros novos usuários no endpoint de registro.

```http
POST http://127.0.0.1:3000/v1/users/login
Content-Type: application/json

{
  "username": "root",
  "password": "senha_definida_no_env"
}
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{
  "token": "xxxxxxxxOiJIUwI1NiIsInR5cCI6IkpXVCJ9.xxxxxxxxbmFtZSI6InJvb3wiLCJyb2xlIjoic3VwZXJhZG1pbiIsImlhdCI6MTc1MzQ3MDc2NH0.xxxxxxxx91WR0rMfifAYiiYNOjEsr_he2wQdT8dI-_E"
}
```

2. **Realizando um upload**

Utilizando um token autenticado, envie um `POST` para `/v1/upload`, sendo este um form data contendo um arquivo, e um caminho para onde será upado no Google Drive. Somente um arquivo por requisição.

```sh
curl -X POST http://127.0.0.1:3000/v1/upload \
  -H "Authorization: Bearer SEU_TOKEN_AQUI" \
  -F "file=@/caminho/para/seu/arquivo.png" \
  -F "path=/pasta/no/drive"
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{
    "message": "File uploaded",
    "result": [
        {
            "id": "xxxxxxxxxxxg4h24nN4MEkB3dUpEUY2kK",
            "path": "/pasta/no/drive/xxxxxxxxxxxxxxx4a37e2787946dcba8.jpg"
        }
    ]
}
```

> O arquivo será salvo em `GOOGLEDRIVE:/pasta/no/drive/arquivo.png`, preservando o nome do arquivo, e o caminho no Google Drive será criado à necessidade, caso não exista as pastas "/pasta/no/drive". É importante notar que caso você esteja utilizando a variável de ambiente `GOOGLE_DRIVE_ROOT_FOLDER_ID`, o caminho `path` repassado será criado relativo à GOOGLE_DRIVE_ROOT_FOLDER_ID, ficando da seguinte forma: `GOOGLEDRIVE:[Caminho até a pasta ID GOOGLE_DRIVE_ROOT_FOLDER_ID]/PATH/FILENAME`

---

## Rotator de backups

Antigo `pbackup-file-rotator`. Num horário agendado, percorre `<pasta de clientes>/<empresa>/configuration` e as pastas manuais. Apaga **permanentemente** os backups com mais de N dias e avisa no Discord quando algo foge do esperado. Se todos os arquivos de uma pasta venceram, o mais novo fica preservado (ancorado).

- A API só **enfileira** execuções (tabela `RotatorRun`). Um worker pega a próxima da fila. Uma trava no banco garante uma execução por vez entre todos os workers: mais workers dão redundância, não velocidade.
- O cron roda nos workers. Com N workers, o disparo agendado entra na fila uma vez só.
- Worker que parar de dar sinal por 2 min tem a execução marcada `interrupted` e a trava liberada para outro.
- **`ROTATOR_DRY_RUN`** (env **do worker**, padrão `true`): enquanto não for `false`, nada é apagado. A API e o painel não conseguem mudar isso.
- O resto da config fica no banco e é editado pela API. Na primeira vez, ela nasce de `ROTATOR_CLIENTS_FOLDER_ID` e `ROTATOR_MANUAL_ROTATE`.
- Credencial do Drive: usa a mesma OAuth do upload (precisa do escopo `drive` completo) ou uma service account via `ROTATOR_GOOGLE_SERVICE_ACCOUNT_FILE`/`_JSON`.
- **Nunca rode junto** com o container antigo do `pbackup-file-rotator` nem com o workflow n8n.

Rotas (admin/superadmin):

| Rota | Descrição |
|---|---|
| `GET /v1/rotator/config` | config atual |
| `PATCH /v1/rotator/config` | altera `schedulerEnabled`, `cronSchedule`, `rotatePeriodDays`, `clientsFolderId`, `configurationFolderName`, `manualRotate` (`[{id,name}]`), `concurrency`. Os workers aplicam em segundos |
| `GET /v1/rotator/status` | workers online (com dry-run e cron de cada um), execução rodando, fila e última execução |
| `POST /v1/rotator/runs[?dryRun=true]` | enfileira uma execução (202; 409 se já houver uma na fila ou rodando) |
| `GET /v1/rotator/runs[?limit=20&offset=0]` | histórico (resumo), mais recentes primeiro |
| `GET /v1/rotator/runs/:id` | execução completa (pastas, arquivos vencidos, falhas); `:id` pode ser `last` |

O histórico fica no banco (`RotatorRun`), sem limpeza automática.

---

## Variáveis de ambiente (.env)

Consulte `backend/.env.example`.

---

## Considerações finais

refatora tudo 🤷
