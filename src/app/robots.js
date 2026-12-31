export default function robots() {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/api/', '/order/', '/share/', '/history', '/poster', '/rides/'] }],
    sitemap: 'https://dashtaxi.online/sitemap.xml',
  };
}
