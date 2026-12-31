#!/bin/sh
# თუ საიტი არ პასუხობს, კონტეინერებს თავიდან რთავს.
cd "$(dirname "$0")/.." || exit 1
PORT=$(sed -n 's/^APP_PORT=//p' .env)
ok() { curl -fsS -m 20 "http://127.0.0.1:${PORT:-3000}/api/config" >/dev/null 2>&1; }
ok && exit 0
sleep 45
ok && exit 0
echo "$(date) საიტი არ პასუხობს, ვრთავ თავიდან"
docker compose up -d && docker compose restart app
