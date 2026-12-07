export type ProductSeoInput = {
  id: string; name: string; category: string; description: string; image: string; gallery?: string[];
};
export type ProductCommerceSeo = {
  availability?: string | null;
  shippingRate?: number | null;
  shippingCurrency?: string | null;
  shippingCountry?: string | null;
  returnCountry?: string | null;
  handlingMinDays?: number | null;
  handlingMaxDays?: number | null;
  transitMinDays?: number | null;
  transitMaxDays?: number | null;
  returnPolicyCategory?: string | null;
  merchantReturnDays?: number | null;
  returnMethod?: string | null;
  returnFees?: string | null;
  brandName?: string | null;
  sku?: string | null;
  gtin?: string | null;
  mpn?: string | null;
};
export type ProductReviewSeo = {
  ratingValue: number;
  reviewCount: number;
  latestReview?: { author: string; datePublished: string; reviewBody: string; ratingValue: number } | null;
};
export type VehicleSeoInput = {
  name: string; category: string; description: string; image: string;
  schemaType: 'Car' | 'Vehicle'; offers?: Array<{ name: string; price: number }>;
};

export function buildProductStructuredData(product: ProductSeoInput, canonicalUrl: string, price: number, commerce: ProductCommerceSeo = {}, reviewSummary?: ProductReviewSeo | null): Record<string, unknown> {
  if (!Number.isFinite(price) || price <= 0) throw new Error('Product structured data requires a valid published price.');
  const images = [...new Set([product.image, ...(product.gallery || [])].filter(Boolean))];
  const offer: Record<string, unknown> = { '@type': 'Offer', url: canonicalUrl, price, priceCurrency: 'USD' };
  if (commerce.availability) offer.availability = commerce.availability;
  if (commerce.shippingRate !== null && commerce.shippingRate !== undefined && commerce.shippingCurrency && commerce.shippingCountry && commerce.transitMinDays !== null && commerce.transitMinDays !== undefined && commerce.transitMaxDays !== null && commerce.transitMaxDays !== undefined) {
    offer.shippingDetails = {
      '@type': 'OfferShippingDetails',
      shippingRate: { '@type': 'MonetaryAmount', value: commerce.shippingRate, currency: commerce.shippingCurrency },
      shippingDestination: { '@type': 'DefinedRegion', addressCountry: commerce.shippingCountry },
      deliveryTime: { '@type': 'ShippingDeliveryTime',
        ...(commerce.handlingMinDays !== null && commerce.handlingMinDays !== undefined && commerce.handlingMaxDays !== null && commerce.handlingMaxDays !== undefined ? { handlingTime: { '@type': 'QuantitativeValue', minValue: commerce.handlingMinDays, maxValue: commerce.handlingMaxDays, unitCode: 'DAY' } } : {}),
        transitTime: { '@type': 'QuantitativeValue', minValue: commerce.transitMinDays, maxValue: commerce.transitMaxDays, unitCode: 'DAY' } }
    };
  }
  if (commerce.returnPolicyCategory && commerce.returnMethod && commerce.returnFees) {
    offer.hasMerchantReturnPolicy = {
      '@type': 'MerchantReturnPolicy',
      returnPolicyCategory: commerce.returnPolicyCategory,
      ...(commerce.merchantReturnDays !== null && commerce.merchantReturnDays !== undefined ? { merchantReturnDays: commerce.merchantReturnDays } : {}),
      returnMethod: commerce.returnMethod,
      returnFees: commerce.returnFees,
      ...(commerce.returnCountry ? { applicableCountry: commerce.returnCountry } : {})
    };
  }
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org', '@type': 'Product', name: product.name,
    image: images, description: product.description, productID: product.id,
    ...(commerce.sku ? { sku: commerce.sku } : {}), category: product.category,
    ...(commerce.brandName ? { brand: { '@type': 'Brand', name: commerce.brandName } } : {}), offers: offer
  };
  if (commerce.gtin) schema.gtin = commerce.gtin;
  if (commerce.mpn) schema.mpn = commerce.mpn;
  if (reviewSummary && reviewSummary.reviewCount > 0 && reviewSummary.ratingValue > 0) {
    schema.aggregateRating = { '@type': 'AggregateRating', ratingValue: reviewSummary.ratingValue, reviewCount: reviewSummary.reviewCount };
    if (reviewSummary.latestReview) schema.review = [{
      '@type': 'Review', author: { '@type': 'Person', name: reviewSummary.latestReview.author },
      datePublished: reviewSummary.latestReview.datePublished,
      reviewBody: reviewSummary.latestReview.reviewBody,
      reviewRating: { '@type': 'Rating', ratingValue: reviewSummary.latestReview.ratingValue, bestRating: 5, worstRating: 1 }
    }];
  }
  return schema;
}

export function buildVehicleStructuredData(vehicle: VehicleSeoInput, canonicalUrl: string, commerce: ProductCommerceSeo = {}, reviewSummary?: ProductReviewSeo | null): Record<string, unknown> {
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
    .map(offer => {
      const item: Record<string, unknown> = { '@type': 'Offer', name: offer.name, url: canonicalUrl, price: offer.price, priceCurrency: 'USD' };
      if (commerce.availability) item.availability = commerce.availability;
      if (commerce.shippingRate !== null && commerce.shippingRate !== undefined && commerce.shippingCurrency && commerce.shippingCountry && commerce.transitMinDays !== null && commerce.transitMinDays !== undefined && commerce.transitMaxDays !== null && commerce.transitMaxDays !== undefined) {
        item.shippingDetails = { '@type':'OfferShippingDetails', shippingRate:{'@type':'MonetaryAmount',value:commerce.shippingRate,currency:commerce.shippingCurrency}, shippingDestination:{'@type':'DefinedRegion',addressCountry:commerce.shippingCountry}, deliveryTime:{'@type':'ShippingDeliveryTime', ...(commerce.handlingMinDays!==null&&commerce.handlingMinDays!==undefined&&commerce.handlingMaxDays!==null&&commerce.handlingMaxDays!==undefined?{handlingTime:{'@type':'QuantitativeValue',minValue:commerce.handlingMinDays,maxValue:commerce.handlingMaxDays,unitCode:'DAY'}}:{}), transitTime:{'@type':'QuantitativeValue',minValue:commerce.transitMinDays,maxValue:commerce.transitMaxDays,unitCode:'DAY'}} };
      }
      if (commerce.returnPolicyCategory && commerce.returnMethod && commerce.returnFees) item.hasMerchantReturnPolicy = { '@type':'MerchantReturnPolicy', returnPolicyCategory:commerce.returnPolicyCategory, ...(commerce.merchantReturnDays!==null&&commerce.merchantReturnDays!==undefined?{merchantReturnDays:commerce.merchantReturnDays}:{}), returnMethod:commerce.returnMethod, returnFees:commerce.returnFees, ...(commerce.returnCountry?{applicableCountry:commerce.returnCountry}:{}) };
      return item;
    });
  if (offers.length === 1) schema.offers = offers[0];
  else if (offers.length > 1) schema.offers = offers;
  if (reviewSummary && reviewSummary.reviewCount > 0 && reviewSummary.ratingValue > 0) {
    schema.aggregateRating = { '@type':'AggregateRating', ratingValue:reviewSummary.ratingValue, reviewCount:reviewSummary.reviewCount };
    if (reviewSummary.latestReview) schema.review = [{ '@type':'Review', author:{'@type':'Person',name:reviewSummary.latestReview.author}, datePublished:reviewSummary.latestReview.datePublished, reviewBody:reviewSummary.latestReview.reviewBody, reviewRating:{'@type':'Rating',ratingValue:reviewSummary.latestReview.ratingValue,bestRating:5,worstRating:1} }];
  }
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
