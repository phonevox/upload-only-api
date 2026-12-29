# upload-only-api

`[api]` upload para o Google Drive · `[rotator]` apaga backups vencidos · `[painel]` gestão web

```
backend/             API (Fastify + Prisma/PostgreSQL) e worker do rotator; o modo vem de APP_MODE
frontend/            painel (React + Vite), servido por nginx em produção
docker-compose.yml   sobe tudo numa máquina
```

---

## `[subir]`

```sh
cp backend/.env.example backend/.env   # Google, JWT_SECRET, ROTATOR_*
docker compose up -d --build
```

Painel e API em `http://localhost:8080`. O nginx do painel repassa `/v1` para a API.

| Variável | Para quê |
|---|---|
| `PANEL_PORT` | porta do painel |
| `PANEL_ALLOWED_IPS` | IPs que entram no painel e na API |
| `POSTGRES_PASSWORD` | senha do Postgres |

> [!NOTE]
> `POST /v1/upload` e `POST /v1/provision/centrals` ficam abertos para qualquer IP. O resto segue `PANEL_ALLOWED_IPS`.

### `[aegis]`

Login do painel pelo Aegis, desligado por padrão. Para ligar, no Aegis:

1. Crie o aplicativo (confidencial) com o slug `uoe` e a URI de volta `https://<painel>/v1/panel/aegis/callback`.
2. Na aba Matriz do aplicativo, importe `aegis-papeis-e-permissoes.json` (na raiz do repositório): cria as permissões com os nomes do UOE (`.` vira `:`, `upload` e `download` ficam em `files`) e os papéis `viewer` (só vê), `operator` (vê, opera e audita), `admin` (tudo do painel e das contas) e `superadmin` (tudo).
3. Libere o aplicativo para a organização e dê acesso às pessoas.
4. Cadastre o webhook `https://<painel>/v1/aegis/webhook` para fechar sessões na hora (opcional sem `AEGIS_ONLY`).

Depois preencha os `AEGIS_*` do `backend/.env.example` e suba com `AEGIS_ENABLED=true`.

| Modo | Como se entra |
|---|---|
| padrão | usuário e senha |
| `AEGIS_ENABLED=true` | usuário e senha, ou Aegis. A conta do UOE precisa existir com o mesmo e-mail |
| e também `AEGIS_ONLY=true` | só Aegis. A conta é criada na primeira entrada, com o e-mail confirmado |

Quem entra pelo Aegis usa as permissões do token, não as da conta.

> [!IMPORTANT]
> Com `AEGIS_ONLY`, os logins por senha param, inclusive o `POST /v1/users/login`, e o token de API de uma conta serve só para `POST /v1/upload`. Centrais (`uoe_svc_`) e chaves (`uoe_prv_`) não mudam.
> Antes de ligar, entre uma vez pelo Aegis com o papel `superadmin`. Para voltar atrás, desligue `AEGIS_ONLY`: as contas e senhas continuam no banco.

### `[versão]`

A cada push na `main`, o release-please abre ou atualiza um PR de release, com a versão e o `CHANGELOG.md`. Mergear esse PR cria a tag e a release.
`fix:` sobe o patch, `feat:` sobe o minor e `feat!:` sobe o major. A versão aparece na página "sobre" do painel e no `/health`.

### `[escalar]`

| Onde | Como |
|---|---|
| mais workers, mesma máquina | `docker compose --profile scale up -d --scale worker=3` |
| worker em outra máquina | imagem do backend com `-e APP_MODE=worker -e DATABASE_URL=postgresql://upload:SENHA@HOST:5432/upload` |
| painel separado | `docker build -t upload-panel ./frontend`, rode com `-e API_UPSTREAM=http://HOST_DA_API:3000` |

> [!IMPORTANT]
> Worker em outra máquina precisa alcançar o Postgres: descomente `ports` do serviço `db` e restrinja no firewall.

`APP_MODE`:

| Modo | Sobe |
|---|---|
| `all` (padrão) | API + 1 worker |
| `api` | só a API; execuções esperam na fila |
| `worker` | só o worker, sem porta HTTP |

Só `api` e `all` criam as tabelas e o usuário `root` no boot.

<details>
<summary><code>[migrar]</code> do deploy antigo (SQLite)</summary>

> [!CAUTION]
> O banco novo nasce vazio. Sem migrar, **todo token de script de upload para de funcionar**.

1. Mantenha o **mesmo `JWT_SECRET`**.
2. Desligue o container antigo. O arquivo fica em `<repo>/db.sqlite/db.sqlite`.
3. Suba o novo com `docker compose up -d --build --remove-orphans` e copie os usuários:

```sh
docker compose cp ./db.sqlite/db.sqlite backend:/tmp/old.sqlite
docker compose exec backend node src/scripts/migrate-sqlite-users.js /tmp/old.sqlite
```

Copia senha, token, papel, email e pasta. Pode rodar de novo sem duplicar.

</details>

---

## `[dev]`

```sh
# Postgres local rodando e DATABASE_URL em backend/.env
pnpm install && pnpm -C backend install && pnpm -C frontend install
cd backend && pnpm exec prisma generate && pnpm seed && cd ..
pnpm dev   # API + worker em :3000, painel em :5173
```

Testes: `pnpm -C backend test` e `pnpm -C frontend test`.

> [!WARNING]
> Com `TEST_DATABASE_URL` definida, os testes da fila rodam num Postgres real e **apagam as tabelas do rotator** desse banco.

---

## `[api]` upload

```sh
# 1. login: devolve { "token": "..." }
curl -X POST http://127.0.0.1:3000/v1/users/login \
  -H "Content-Type: application/json" \
  -d '{"username":"root","password":"..."}'

# 2. upload: um arquivo por requisição
curl -X POST http://127.0.0.1:3000/v1/upload \
  -H "Authorization: Bearer TOKEN" \
  -F "file=@arquivo.tar.gz" \
  -F "path=/clientes/empresa"
```

As pastas de `path` são criadas no Drive se não existirem, relativas a `GOOGLE_DRIVE_ROOT_FOLDER_ID` quando definida.

> [!WARNING]
> **Cada login invalida o token anterior do mesmo usuário.** Nunca entre no painel com a conta de um script de upload.

> [!NOTE]
> A senha do `root` vem de `DATABASE_ROOT_PASSWORD` só na criação do banco. Depois, mudar a variável não muda a senha.

---

## `[centrais]`

Cada central tem uma conta de serviço, criada em `/accounts/centrals`, com token `uoe_svc_…`.

- `[ok]` não expira e nenhum login derruba
- `[ok]` só faz `POST /v1/upload`, dentro da própria pasta
- `[x]` não entra no painel nem em outra rota

> [!IMPORTANT]
> O token aparece **uma vez só**, ao criar ou gerar novo. O banco guarda apenas o hash.

Revogar bloqueia a central sem apagar; reativar devolve o mesmo token. Na central: `pvx autobackup setup` e cole o token.

### `[chaves]` de provisionamento

Chave `uoe_prv_…`, criada em contas → chaves (`panel.operate`). O técnico roda `pvx autobackup setup` na central, informa a chave, o nome e a pasta, e a central se cria sozinha.

- `[ok]` só cria centrais
- `[x]` não entra no painel, não envia backup, não lista nada
- `[x]` central que já existe dá `409` e nada muda nela

> [!TIP]
> Revogar ou apagar a chave não afeta as centrais criadas com ela.

---

## `[permissões]`

Papéis são atalhos que marcam caixas prontas. Mexer numa caixa deixa a pessoa como `[custom]`.

| Permissão | Libera |
|---|---|
| `upload` | enviar arquivos |
| `download` | reservada, não faz nada |
| `panel.view` | entrar no painel |
| `panel.audit` | ver a auditoria |
| `panel.operate` | rodar o rotator e mexer nas centrais |
| `panel.configure` | mudar a retenção |
| `users.list` `.create` `.edit` `.delete` | gerir pessoas |

| Papel | Tem |
|---|---|
| `[user]` | `upload` |
| `[admin]` | tudo menos `download` |
| `[superadmin]` | tudo; único que mexe em outro superadmin |

> [!IMPORTANT]
> Ninguém concede o que não tem, mexe em quem tem mais do que ele, ou muda as próprias permissões.

Mudanças valem na próxima requisição e aparecem na auditoria.

---

## `[auditoria]`

Em `/audit` (`panel.audit`): pessoas, logins, centrais, retenção, rotator e uploads, com sucesso e falha.

> [!NOTE]
> Nunca guarda senha nem token, não é editável e o worker apaga o que passa de 180 dias.

API: `GET /v1/audit?category=&ok=&actor=&from=&to=&limit=&cursor=`

---

## `[rotator]`

No horário agendado, percorre `<clientes>/<empresa>/configuration` e as pastas manuais, apaga backups com mais de N dias e avisa no Discord quando algo foge do esperado. Se todos venceram, o mais novo fica.

- A API só **enfileira**; um worker pega. Uma trava no banco garante uma execução por vez: mais workers dão redundância, não velocidade.
- Worker sem sinal por 2 min tem a execução marcada `interrupted`.
- Config fica no banco e é editada no painel. Nasce de `ROTATOR_CLIENTS_FOLDER_ID` e `ROTATOR_MANUAL_ROTATE`.

> [!CAUTION]
> Os arquivos são apagados **permanentemente**. Enquanto `ROTATOR_DRY_RUN` (env do worker, padrão `true`) não for `false`, nada é apagado. O painel não muda isso.

> [!WARNING]
> Nunca rode junto com o container antigo do `pbackup-file-rotator` nem com o workflow n8n.

| Rota | Faz |
|---|---|
| `GET` `PATCH /v1/rotator/config` | lê / altera a config |
| `GET /v1/rotator/status` | workers, execução atual, fila |
| `POST /v1/rotator/runs[?dryRun=true]` | enfileira (`409` se já houver uma) |
| `GET /v1/rotator/runs` | histórico |
| `GET /v1/rotator/runs/:id` | execução completa; `:id` pode ser `last` |

---

## `[créditos]`

Visual do painel inspirado no cgit do **dacctal**: https://git.symlinx.net/daccfiles · variáveis em `backend/.env.example`
