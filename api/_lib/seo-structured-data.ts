export type ProductSeoInput = {
  id: string; name: string; category: string; description: string; image: string; gallery?: string[];
};
export type VehicleSeoInput = {
  name: string; category: string; description: string; image: string;
  schemaType: 'Car' | 'Vehicle'; offers?: Array<{ name: string; price: number }>;
};

export function buildProductStructuredData(product: ProductSeoInput, canonicalUrl: string, price: number): Record<string, unknown> {
  if (!Number.isFinite(price) || price <= 0) throw new Error('Product structured data requires a valid published price.');
  const images = [...new Set([product.image, ...(product.gallery || [])].filter(Boolean))];
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    image: images,
    description: product.description,
    productID: product.id,
    category: product.category,
    offers: { '@type': 'Offer', url: canonicalUrl, price, priceCurrency: 'USD' }
  };
}

export function buildVehicleStructuredData(vehicle: VehicleSeoInput, canonicalUrl: string): Record<string, unknown> {
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': ['Product', vehicle.schemaType],
    name: vehicle.name,
    image: [vehicle.image],
    description: vehicle.description,
    category: vehicle.category,
    brand: { '@type': 'Brand', name: 'Tesla' },
    url: canonicalUrl
  };
  const offers = (vehicle.offers || [])
    .filter(offer => Number.isFinite(offer.price) && offer.price > 0)
    .map(offer => ({ '@type': 'Offer', name: offer.name, url: canonicalUrl, price: offer.price, priceCurrency: 'USD' }));
  if (offers.length === 1) schema.offers = offers[0];
  else if (offers.length > 1) schema.offers = offers;
  return schema;
}

export function serializeJsonLd(value: unknown): string {
  const json = JSON.stringify(value);
  if (typeof json !== 'string') throw new Error('Could not serialize structured data.');
  return json
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .split(String.fromCharCode(0x2028)).join('\\u2028')
    .split(String.fromCharCode(0x2029)).join('\\u2029');
}

export function buildSitemapXml(paths: string[], site: string): string {
  const base = site.endsWith('/') ? site.slice(0, -1) : site;
  const uniquePaths = [...new Set(paths.map(path => path.startsWith('/') ? path : '/' + path))];
  const urls = uniquePaths.map(path => {
    if (path.startsWith('//') || path.includes('://') || path.includes('\\') || path.includes('?') || path.includes('#')) {
      throw new Error('Sitemap entries must be local canonical paths without query strings or fragments.');
    }
    const loc = (base + path)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
    return '  <url><loc>' + loc + '</loc></url>';
  }).join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls + '\n</urlset>\n';
}
