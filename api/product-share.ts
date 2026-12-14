import { truncateMetaDescription } from './_lib/meta-description.js';
import { buildVisitTrackingScript } from './_lib/visit-tracking.js';
import { storeProducts, getDiscountedPrice } from '../src/marketplace-catalog.js';
import { buildProductStructuredData, serializeJsonLd } from './_lib/seo-structured-data.js';
import { createClient } from '@supabase/supabase-js';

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
const isSearchOrSocialCrawler = (req: Request) => {
  const raw = req.headers?.['user-agent'] || '';
  const userAgent = Array.isArray(raw) ? raw[0] || '' : raw;
  return /googlebot|google-inspectiontool|bingbot|duckduckbot|yandexbot|baiduspider|facebookexternalhit|facebot|twitterbot|linkedinbot|slackbot|discordbot|whatsapp|telegrambot|pinterestbot|applebot|redditbot/i.test(userAgent);
};
const uniqueImages = (product: { image?: string; gallery?: string[] }) =>
  [...new Set([product.image, ...(product.gallery || [])].filter((value): value is string => Boolean(value)))];

function getProductBuyingGuidance(product: typeof storeProducts[number]): string {
  switch (product.department) {
    case 'Apparel':
      return 'Before ordering, compare the available sizes with the seller’s current size chart and confirm garment measurements, fit, fabric composition, care instructions, colour and stock. A size shown in the catalogue is not a guarantee that it is currently available.';
    case 'Lifestyle':
      return 'Before ordering, confirm the item’s dimensions, capacity, materials, care instructions, included components and packaging. For drinkware and travel items, verify any dishwasher, microwave or insulation claims against the current seller listing rather than assuming them from the product name.';
    case 'Vehicle Accessories':
      return 'Before ordering, confirm the exact vehicle model, model year, trim, regional version and mounting compatibility. Ask whether installation is required, which hardware is included, and whether the accessory affects sensors, cameras, safety systems or the vehicle warranty.';
    case 'EV Charging':
      return 'Before ordering, verify the connector standard, vehicle inlet compatibility, available electrical supply, circuit requirements, cable reach and installation location. Confirm charging speed for the specific vehicle and have fixed electrical equipment assessed and installed by a qualified professional.';
    case 'Solar & Energy':
      return 'Before ordering, confirm the system configuration, site requirements, local grid rules, inverter compatibility, installation certification, warranty and regional availability. Solar and home-energy equipment normally requires a site-specific assessment; request a written design and installation quotation.';
    case 'Batteries & Inverters':
      return 'Before ordering, compare battery chemistry, nominal voltage, usable capacity, continuous and peak output, inverter compatibility, battery-management requirements, installation certification and warranty. Ask a qualified installer to confirm that the complete system is suitable for the intended load and location.';
    default:
      return 'Confirm the exact product specification, included components, compatibility, current stock, delivery destination, total landed price and applicable return terms with the seller before ordering.';
  }
}

export default async function handler(req: Request, res: Response): Promise<void> {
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
  if (req.method === 'GET' && !isSearchOrSocialCrawler(req)) {
    res.setHeader('Location', target);
    res.setHeader('Cache-Control', 'no-store');
    res.status(302).send('Redirecting to the product in Tesla Markets.');
    return;
  }
  const price = getDiscountedPrice(product);
  const originalPrice = product.originalPrice;
  const discountPercent = price !== null && originalPrice > price
    ? Math.round((originalPrice - price) / originalPrice * 100)
    : 0;
  const sizeText = product.sizes?.length ? 'Available sizes: ' + product.sizes.join(', ') + '.' : '';
  const priceText = price !== null ? 'Current catalogue price: $' + price.toLocaleString('en-US') + ' USD.' : 'Price on request.';
  const description = truncateMetaDescription([
    product.description,
    product.department + ' collection.',
    product.category + '.',
    priceText,
    discountPercent ? 'Catalogue discount: ' + discountPercent + ' percent.' : '',
    sizeText,
    product.availability
  ].filter(Boolean).join(' '));
  const image = product.image || site + '/icons/tesla-app-icon-512.png';
  const images = uniqueImages(product);
  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY;
  let commerce: Record<string, any> = {};
  let reviewSummary: any = null;
  let latestReview: any = null;
  if (supabaseUrl && supabaseAnonKey) {
    try {
      const db = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const [commerceResult, summaryResult, reviewResult] = await Promise.all([
        db.from('product_commerce_metadata').select('availability,shipping_rate,shipping_currency,shipping_country,handling_min_days,handling_max_days,transit_min_days,transit_max_days,return_policy_category,merchant_return_days,return_method,return_fees,return_country,brand_name,sku,gtin,mpn').eq('product_id', product.id).maybeSingle(),
        db.from('product_review_summaries').select('review_count,rating_value').eq('product_id', product.id).maybeSingle(),
        db.from('customer_reviews').select('customer_name,review_date,review_text,rating').eq('product_id', product.id).eq('status', 'published').order('review_date', { ascending: false }).limit(1).maybeSingle()
      ]);
      commerce = {
        availability: commerceResult.data?.availability,
        shippingRate: commerceResult.data?.shipping_rate,
        shippingCurrency: commerceResult.data?.shipping_currency,
        shippingCountry: commerceResult.data?.shipping_country,
        returnCountry: commerceResult.data?.return_country,
        handlingMinDays: commerceResult.data?.handling_min_days,
        handlingMaxDays: commerceResult.data?.handling_max_days,
        transitMinDays: commerceResult.data?.transit_min_days,
        transitMaxDays: commerceResult.data?.transit_max_days,
        returnPolicyCategory: commerceResult.data?.return_policy_category,
        merchantReturnDays: commerceResult.data?.merchant_return_days,
        returnMethod: commerceResult.data?.return_method,
        returnFees: commerceResult.data?.return_fees,
        brandName: commerceResult.data?.brand_name,
        sku: commerceResult.data?.sku || product.id,
        gtin: commerceResult.data?.gtin,
        mpn: commerceResult.data?.mpn
      };
      reviewSummary = summaryResult.data ? {
        reviewCount: Number(summaryResult.data.review_count || 0),
        ratingValue: Number(summaryResult.data.rating_value || 0),
        latestReview: reviewResult.data ? {
          author: reviewResult.data.customer_name,
          datePublished: reviewResult.data.review_date,
          reviewBody: reviewResult.data.review_text,
          ratingValue: Number(reviewResult.data.rating)
        } : null
      } : null;
      if (commerceResult.error || summaryResult.error || reviewResult.error) {
        console.warn('[product-share] Optional review/commerce metadata unavailable.');
      }
    } catch (error) {
      console.warn('[product-share] Optional SEO data could not be loaded:', error instanceof Error ? error.message : 'unknown error');
    }
  }
  const jsonLd = price !== null ? serializeJsonLd(buildProductStructuredData({
    id: product.id, name: product.name, category: product.category,
    description: [product.description, product.category].filter(Boolean).join(' '),
    image, gallery: product.gallery
  }, canonical, price, commerce, reviewSummary)) : '';
  const reviewHtml = reviewSummary?.reviewCount > 0
    ? '<section><h2>Customer reviews</h2><p><strong>' + escapeHtml(String(reviewSummary.ratingValue)) + ' out of 5</strong> from ' + Number(reviewSummary.reviewCount).toLocaleString('en-US') + ' published reviews</p>' + (latestReview ? '<article><h3>' + escapeHtml(latestReview.customer_name) + '</h3><p>' + escapeHtml(latestReview.review_text) + '</p><p>' + Number(latestReview.rating) + ' out of 5 · ' + escapeHtml(latestReview.review_date) + '</p></article>' : '') + '</section>'
    : '';

  const galleryHtml = images.map((src, index) =>
    '<figure><img src="' + escapeHtml(src) + '" alt="' + escapeHtml(product.name + (index ? ' product view ' + (index + 1) : '')) + '" style="max-width:100%;height:auto"></figure>'
  ).join('');
  const details = [
    '<dt>Collection</dt><dd>' + escapeHtml(product.department) + '</dd>',
    '<dt>Category</dt><dd>' + escapeHtml(product.category) + '</dd>',
    '<dt>Original catalogue price</dt><dd>$' + originalPrice.toLocaleString('en-US') + ' USD</dd>',
    price !== null ? '<dt>Current catalogue price</dt><dd>$' + price.toLocaleString('en-US') + ' USD</dd>' : '',
    discountPercent ? '<dt>Catalogue discount</dt><dd>' + discountPercent + '%</dd>' : '',
    sizeText ? '<dt>Listed sizes</dt><dd>' + escapeHtml(product.sizes!.join(', ')) + '</dd>' : '',
    '<dt>Availability</dt><dd>' + escapeHtml(product.availability) + '</dd>',
    '<dt>Listing reference</dt><dd>' + escapeHtml(product.sourceLabel) + '</dd>'
  ].filter(Boolean).join('');

  const sourceLink = product.sourceUrl
    ? '<p><a href="' + escapeHtml(product.sourceUrl) + '" rel="nofollow noopener noreferrer">View original product reference</a></p>'
    : '';

  const relatedProducts = storeProducts
    .filter(item => item.id !== product.id && item.department === product.department)
    .sort((a, b) => Number(b.category === product.category) - Number(a.category === product.category))
    .slice(0, 4);
  const relatedHtml = relatedProducts.length
    ? '<section><h2>More from ' + escapeHtml(product.department) + '</h2><ul>' +
      relatedProducts.map(item => '<li><a href="/product/' + encodeURIComponent(item.id) + '">' + escapeHtml(item.name) + '</a> — ' + escapeHtml(item.description) + '</li>').join('') +
      '</ul></section>'
    : '';
  const breadcrumbHtml = '<nav aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li><a href="/shop">Shop</a></li><li>' + escapeHtml(product.department) + '</li><li aria-current="page">' + escapeHtml(product.name) + '</li></ol></nav>';

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600');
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
    '</head><body><main>' + breadcrumbHtml + '<header><h1>' + escapeHtml(product.name) + '</h1><p>' + escapeHtml(product.description) + '</p></header>' +
    '<section><h2>Product photographs</h2>' + galleryHtml + '</section>' +
    '<section><h2>Product information</h2><dl>' + details + '</dl></section>' +
    '<section><h2>What to check before ordering</h2><p>' + escapeHtml(getProductBuyingGuidance(product)) + '</p><p>Confirm the current catalogue price, shipping destination, taxes, delivery estimate, return conditions and seller identity in a written order summary before payment.</p></section>' +
    '<p><a href="/shop">Browse the full product catalogue</a></p>' + relatedHtml + sourceLink + reviewHtml +
    '<footer><p>Tesla Markets is independently operated and is not affiliated with or endorsed by Tesla, Inc.</p></footer>' +
    '<p><a href="' + escapeHtml(target) + '">Open full product details in Tesla Markets</a></p></main>' + buildVisitTrackingScript('product:' + product.id) + '</body></html>';
  res.status(200).send(req.method === 'HEAD' ? '' : html);
}
