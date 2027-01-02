export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
export const fail = (status, message, extra) => { throw new HttpError(status, message, extra); };

// ბოლო მნიშვნელობა წერს ჩვენი პროქსი; წინა ნაწილი კლიენტს შეუძლია გააყალბოს.
export const clientIp = (req) => (req.headers.get('x-forwarded-for') || 'local').split(',').at(-1).trim();

const hits = (globalThis.__dtHits ??= new Map());
const MAX_KEYS = 50_000;
// უამრავი შემთხვევითი გასაღებით მეხსიერება არ უნდა გაივსოს. ჯერ ერთჯერადები იშლება,
// რომ შეტევის „დატბორვამ“ პაროლის გამოცნობის მთვლელი არ გაანულოს.
function trim(now) {
  for (const [k, v] of hits) if (v.until < now || v.n === 1) hits.delete(k);
  for (const k of hits.keys()) { if (hits.size <= MAX_KEYS / 2) break; hits.delete(k); }
}
export function rateLimit(key, max, windowMs) {
  const now = Date.now();
  if (hits.size >= MAX_KEYS) trim(now);
  key = key.slice(0, 120);
  let h = hits.get(key);
  if (!h || h.until < now) hits.set(key, (h = { n: 0, until: now + windowMs }));
  if (++h.n > max) fail(429, 'ძალიან ბევრი მოთხოვნა. ცოტა ხანში სცადე.');
}

function sameOrigin(req) {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  try { return new URL(origin).host === host; } catch { return false; }
}

// ლიმიტს გადაცილებული მოთხოვნა ბოლომდე აღარ იკითხება, რომ დიდმა ტანმა მეხსიერება არ აავსოს.
async function readText(req, limit) {
  const big = () => fail(413, 'ძალიან დიდი მოთხოვნა');
  if (Number(req.headers.get('content-length')) > limit) big();
  const chunks = [];
  let size = 0;
  for await (const chunk of req.body ?? []) {
    if ((size += chunk.length) > limit) big();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
// ბაზა NUL სიმბოლოს ვერ ინახავს.
const clean = (key, value) => {
  if (typeof value === 'string' && value.includes('\0')) throw new Error('nul');
  return value;
};

// ყველა API მარშრუტის საერთო გარსი: JSON პასუხი, შეცდომები, CSRF-ის დაცვა.
export function route(handler, { limit = 16_000 } = {}) {
  return async (req, ctx) => {
    try {
      let body = {};
      if (req.url.includes('%00')) fail(400, 'არასწორი მოთხოვნა');
      if (req.method === 'POST') {
        if (!sameOrigin(req)) fail(403, 'არასწორი წყარო');
        if (!req.headers.get('content-type')?.includes('application/json')) fail(415, 'საჭიროა JSON');
        const text = await readText(req, limit);
        try { body = JSON.parse(text || '{}', clean) ?? {}; } catch { fail(400, 'არასწორი JSON'); }
      }
      const params = ctx?.params ? await ctx.params : {};
      const out = await handler({ req, body, params, query: new URL(req.url).searchParams });
      return out instanceof Response ? out : Response.json(out ?? { ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message, ...e.extra }, { status: e.status });
      console.error(e);
      return Response.json({ error: 'სერვერის შეცდომა' }, { status: 500 });
    }
  };
}
