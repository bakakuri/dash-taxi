#!/bin/sh
# ტელეფონი თუ დაგეკარგა: ადმინში შესვლის კოდს თიშავს (მხოლოდ სერვერიდან).  ./scripts/admin-2fa-off.sh
set -eu
cd "$(dirname "$0")/.."
docker compose exec -T db psql -U postgres -d dash -qc "DELETE FROM secrets WHERE key IN ('admin_totp','admin_totp_new')"
echo "კოდი გამოირთო. შედი პაროლით და ახალი ტელეფონით თავიდან ჩართე."
