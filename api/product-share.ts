import { storeProducts, getDiscountedPrice } from '../src/marketplace-catalog.js';
import { buildProductStructuredData, serializeJsonLd } from './_lib/seo-structured-data.js';

type Request = { method?: string; query?: Record<string, string | string[] | undefined>; headers?: Record<string, string | string[] | undefined> };
type Response = { setHeader(name: string, value: string): void; status(code: number): Response; send(body: string): void };
const PRODUCTION_SITE = 'https://teslamarketsofficial.com';
const CANONICAL_HOSTS = new Set(['teslamarketsofficial.com', 'www.teslamarketsofficial.com']);
const getHost = (req: Request) => {
  const rawHost = req.headers?.['x-forwarded-host'] || req.headers?.host || '';
  return (Array.isArray(rawHost) ? rawHost[0] || '' : rawHost).split(',')[0].trim().toLowerCase();
};
const getSite = (req: Request) => {
  const host = getHost(req);
  if (CANONICAL_HOSTS.has(host)) return PRODUCTION_SITE;
  if (host.endsWith('.vercel.app') && /^[a-z0-9.-]+$/.test(host)) return 'https://' + host;
  return PRODUCTION_SITE;
};
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
const getOne = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] || '' : value || '';

export default function handler(req: Request, res: Response): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD'); res.status(405).send('Method not allowed'); return;
  }
  const host = getHost(req);
  const isProductionHost = CANONICAL_HOSTS.has(host);
  const site = getSite(req);
  const robots = isProductionHost ? 'index, follow, max-image-preview:large' : 'noindex, nofollow, noarchive';
  const productId = getOne(req.query?.productId);
  const product = storeProducts.find(item => item.id === productId);

  if (!product) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(404).send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>Product not found | Tesla Markets</title></head><body><main><h1>Product not found</h1><a href="/">Visit Tesla Markets</a></main></body></html>');
    return;
  }

  const canonical = PRODUCTION_SITE + '/product/' + encodeURIComponent(product.id);
  const target = site + '/?page=shop&product=' + encodeURIComponent(product.id);
  const price = getDiscountedPrice(product);
  const priceText = price !== null ? 'Listed price: $' + price.toLocaleString('en-US') + ' USD.' : 'Price on request.';
  const description = [product.description, product.category + '.', priceText].join(' ').replace(/\s+/g, ' ').slice(0, 240);
  const image = product.image || site + '/icons/tesla-app-icon-512.png';
  const jsonLd = price !== null ? serializeJsonLd(buildProductStructuredData({
    id: product.id, name: product.name, category: product.category, description, image, gallery: product.gallery
  }, canonical, price)) : '';

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', robots);
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + escapeHtml(product.name + ' | Tesla Markets') + '</title>' +
    '<meta name="description" content="' + escapeHtml(description) + '">' +
    '<meta name="robots" content="' + robots + '">' +
    '<link rel="canonical" href="' + escapeHtml(canonical) + '">' +
    '<meta property="og:type" content="product"><meta property="og:site_name" content="Tesla Markets">' +
    '<meta property="og:title" content="' + escapeHtml(product.name) + '">' +
    '<meta property="og:description" content="' + escapeHtml(description) + '">' +
    '<meta property="og:url" content="' + escapeHtml(canonical) + '">' +
    '<meta property="og:image" content="' + escapeHtml(image) + '">' +
    '<meta property="og:image:alt" content="' + escapeHtml(product.name + ' product photo') + '">' +
    '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="' + escapeHtml(product.name) + '">' +
    '<meta name="twitter:description" content="' + escapeHtml(description) + '"><meta name="twitter:image" content="' + escapeHtml(image) + '">' +
    (jsonLd ? '<script type="application/ld+json">' + jsonLd + '</script>' : '') +
    '</head><body><main><h1>' + escapeHtml(product.name) + '</h1><p>' + escapeHtml(product.category) + '</p><p>' + escapeHtml(description) + '</p>' +
    '<img src="' + escapeHtml(image) + '" alt="' + escapeHtml(product.name) + '" style="max-width:100%;height:auto">' +
    '<p><a href="' + escapeHtml(target) + '">Open full product details in Tesla Markets</a></p></main></body></html>';
  res.status(200).send(req.method === 'HEAD' ? '' : html);
}
