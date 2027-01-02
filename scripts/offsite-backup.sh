#!/bin/sh
# ბაზის ასლი მეორე სერვერზე, ყოველდღე. ეშვება ერთხელ, იქიდან, საიდანაც ორივე სერვერზე შედიხარ (მაგ. Termux):
#   ssh root@მთავარი cat dashtaxi-web/scripts/offsite-backup.sh | sh -s -- root@მთავარი root@მეორე
# ასლს მეორე სერვერი თვითონ იღებს: მის გასაღებს მთავარზე მხოლოდ ასლის წამოღება შეუძლია,
# მთავარ სერვერს კი მეორეზე წვდომა არ აქვს. სხვა სერვისებს არ ეხება.
set -eu
MAIN=${1:-} STORE=${2:-}
USAGE="გამოყენება: offsite-backup.sh root@მთავარი root@მეორე"
case $MAIN in root@?*) ;; *) echo "$USAGE"; exit 1 ;; esac
case $STORE in root@?*) ;; *) echo "$USAGE"; exit 1 ;; esac
[ "$MAIN" != "$STORE" ] || { echo "მეორე სერვერი სხვა უნდა იყოს."; exit 1; }
HOST=${MAIN#root@}
# ssh-ს -n სჭირდება: სკრიპტი stdin-იდან იკითხება და ssh-მ ის არ უნდა შეჭამოს.
main() { ssh -n "$MAIN" "$@"; }
store() { ssh -n "$STORE" "$@"; }

DIR=$(main 'cd dashtaxi-web && pwd')
main "grep -q -- --stdout $DIR/scripts/backup.sh" || { echo "ჯერ საიტი განაახლე: git pull && ./deploy.sh"; exit 1; }

echo "1/3 გასაღები..."
PUB=$(store 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && { [ -f ~/.ssh/dashtaxi_backup ] || ssh-keygen -q -t ed25519 -N "" -C dashtaxi-backup -f ~/.ssh/dashtaxi_backup; } && cat ~/.ssh/dashtaxi_backup.pub')
case $PUB in "ssh-ed25519 AAAA"*) ;; *) echo "გასაღები ვერ შეიქმნა"; exit 1 ;; esac
KEY=$(echo "$PUB" | awk '{print $2}')
# მთავარზე ამ გასაღებით მხოლოდ ერთი ბრძანება სრულდება: ასლის გამოცემა.
main "grep -qF '$KEY' ~/.ssh/authorized_keys || printf '\nrestrict,command=\"%s --stdout\" %s\n' '$DIR/scripts/backup.sh' '$PUB' >> ~/.ssh/authorized_keys"
HOSTKEY=$(main "cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub")

echo "2/3 ყოველდღიური დავალება..."
ssh "$STORE" sh -s <<REMOTE
set -eu
umask 077
D=/root/dashtaxi-offsite
mkdir -p \$D
echo '$HOST $HOSTKEY' > \$D/known_hosts
cat > \$D/pull.sh <<'PULL'
#!/bin/sh
# DashTaxi-ს ბაზის ასლის წამოღება. ინახება ბოლო 30.
set -eu
umask 077
D=/root/dashtaxi-offsite
T=\$D/.new
trap 'rm -f \$T' EXIT
ssh -n -T -i /root/.ssh/dashtaxi_backup -o IdentitiesOnly=yes -o BatchMode=yes -o UserKnownHostsFile=\$D/known_hosts $MAIN > \$T || { echo "\$(date) ასლი ვერ მოვიდა"; exit 1; }
# ნახევრად ჩამოსული ან ცარიელი ფაილი ასლად არ ჩაითვლება.
gunzip -c \$T | tail -n 20 | grep -q 'database dump complete' || { echo "\$(date) ასლი დაზიანებულია"; exit 1; }
mv \$T \$D/dash-\$(date +%F-%H%M).sql.gz
ls -1t \$D/dash-*.sql.gz | tail -n +31 | xargs -r rm -f
echo "\$(date) ასლი მიღებულია"
PULL
chmod 700 \$D/pull.sh
command -v crontab >/dev/null || apt-get install -y -qq cron >/dev/null
echo '47 3 * * * root /root/dashtaxi-offsite/pull.sh >>/var/log/dashtaxi-offsite.log 2>&1' > /etc/cron.d/dashtaxi-offsite
chmod 644 /etc/cron.d/dashtaxi-offsite
REMOTE

echo "3/3 პირველი ასლი..."
store /root/dashtaxi-offsite/pull.sh
store 'ls -lh /root/dashtaxi-offsite/dash-*.sql.gz | tail -n 1'
echo "მზადაა: ყოველ ღამე ახალი ასლი გადავა $STORE-ზე (/root/dashtaxi-offsite)."
echo "ამ ასლების წაკითხვა შეუძლია ყველას, ვისაც მეორე სერვერზე შესვლა აქვს. იქ ჩაწერილი გასაღებები:"
store "awk 'NF>2 {print \"  - \" \$NF}' /root/.ssh/authorized_keys 2>/dev/null || true"
