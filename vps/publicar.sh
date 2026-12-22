#!/usr/bin/env bash
# Testa e publica o que esta commitado. So o dono da VPS roda, no Git Bash: bash vps/publicar.sh
# Na primeira vez cria o usuario, o servico e o bloco no fim do Caddyfile (com copia do arquivo antes).
set -euo pipefail
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain)" ] || { echo "Há mudanças sem commit. Faça o commit antes."; exit 1; }
python ferramentas/conferir.py
git archive HEAD site servidor/mural.py vps | ssh -o BatchMode=yes -o ConnectTimeout=15 promo-vps 'set -e
T=$(mktemp -d); trap "sudo rm -rf $T" EXIT; tar -xf - -C $T; cd $T
id mural >/dev/null 2>&1 || sudo useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin mural
sudo install -D -m 644 servidor/mural.py /usr/local/lib/mural/mural.py
sudo install -m 644 vps/mural.service vps/mural-copia.service vps/mural-copia.timer /usr/local/lib/systemd/system/
sudo install -d /srv/mural
sudo rsync -r --checksum --delete --delay-updates --chmod=D755,F644 site/ /srv/mural/
sudo systemctl daemon-reload
sudo systemctl enable -q mural; sudo systemctl restart mural
sudo systemctl enable -q --now mural-copia.timer
if ! sudo grep -q "^mural\.gabrielhpo" /etc/caddy/Caddyfile; then
  N=$T/Caddyfile; sudo cat /etc/caddy/Caddyfile vps/bloco-caddy.txt > $N
  sudo caddy validate --adapter caddyfile --config $N >/dev/null 2>$T/log || { tail -3 $T/log; exit 1; }
  B=/etc/caddy/Caddyfile.before-mural-$(date +%Y%m%d-%H%M); sudo cp -p /etc/caddy/Caddyfile $B
  sudo tee -a /etc/caddy/Caddyfile < vps/bloco-caddy.txt >/dev/null
  sudo systemctl reload caddy || { sudo cp -p $B /etc/caddy/Caddyfile; sudo systemctl reload caddy; exit 1; }
fi
sleep 1; systemctl is-active mural'
curl -sf --retry 8 --retry-all-errors --retry-delay 3 https://mural.gabrielhpo.duckdns.org/api/eu >/dev/null
echo "No ar: https://mural.gabrielhpo.duckdns.org"
