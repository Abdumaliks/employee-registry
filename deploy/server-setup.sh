#!/usr/bin/env bash
# Подготовка чистого VPS (Ubuntu 24.04 или Debian 12/13) к запуску стенда.
# Запускает deploy/deploy.sh по SSH; повторный запуск ничего не ломает.
#   - swap 2 ГБ: подушка на пики памяти для машины с 1 ГБ;
#   - Docker с ротацией журналов контейнеров (диск небольшой);
#   - межсетевой экран: открыты только SSH, 80 и 443.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Нужны права root: подключайтесь как root@IP." >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive

# ---------- swap ----------
# Добираем swap до 2 ГБ: в образах некоторых хостингов уже есть свой, но небольшой (512 МБ).
SWAP_MB="$(free -m | awk '/^Swap:/ {print $2}')"
if [ "$SWAP_MB" -lt 1900 ] && [ ! -f /swapfile-er ]; then
  ADD_MB=$((2048 - SWAP_MB))
  echo "• Добавляю swap ${ADD_MB} МБ (было ${SWAP_MB} МБ)"
  fallocate -l "${ADD_MB}M" /swapfile-er 2>/dev/null ||
    dd if=/dev/zero of=/swapfile-er bs=1M count="$ADD_MB" status=none
  chmod 600 /swapfile-er
  mkswap /swapfile-er >/dev/null
  swapon /swapfile-er
  grep -q '^/swapfile-er ' /etc/fstab || echo '/swapfile-er none swap sw 0 0' >>/etc/fstab
fi
# Swap — только на крайний случай: при обычной работе всё держится в памяти.
echo 'vm.swappiness=10' >/etc/sysctl.d/99-employee-registry.conf
sysctl -q -p /etc/sysctl.d/99-employee-registry.conf

# ---------- Docker ----------
if ! command -v docker >/dev/null 2>&1; then
  echo "• Устанавливаю Docker"
  apt-get update -qq
  apt-get install -y -qq curl ca-certificates >/dev/null
  curl -fsSL https://get.docker.com | sh >/dev/null
fi
# Журналы контейнеров: не больше 3 файлов по 10 МБ на контейнер.
if [ ! -f /etc/docker/daemon.json ]; then
  mkdir -p /etc/docker
  cat >/etc/docker/daemon.json <<'JSON'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
JSON
  systemctl restart docker
fi
systemctl enable --now docker >/dev/null 2>&1

# ---------- межсетевой экран ----------
if ! command -v ufw >/dev/null 2>&1; then
  apt-get install -y -qq ufw >/dev/null
fi
# Порт SSH берём из текущего подключения, чтобы не отрезать себе доступ.
SSH_CONNECTION="${SSH_CONNECTION:-}"
SSH_PORT="${SSH_CONNECTION##* }"
ufw allow "${SSH_PORT:-22}/tcp" >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null
ufw --force enable >/dev/null

echo "• Сервер готов: $(free -m | awk '/^Mem:/ {print $2}') МБ памяти, swap $(free -m | awk '/^Swap:/ {print $2}') МБ, $(docker --version)"
