# Upload-Only Endpoint API

API REST simples para upload de arquivos com autenticação, usando Fastify, Prisma (SQLite) e integração com Google Drive.

---

## Descrição

Este projeto oferece uma API para upload de arquivos, onde o usuário pode enviar arquivos (um a um) e indicar um caminho (path) para armazená-los em um Google Drive configurado via .env.

Além disso, o projeto possui autenticação de usuários com diferentes níveis de permissão (admin, superadmin, etc), com rotas para login, cadastro, atualização e remoção de usuários.

Para o upload, é necessário estar autenticado com o token de um usuário. Por decisão arbitrária para meu projeto, o token não tem expiração, e é gerado um novo a cada login daquele usuário, invalidando o antigo.

---

## Tecnologias

- Node.js (ES Modules)  
- Fastify (framework web)  
- Prisma ORM com SQLite local (`db.sqlite`)  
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

Roda dentro da API (antigo `pbackup-file-rotator`). Num horário agendado, percorre `<pasta de clientes>/<empresa>/configuration` e as pastas manuais. Apaga **permanentemente** os backups com mais de N dias e avisa no Discord quando algo foge do esperado. Se todos os arquivos de uma pasta venceram, o mais novo fica preservado (ancorado).

- **`ROTATOR_DRY_RUN`** (env, padrão `true`): enquanto não for `false`, nada é apagado. A API não consegue mudar isso.
- O resto da config fica no banco e é editado pela API. Na primeira vez, ela nasce de `ROTATOR_CLIENTS_FOLDER_ID` e `ROTATOR_MANUAL_ROTATE`.
- Credencial do Drive: usa a mesma OAuth do upload (precisa do escopo `drive` completo) ou uma service account via `ROTATOR_GOOGLE_SERVICE_ACCOUNT_FILE`/`_JSON`.
- **Nunca rode junto** com o container antigo do `pbackup-file-rotator` nem com o workflow n8n.

Rotas (admin/superadmin):

| Rota | Descrição |
|---|---|
| `GET /v1/rotator/config` | config atual |
| `PATCH /v1/rotator/config` | altera `schedulerEnabled`, `cronSchedule`, `rotatePeriodDays`, `clientsFolderId`, `configurationFolderName`, `manualRotate` (`[{id,name}]`), `concurrency`. Reagenda na hora |
| `GET /v1/rotator/status` | dry-run mestre, agendamento, execução em andamento e resumo da última |
| `POST /v1/rotator/runs[?dryRun=true]` | dispara uma execução (202; 409 se já houver uma rodando) |
| `GET /v1/rotator/runs[?limit=20&offset=0]` | histórico (resumo), mais recentes primeiro |
| `GET /v1/rotator/runs/:id` | execução completa (pastas, arquivos vencidos, falhas); `:id` pode ser `last` |

O histórico fica no banco (`RotatorRun`). Execuções que estavam rodando quando o processo caiu viram `interrupted` no próximo boot.

---

## Variáveis de ambiente (.env)

Consulte o arquivo `.env.example`.

---

## Considerações finais

refatora tudo 🤷
