#!/bin/sh
# სერვერის დაცვა (ერთხელ გასაშვები, root-ით):  ./scripts/secure-server.sh
# უსაფრთხოების ავტომატური განახლებები, პაროლის გამომცნობის ბლოკი (fail2ban), ფეიერვოლი,
# SSH-ზე პაროლით შესვლის გამორთვა. ხელახლა გაშვება უვნებელია.
set -eu
R=${ROOT_DIR:-}   # მხოლოდ შემოწმებისთვის
cd "$(dirname "$0")/.."
[ "$(id -u)" = 0 ] || { echo "გაუშვი root-ით."; exit 1; }
export DEBIAN_FRONTEND=noninteractive
echo "პაკეტების დაყენება..."
apt-get update -qq
apt-get install -y -qq ufw fail2ban python3-systemd unattended-upgrades >/dev/null

# 1. უსაფრთხოების განახლებები თვითონ დაყენდეს.
mkdir -p "$R/etc/apt/apt.conf.d"
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > "$R/etc/apt/apt.conf.d/20auto-upgrades"
echo "✅ უსაფრთხოების ავტომატური განახლებები"

PORTS=$(sshd -T | awk '$1=="port"{print $2}')
[ -z "${SSH_CONNECTION:-}" ] || PORTS=$(printf '%s\n%s\n' "$PORTS" "$(echo "$SSH_CONNECTION" | awk '{print $4}')" | sort -u)
LIST=$(echo $PORTS | tr ' ' ',')

# 2. SSH-ზე 5 არასწორი ცდა 10 წუთში = მისამართი 1 საათით იბლოკება.
mkdir -p "$R/etc/fail2ban/jail.d"
printf '[sshd]\nenabled = true\nbackend = systemd\nport = %s\nmaxretry = 5\nfindtime = 10m\nbantime = 1h\n' "$LIST" > "$R/etc/fail2ban/jail.d/dashtaxi.local"
systemctl enable fail2ban >/dev/null 2>&1 || true
if systemctl restart fail2ban; then echo "✅ fail2ban: პაროლის გამომცნობი იბლოკება"; else echo "⚠️ fail2ban ვერ ჩაირთო"; fi

# 3. ფეიერვოლი: ღიაა მხოლოდ SSH და საიტი. სხვა სერვისი თუ უსმენს, არ ვრთავთ, რომ არ გავთიშოთ.
OTHER=$(ss -tlnHp | awk -v ok=" $(echo $PORTS) 80 443 " '
  NF < 4 || /docker-proxy/ { next }
  { addr = $4; port = addr; sub(/.*:/, "", port) }
  addr ~ /^127\./ || addr ~ /^\[::1\]/ || addr ~ /^\[::ffff:127\./ || addr ~ /%lo:/ { next }
  index(ok, " " port " ") == 0 { print "   " addr " " $6 }')
if [ -n "$OTHER" ]; then
  echo "⚠️ ფეიერვოლი არ ჩავრთე, სერვერზე სხვა ღია სერვისიცაა:"; echo "$OTHER"
else
  for p in $PORTS; do ufw allow "$p/tcp" >/dev/null; done
  ufw allow 80/tcp >/dev/null
  ufw allow 443 >/dev/null
  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  ufw --force enable >/dev/null
  echo "✅ ფეიერვოლი: ღიაა მხოლოდ SSH ($LIST), 80 და 443"
fi

# 4. პაროლით შესვლას ვთიშავთ მხოლოდ მაშინ, როცა ახლანდელი შესვლა გასაღებითაა — თორემ ჩაგეკეტება.
BYKEY=no
if [ -n "${SSH_CONNECTION:-}" ]; then
  FROM=$(echo "$SSH_CONNECTION" | awk '{print "from " $1 " port " $2 " "}')
  if { journalctl -q --no-pager -t sshd -t sshd-session --since "-1 day" 2>/dev/null || true; cat "$R/var/log/auth.log" 2>/dev/null || true; } |
    grep -qF "Accepted publickey for root $FROM"; then BYKEY=yes; fi
fi
CONF="$R/etc/ssh/sshd_config.d/00-dashtaxi.conf"
if [ "$BYKEY" != yes ]; then
  echo "⚠️ პაროლით შესვლა არ გამოვრთე: ეს შესვლა გასაღებით არ არის (ან ვერ დავადასტურე)."
elif ! grep -qE '^[[:space:]]*Include[[:space:]]+/etc/ssh/sshd_config\.d/' "$R/etc/ssh/sshd_config"; then
  echo "⚠️ პაროლით შესვლა არ გამოვრთე: sshd_config არასტანდარტულია."
else
  mkdir -p "$R/etc/ssh/sshd_config.d"
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' > "$CONF"
  if sshd -t && [ "$(sshd -T | awk '$1=="passwordauthentication"{print $2}')" = no ]; then
    systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true
    echo "✅ SSH: შესვლა მხოლოდ გასაღებით"
  else
    echo "# გაუქმდა: შემოწმება ვერ გაიარა" > "$CONF"
    echo "⚠️ პაროლით შესვლა ვერ გამოვრთე, პარამეტრი უცვლელია."
  fi
fi

# 5. პაროლები და ბაზის ასლები მხოლოდ root-ისთვის.
[ ! -f .env ] || chmod 600 .env
[ ! -d "$R/root/dashtaxi-backups" ] || chmod 700 "$R/root/dashtaxi-backups"

echo
echo "ამ სერვერზე გასაღებით შესვლა შეუძლიათ (უცხო თუ ნახე, მომწერე):"
ssh-keygen -lf "$R/root/.ssh/authorized_keys" 2>/dev/null | awk '{ $1 = ""; $2 = ""; print "  " $0 }' || echo "  (გასაღები არ არის)"
[ ! -f "$R/var/run/reboot-required" ] || echo "⚠️ განახლებას სერვერის გადატვირთვა სჭირდება:  reboot"
