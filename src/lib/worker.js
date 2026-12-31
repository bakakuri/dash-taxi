// სერვერის საკუთარი „საათი“: დახურული ეკრანებისასაც ვადები, განაწილება და შეტყობინებები მუშაობს.
import { tick } from './dispatch.js';
import { flush } from './push.js';

export function start() {
  if (globalThis.__dtWorker || !process.env.DATABASE_URL) return;
  let busy = false;
  globalThis.__dtWorker = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await tick(); await flush(); } catch (e) { console.error('worker:', e.message); } finally { busy = false; }
  }, 2000);
}
