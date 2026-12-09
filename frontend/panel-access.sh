#!/bin/sh
# Gera o controle de acesso do painel a partir do env (roda no início do container nginx).
#   PANEL_ALLOWED_IPS  IPs/CIDRs que podem abrir o painel e a API (espaço ou vírgula). Vazio: sem restrição.
#   TRUSTED_PROXIES    de quem aceitar o X-Forwarded-For (o proxy na frente, ex.: Traefik do Dokploy).
# O /v1/upload fica sempre aberto: as centrais mandam backup de fora.
set -eu
out=/etc/nginx/conf.d/00-panel-access.conf
allowed=$(echo "${PANEL_ALLOWED_IPS:-}" | tr ',' ' ')
trusted=$(echo "${TRUSTED_PROXIES:-10.0.0.0/8 172.16.0.0/12 192.168.0.0/16}" | tr ',' ' ')

{
  echo "# gerado por panel-access.sh"
  for p in $trusted; do echo "set_real_ip_from $p;"; done
  echo "real_ip_header X-Forwarded-For;"
  echo "real_ip_recursive on;"
  echo "geo \$panel_allowed {"
  if [ -z "$allowed" ]; then
    echo "  default 1;"
  else
    echo "  default 0;"
    for ip in $allowed; do echo "  $ip 1;"; done
  fi
  echo "}"
} > "$out"

if [ -z "$allowed" ]; then
  echo "panel-access: PANEL_ALLOWED_IPS vazio, painel aberto para qualquer IP"
else
  echo "panel-access: painel liberado só para: $allowed"
fi
