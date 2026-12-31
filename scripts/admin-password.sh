#!/bin/sh
# ადმინის პაროლის შეცვლა. აკრეფილი ეკრანზე არ ჩანს.  ./scripts/admin-password.sh
set -eu
cd "$(dirname "$0")/.."
[ -f .env ] || { echo ".env ფაილი არ არის."; exit 1; }
trap 'stty echo 2>/dev/null' EXIT INT TERM
stty -echo
printf 'ახალი პაროლი (მინ. 10 სიმბოლო: ლათინური ასოები, ციფრები, . _ -): '; read -r P; echo
printf 'გაიმეორე: '; read -r R; echo
stty echo
[ "$P" = "$R" ] || { echo "არ დაემთხვა, არაფერი შევცვალე."; exit 1; }
[ "${#P}" -ge 10 ] || { echo "ძალიან მოკლეა, არაფერი შევცვალე."; exit 1; }
case $P in *[!A-Za-z0-9._-]*) echo "დაუშვებელი სიმბოლო, არაფერი შევცვალე."; exit 1;; esac
umask 077
{ grep -v '^ADMIN_PASSWORD=' .env || true; printf 'ADMIN_PASSWORD=%s\n' "$P"; } > .env.new
mv .env.new .env
docker compose up -d app
echo "პაროლი შეიცვალა. ძველი პაროლით შესვლები გაუქმდა."
