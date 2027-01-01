export default function sitemap() {
  return ['/', '/about', '/prices', '/rides', '/driver', '/terms'].map((path) => ({ url: `https://dashtaxi.online${path === '/' ? '' : path}` }));
}
