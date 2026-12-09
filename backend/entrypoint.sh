#!/bin/sh
set -e

# Só a API sincroniza o schema e garante o usuário root (seed é idempotente).
# Worker não mexe no schema: se subir antes, os ciclos falham e tentam de novo até as tabelas existirem.
if [ "${APP_MODE:-all}" != "worker" ]; then
  echo "Sincronizando schema e garantindo usuário root..."
  pnpm run seed
fi

echo "Iniciando (APP_MODE=${APP_MODE:-all})..."
# exec + node direto: SIGTERM chega no processo (encerramento limpo do worker)
exec node app.js
