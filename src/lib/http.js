export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
export const fail = (status, message, extra) => { throw new HttpError(status, message, extra); };

export const clientIp = (req) => (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();

const hits = (globalThis.__dtHits ??= new Map());
export function rateLimit(key, max, windowMs) {
  const now = Date.now();
  if (hits.size > 10000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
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

// ყველა API მარშრუტის საერთო გარსი: JSON პასუხი, შეცდომები, CSRF-ის დაცვა.
export function route(handler, { limit = 4000 } = {}) {
  return async (req, ctx) => {
    try {
      let body = {};
      if (req.method === 'POST') {
        if (!sameOrigin(req)) fail(403, 'არასწორი წყარო');
        if (!req.headers.get('content-type')?.includes('application/json')) fail(415, 'საჭიროა JSON');
        const text = await req.text();
        if (text.length > limit) fail(413, 'ძალიან დიდი მოთხოვნა');
        try { body = JSON.parse(text || '{}') ?? {}; } catch { fail(400, 'არასწორი JSON'); }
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
