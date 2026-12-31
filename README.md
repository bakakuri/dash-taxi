# Dash Taxi

ტაქსის გამოძახების საიტი (dashtaxi.online). Next.js + PostgreSQL + MapLibre/OpenStreetMap.

| გვერდი | ვისთვის |
| --- | --- |
| `/` | მგზავრი: მისამართი, ფასი, შეკვეთა |
| `/order/<კოდი>` | მგზავრი: შეკვეთის სტატუსი და მძღოლი რუკაზე |
| `/driver` | მძღოლი: რეგისტრაცია, შეკვეთები |
| `/admin` | მძღოლების დადასტურება, შეკვეთები, ტარიფები |

## VPS-ზე გაშვება (Ubuntu / Debian)

**1. DNS.** დომენის პანელში დაამატე ორი `A` ჩანაწერი VPS-ის IP მისამართით: `@` და `www`.

**2. VPS-ს მიეცი რეპოზიტორიის წაკითხვის უფლება** (VPS-ის ტერმინალში):

```sh
mkdir -p ~/.ssh && chmod 700 ~/.ssh
ssh-keygen -t ed25519 -f ~/.ssh/dash_taxi -N ""
cat ~/.ssh/dash_taxi.pub
```

დაბეჭდილი ხაზი ჩასვი GitHub-ზე: რეპოზიტორია → Settings → Deploy keys → Add deploy key (**Allow write access არ მონიშნო**).

**3. ჩამოტვირთე და გაუშვი:**

```sh
export GIT_SSH_COMMAND="ssh -i ~/.ssh/dash_taxi"
git clone -b claude/wizardly-franklin-jrh56x git@github.com:bakakuri/dash-taxi.git
cd dash-taxi
git config core.sshCommand "ssh -i ~/.ssh/dash_taxi"
sudo ./deploy.sh
```

ადმინის პაროლი ეკრანზე ერთხელ დაიბეჭდება (ასევე ინახება `.env` ფაილში).

### თუ სერვერზე სხვა საიტიც მუშაობს

`deploy.sh` თვითონ ხვდება, რომ 80/443 დაკავებულია: Caddy არ ირთვება, საიტი მხოლოდ `127.0.0.1`-ზე ეშვება და არსებულ საიტს არაფერი ეცვლება.

თუ სერვერზე Caddy მუშაობს: `./add-caddy.sh new.dashtaxi.online` (საჭიროა `A` ჩანაწერი `new`; ძველ კონფიგურაციას ინახავს და შეცდომისას აღადგენს).

Nginx-ის შემთხვევაში:

```sh
sudo cp nginx-dashtaxi.conf /etc/nginx/sites-available/dashtaxi
sudo ln -s /etc/nginx/sites-available/dashtaxi /etc/nginx/sites-enabled/dashtaxi
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d dashtaxi.online -d www.dashtaxi.online
```

თუ `dashtaxi.online`-ზე ახლა სხვა საიტია მიბმული, ჯერ ის კონფიგურაცია უნდა გამოირთოს.

### ძველი საიტის ჩანაცვლება dashtaxi.online-ზე

`./deploy.sh`-ის შემდეგ: `./replace-old.sh`. საიტის შემოწმების შემდეგ ძველის ფაილების წასაშლელად: `./replace-old.sh --delete`.

**განახლება:** `git pull && sudo ./deploy.sh`

**ბაზის ასლი:** `sudo docker compose exec -T db pg_dump -U postgres dash > backup.sql`

## რეალურ გაშვებამდე

- **რუკის სერვისები.** ნაგულისხმევად გამოიყენება საჯარო საცდელი სერვერები (OpenStreetMap, Photon, OSRM). ისინი კომერციული დატვირთვისთვის არ არის განკუთვნილი: შეცვალე საკუთარით ან ფასიანით (`TILE_URL`, `PHOTON_URL`, `OSRM_URL`).
- **SMS დადასტურება ჯერ არ არის:** მგზავრის ნომერი არ მოწმდება.
- **გადახდა მხოლოდ ნაღდია.**
- **ტარიფები** საწყისი, საჩვენებელი მნიშვნელობებია. შეცვალე `/admin`-ში.
- მძღოლის მდებარეობა იგზავნება მხოლოდ მაშინ, სანამ კაბინეტი ბრაუზერში ღიაა.

## ლოკალურად

```sh
npm ci
DATABASE_URL=postgres://... ADMIN_PASSWORD=... COOKIE_SECURE=false npm run dev
npm run build && DATABASE_URL=postgres://.../empty_db npm test
```

## ასლები და აღდგენა

`deploy.sh` აყენებს ყოველდღიურ ასლს (`/root/dashtaxi-backups`, ბოლო 14) და მეთვალყურეს (ყოველ 5 წუთში).
ასლი იმავე სერვერზეა, ამიტომ დროდადრო ჩამოტვირთე: `scp 'root@სერვერი:dashtaxi-backups/*' .`

აღდგენა: `gunzip -c ასლი.sql.gz | docker compose exec -T db psql -U postgres -d dash`

საიტის გათიშვაზე შეტყობინებისთვის დაამატე `https://dashtaxi.online/api/config` უფასო გარე მონიტორში (მაგ. UptimeRobot).

## ადმინ პანელი

შეკვეთები (რუკა, ხელით შექმნა, მძღოლზე მიბმა), მძღოლები (დოკუმენტები, პაროლი, ბალანსი), ადგილები (სოფლების ფიქსირებული ფასები,
ორიენტირები), პრომო კოდები, კომპანიები, ანგარიშები (CSV), პარამეტრები (დისპეტჩერის ნომერი, საკომისიო, ტარიფები, დაბლოკილი ნომრები).


## ფული და შეკვეთების განაწილება (ადმინი → პარამეტრები)

- **საკომისიო** ირიცხება მგზავრობის დასრულებისას. ყოველდღე მითითებულ საათზე გადაუხდელი მძღოლი ხაზიდან ვარდება, სანამ ადმინი გადახდას არ დაადასტურებს.
- **ფასიანი ლოდინი** და **გაუქმების საფასური** ჩართულია მხოლოდ მაშინ, როცა თანხა ჩაწერილია. საფასური ემატება მგზავრის შემდეგ ნაღდ შეკვეთას და ერიცხება მძღოლს, ვისაც გაუუქმეს.
- **ინვოისის შეკვეთაზე** მძღოლი ფულს არ იღებს, ამიტომ ფასი მის ბალანსზე ერიცხება.
- შეკვეთა ერთდროულად ერთ, ყველაზე ახლო თავისუფალ მძღოლს ეთავაზება.

## ნავიგაცია და მისამართები

- ნავიგატორი მძღოლის ეკრანშია: ქართული მითითებები, ზოლები, ხმა, დღე/ღამე, გზიდან გადახვევისას ახალი მარშრუტი.
- მისამართები OpenStreetMap-იდან საკუთარ ბაზაში იტვირთება: `./scripts/import-addresses.sh` (თვეში ერთხელ ავტომატურად).
- მარშრუტს საკუთარი OSRM ითვლის (`./scripts/setup-routing.sh`, მონაცემები `/root/dashtaxi-osrm`-ში); თუ არ მუშაობს, საჯარო სერვისი.
- საცობები ჩვენი მძღოლების სიჩქარეებიდან გამოითვლება: მონაკვეთზე მინიმუმ ორი მანქანა ბოლო 10 წუთში.
- რუკის ფილები: `VECTOR_TILES_URL` (ნაგულისხმევად OpenFreeMap).
