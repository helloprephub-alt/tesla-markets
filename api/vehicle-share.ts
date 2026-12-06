import { discountedVehiclePrice, models } from '../src/vehicle-catalog.js';
import { buildVehicleStructuredData, serializeJsonLd } from './_lib/seo-structured-data.js';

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
  const modelId = getOne(req.query?.modelId);
  const vehicle = models.find(item => item.id === modelId);

  if (!vehicle) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(404).send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>Vehicle not found | Tesla Markets</title></head><body><main><h1>Vehicle not found</h1><a href="/">Visit Tesla Markets</a></main></body></html>');
    return;
  }

  const canonical = PRODUCTION_SITE + '/vehicle/' + encodeURIComponent(vehicle.id);
  const target = site + '/?page=' + encodeURIComponent(vehicle.id);
  const displayName = vehicle.name.startsWith('Tesla ') ? vehicle.name : 'Tesla ' + vehicle.name;
  const pricedVariants = vehicle.variants.map(variant => ({
    name: variant.name, price: discountedVehiclePrice(variant.price, variant.discountPercent)
  })).filter((variant): variant is { name: string; price: number } => variant.price !== null);
  const firstPrice = pricedVariants[0]?.price;
  const priceText = firstPrice !== undefined ? 'Displayed starting offer: $' + firstPrice.toLocaleString('en-US') + ' USD.' : 'Pricing is available on request.';
  const description = [
    vehicle.subtitle + '.', priceText, vehicle.priceNote,
    vehicle.range, vehicle.performance, vehicle.drivetrain, ...vehicle.features
  ].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 240);
  const imagePath = vehicle.gallery[0] || '/icons/tesla-app-icon-512.png';
  const image = imagePath.startsWith('http://') || imagePath.startsWith('https://')
    ? imagePath
    : site + (imagePath.startsWith('/') ? imagePath : '/' + imagePath);
  const schemaType = ['model-3', 'model-y', 'roadster'].includes(vehicle.id) ? 'Car' as const : 'Vehicle' as const;
  const jsonLd = serializeJsonLd(buildVehicleStructuredData({
    name: displayName, category: vehicle.subtitle, description, image, schemaType, offers: pricedVariants
  }, canonical));

  const variantRows = vehicle.variants.map(variant => {
    const price = discountedVehiclePrice(variant.price, variant.discountPercent);
    return '<li><strong>' + escapeHtml(variant.name) + '</strong>: ' +
      (price !== null ? '$' + price.toLocaleString('en-US') + ' USD' : escapeHtml(variant.price)) +
      (variant.discountPercent ? ' (' + variant.discountPercent + '% catalogue discount)' : '') + '</li>';
  }).join('');
  const featureRows = vehicle.features.map(feature => '<li>' + escapeHtml(feature) + '</li>').join('');

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', robots);
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + escapeHtml(displayName + ' | Tesla Markets') + '</title>' +
    '<meta name="description" content="' + escapeHtml(description) + '">' +
    '<meta name="robots" content="' + robots + '">' +
    '<link rel="preload" as="image" href="' + escapeHtml(image) + '">' +
    '<link rel="canonical" href="' + escapeHtml(canonical) + '">' +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="Tesla Markets">' +
    '<meta property="og:title" content="' + escapeHtml(displayName) + '">' +
    '<meta property="og:description" content="' + escapeHtml(description) + '">' +
    '<meta property="og:url" content="' + escapeHtml(canonical) + '">' +
    '<meta property="og:image" content="' + escapeHtml(image) + '">' +
    '<meta property="og:image:alt" content="' + escapeHtml(displayName + ' vehicle photo') + '">' +
    '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="' + escapeHtml(displayName) + '">' +
    '<meta name="twitter:description" content="' + escapeHtml(description) + '"><meta name="twitter:image" content="' + escapeHtml(image) + '">' +
    '<script type="application/ld+json">' + jsonLd + '</script>' +
    '</head><body><main><header><h1>' + escapeHtml(displayName) + '</h1><p>' + escapeHtml(vehicle.subtitle) + '</p><p>' + escapeHtml(vehicle.priceNote) + '</p></header>' +
    '<section><h2>Available configurations</h2><ul>' + variantRows + '</ul></section>' +
    '<section><h2>Vehicle information</h2><dl>' +
    '<dt>Estimated range</dt><dd>' + escapeHtml(vehicle.range) + '</dd>' +
    '<dt>Performance</dt><dd>' + escapeHtml(vehicle.performance) + '</dd>' +
    '<dt>Drivetrain</dt><dd>' + escapeHtml(vehicle.drivetrain) + '</dd>' +
    '</dl></section>' +
    '<section><h2>Features and notes</h2><ul>' + featureRows + '</ul></section>' +
    '<figure><img src="' + escapeHtml(image) + '" alt="' + escapeHtml(displayName + ' vehicle photo') + '" fetchpriority="high" loading="eager" decoding="async" style="display:block;width:100%;max-width:100%;height:auto"></figure>' +
    '<p><a href="' + escapeHtml(target) + '">Open full vehicle details in Tesla Markets</a></p></main></body></html>';
  res.status(200).send(req.method === 'HEAD' ? '' : html);
}
