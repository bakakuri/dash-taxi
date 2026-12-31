// MapLibre-ს მუშა ფაილი ცალკე მოდულია და საიტიდან უნდა იტვირთებოდეს.
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('public/maplibre', { recursive: true });
for (const f of ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) {
  cpSync(`node_modules/maplibre-gl/dist/${f}`, `public/maplibre/${f}`);
}
