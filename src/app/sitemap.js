export default function sitemap() {
  return ['/', '/prices', '/rides', '/driver', '/terms'].map((path) => ({ url: `https://dashtaxi.online${path === '/' ? '' : path}` }));
}
