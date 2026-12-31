// საკუთარი რუკის ფილები: ერთი PMTiles ფაილი, რომელსაც scripts/setup-tiles.sh აგებს.
import { open, stat } from 'node:fs/promises';
import { PMTiles } from 'pmtiles';

const FILE = () => process.env.TILES_FILE || '/tiles/georgia.pmtiles';

// ფაილის განახლებისას (თვეში ერთხელ) თავიდან იხსნება. null = ჯერ არ არის აგებული.
export async function tileArchive() {
  const path = FILE();
  const s = await stat(/*turbopackIgnore: true*/ path).catch(() => null);
  if (!s?.size) return null;
  const key = `${path}:${s.mtimeMs}:${s.size}`;
  const cache = globalThis.__dtTiles;
  if (cache?.key === key) return cache.ready;
  const ready = open(/*turbopackIgnore: true*/ path, 'r').then((handle) => {
    const source = {
      getKey: () => key,
      async getBytes(offset, length) {
        const buf = Buffer.alloc(length);
        const { bytesRead } = await handle.read(buf, 0, length, offset);
        return { data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + bytesRead) };
      },
    };
    // ძველ ფაილს მიმდინარე მოთხოვნები კიდევ კითხულობს.
    cache?.ready.then((old) => setTimeout(() => old.handle.close().catch(() => {}), 30_000)).catch(() => {});
    return { handle, archive: new PMTiles(source) };
  });
  globalThis.__dtTiles = { key, ready };
  ready.catch(() => { globalThis.__dtTiles = undefined; });
  return ready;
}
