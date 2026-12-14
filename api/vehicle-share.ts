import { truncateMetaDescription } from './_lib/meta-description.js';
import { buildVisitTrackingScript } from './_lib/visit-tracking.js';
import { discountedVehiclePrice, models } from '../src/vehicle-catalog.js';
import { buildVehicleStructuredData, serializeJsonLd } from './_lib/seo-structured-data.js';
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
function getVehicleBuyingGuidance(vehicle: typeof models[number]): string {
  switch (vehicle.id) {
    case 'model-y':
      return 'When comparing Model Y configurations, check seating and cargo needs, drive configuration, wheel choice, range estimate, charging access and the equipment included in the exact trim. Confirm model year and regional specification because features and available configurations can vary by market.';
    case 'model-3':
      return 'When comparing Model 3 configurations, check the exact trim, rear-wheel or all-wheel drive, wheel selection, range estimate, acceleration specification and included interior or software features. Confirm the model year and market-specific equipment before comparing catalogue prices.';
    case 'cybertruck':
      return 'When comparing Cybertruck configurations, verify the exact trim, battery and range claims, wheel and tyre package, towing or payload requirements, charging compatibility and local road-registration rules. Confirm dimensions, delivery-market eligibility and the equipment included in the quoted configuration.';
    case 'roadster':
      return 'For Roadster enquiries, distinguish announced or estimated specifications from a confirmed production configuration. Ask for current manufacturer documentation, production status, order eligibility, delivery-market availability and a written quotation. Do not treat an indicative catalogue price or estimated specification as a confirmed offer.';
    case 'semi':
      return 'For Semi fleet enquiries, assess the route profile, payload, operating climate, depot charging capacity, turnaround time, energy supply and local heavy-vehicle regulations. Request a fleet-specific operating and charging assessment, confirmed vehicle specification, service coverage and a written commercial quotation.';
    default:
      return 'Compare the exact trim, model year, drivetrain, range estimate, included equipment, charging compatibility and regional availability. Request a current written quotation that identifies the seller, vehicle condition, taxes, delivery terms and warranty.';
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
  if (req.method === 'GET' && !isSearchOrSocialCrawler(req)) {
    res.setHeader('Location', target);
    res.setHeader('Cache-Control', 'no-store');
    res.status(302).send('Redirecting to the vehicle in Tesla Markets.');
    return;
  }
  const displayName = vehicle.name.startsWith('Tesla ') ? vehicle.name : 'Tesla ' + vehicle.name;
  const pricedVariants = vehicle.variants.map(variant => ({
    name: variant.name, price: discountedVehiclePrice(variant.price, variant.discountPercent)
  })).filter((variant): variant is { name: string; price: number } => variant.price !== null);
  const firstPrice = pricedVariants[0]?.price;
  const priceText = firstPrice !== undefined ? 'Displayed starting offer: $' + firstPrice.toLocaleString('en-US') + ' USD.' : 'Pricing is available on request.';
  const description = truncateMetaDescription([
    vehicle.subtitle + '.', priceText, vehicle.priceNote,
    vehicle.range, vehicle.performance, vehicle.drivetrain, ...vehicle.features
  ].filter(Boolean).join(' '));
  const imagePath = vehicle.gallery[0] || '/icons/tesla-app-icon-512.png';
  const image = imagePath.startsWith('http://') || imagePath.startsWith('https://')
    ? imagePath
    : site + (imagePath.startsWith('/') ? imagePath : '/' + imagePath);
  const schemaType = ['model-3', 'model-y', 'roadster'].includes(vehicle.id) ? 'Car' as const : 'Vehicle' as const;
  let commerce: Record<string, any> = {};
  let reviewSummary: any = null;
  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY;
  if (supabaseUrl && supabaseAnonKey) {
    try {
      const db = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const [commerceResult, summaryResult, reviewResult] = await Promise.all([
        db.from('product_commerce_metadata')
        .select('availability,shipping_rate,shipping_currency,shipping_country,handling_min_days,handling_max_days,transit_min_days,transit_max_days,return_policy_category,merchant_return_days,return_method,return_fees,return_country')
        .eq('product_id', vehicle.id).maybeSingle(),
        db.from('product_review_summaries').select('review_count,rating_value').eq('product_id',vehicle.id).maybeSingle(),
        db.from('customer_reviews').select('customer_name,review_date,review_text,rating').eq('product_id',vehicle.id).eq('status','published').order('review_date',{ascending:false}).limit(1).maybeSingle()
      ]);
      if (commerceResult.error || summaryResult.error || reviewResult.error) console.warn('[vehicle-share] Optional SEO metadata unavailable.');
      const data=commerceResult.data;
      commerce = {
        availability:data?.availability,shippingRate:data?.shipping_rate,shippingCurrency:data?.shipping_currency,
        shippingCountry:data?.shipping_country,handlingMinDays:data?.handling_min_days,handlingMaxDays:data?.handling_max_days,
        transitMinDays:data?.transit_min_days,transitMaxDays:data?.transit_max_days,
        returnPolicyCategory:data?.return_policy_category,merchantReturnDays:data?.merchant_return_days,
        returnMethod:data?.return_method,returnFees:data?.return_fees,returnCountry:data?.return_country
      };
      reviewSummary = summaryResult.data ? { reviewCount:Number(summaryResult.data.review_count||0), ratingValue:Number(summaryResult.data.rating_value||0), latestReview:reviewResult.data?{author:reviewResult.data.customer_name,datePublished:reviewResult.data.review_date,reviewBody:reviewResult.data.review_text,ratingValue:Number(reviewResult.data.rating)}:null } : null;
    } catch (error) { console.warn('[vehicle-share] Optional commerce metadata could not be loaded:', error instanceof Error ? error.message : 'unknown error'); }
  }
  const jsonLd = serializeJsonLd(buildVehicleStructuredData({
    name: displayName, category: vehicle.subtitle, description, image, schemaType, offers: pricedVariants
  }, canonical, commerce, reviewSummary));

  const reviewHtml = reviewSummary?.reviewCount > 0
    ? '<section><h2>Customer reviews</h2><p><strong>' + Number(reviewSummary.ratingValue).toFixed(2) + ' out of 5</strong> from ' + Number(reviewSummary.reviewCount).toLocaleString('en-US') + ' published reviews</p>' + (reviewSummary.latestReview ? '<article><h3>' + escapeHtml(reviewSummary.latestReview.author) + '</h3><p>' + escapeHtml(reviewSummary.latestReview.reviewBody) + '</p><p>' + Number(reviewSummary.latestReview.ratingValue) + ' out of 5 · ' + escapeHtml(reviewSummary.latestReview.datePublished) + '</p></article>' : '') + '</section>'
    : '';

  const variantRows = vehicle.variants.map(variant => {
    const price = discountedVehiclePrice(variant.price, variant.discountPercent);
    return '<li><strong>' + escapeHtml(variant.name) + '</strong>: ' +
      (price !== null ? '$' + price.toLocaleString('en-US') + ' USD' : escapeHtml(variant.price)) +
      (variant.discountPercent ? ' (' + variant.discountPercent + '% catalogue discount)' : '') + '</li>';
  }).join('');
  const featureRows = vehicle.features.map(feature => '<li>' + escapeHtml(feature) + '</li>').join('');

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', robots);
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + escapeHtml(displayName + ' | Tesla Markets') + '</title>' +
    '<meta name="description" content="' + escapeHtml(description) + '">' +
    '<meta name="robots" content="' + robots + '">' +
    '<link rel="canonical" href="' + escapeHtml(canonical) + '">' +
    '<link rel="preload" as="image" href="' + escapeHtml(image) + '" fetchpriority="high">' +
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
    '<section><h2>What to compare for this vehicle</h2><p>' + escapeHtml(getVehicleBuyingGuidance(vehicle)) + '</p><p>Before making an enquiry, request a current written quote identifying the exact trim, configuration, destination charges, taxes, delivery timing, warranty and selling entity. Catalogue prices and estimated specifications are for comparison and must be reconfirmed.</p></section>' + reviewHtml +
    '<figure><img src="' + escapeHtml(image) + '" alt="' + escapeHtml(displayName + ' vehicle photo') + '" fetchpriority="high" loading="eager" decoding="async" style="max-width:100%;height:auto"></figure>' +
    '<footer><p>Tesla Markets is independently operated and is not affiliated with or endorsed by Tesla, Inc.</p></footer>' +
    '<p><a href="' + escapeHtml(target) + '">Open full vehicle details in Tesla Markets</a></p></main>' + buildVisitTrackingScript('vehicle:' + vehicle.id) + '</body></html>';
  res.status(200).send(req.method === 'HEAD' ? '' : html);
}
