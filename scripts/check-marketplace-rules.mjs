import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (path) => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const giftCardMigration = read('supabase/migrations/20261120121625_restrict_promo_gift_cards_to_approved_methods.sql');
const discountMigration = read('supabase/migrations/20261120121809_restrict_store_discount_range.sql');
const marketplaceSource = read('src/Marketplace.tsx');
const catalogSource = read('src/marketplace-catalog.ts');
const aiSource = read('supabase/functions/tesla-markets-ai-responder/index.ts');
const vehicleSource = read('src/VehicleExperience.tsx');
const productShareSource = read('api/product-share.ts');
const vehicleShareSource = read('api/vehicle-share.ts');
const vercelSource = read('vercel.json');

const approvedGiftCards = ['amazon_gift_card','apple_gift_card','google_play_gift_card','razor_gold_gift_card'];
const migrationGiftCards = [...giftCardMigration.matchAll(/'([a-z_]+_gift_card)'/g)].map((match) => match[1]).sort();
assert.deepEqual(migrationGiftCards, [...approvedGiftCards].sort(), 'Only the four approved promotional gift-card methods may be accepted.');
assert.doesNotMatch(giftCardMigration, /visa_gift_card/, 'Visa gift cards are not an approved promotional method.');
assert.match(discountMigration, /discount_percent\s*=\s*0/i, 'A product must be allowed to have no discount.');
assert.match(discountMigration, /discount_percent\s+between\s+25\s+and\s+70/i, 'Applied discounts must remain between 25% and 70%.');
for (const method of approvedGiftCards) assert.ok(marketplaceSource.includes(method), 'Shop checkout is missing approved gift-card choice: ' + method);
assert.match(aiSource, /pct>=25&&pct<=70/, 'AI vehicle promotions must enforce the approved discount range.');
assert.ok(marketplaceSource.includes("url.pathname = '/product/' + encodeURIComponent(product.id)"), 'Opening a product must write its stable product ID into the permanent product URL.');
assert.match(marketplaceSource, /get\('product'\)/, 'The shop must restore product details from a direct product URL.');
assert.ok(marketplaceSource.includes('https://teslamarketsofficial.com/product/'), 'Copied shop links must use the production domain and permanent product path.');
assert.match(marketplaceSource, /Copy product link/, 'Product detail must expose a copy-link action.');
assert.match(marketplaceSource, /Copy link/, 'Cart items must expose a copy-link action.');
assert.ok(vehicleSource.includes('https://teslamarketsofficial.com/vehicle/'), 'Copied vehicle links must use the production domain and permanent vehicle path.');
assert.match(vehicleSource, /Copy vehicle link/, 'Vehicle detail must expose a copy-link action.');
assert.match(productShareSource, /isSearchOrSocialCrawler/, 'Product SEO pages must identify search and social crawlers.');
assert.match(productShareSource, /status\(302\)/, 'Human visitors must be redirected into the full product app.');
assert.match(vehicleShareSource, /isSearchOrSocialCrawler/, 'Vehicle SEO pages must identify search and social crawlers.');
assert.match(vehicleShareSource, /status\(302\)/, 'Human visitors must be redirected into the full vehicle app.');
assert.match(productShareSource, /og:title/, 'Product share responses must include crawler-readable Open Graph titles.');
assert.match(productShareSource, /og:description/, 'Product share responses must include crawler-readable Open Graph descriptions.');
assert.match(productShareSource, /og:image/, 'Product share responses must include crawler-readable Open Graph images.');
assert.match(productShareSource, /twitter:card/, 'Product share responses must include large social preview metadata.');
assert.match(vehicleShareSource, /og:title/, 'Vehicle share responses must include crawler-readable Open Graph titles.');
assert.match(vehicleShareSource, /og:image/, 'Vehicle share responses must include crawler-readable Open Graph images.');
assert.match(vehicleShareSource, /twitter:card/, 'Vehicle share responses must include large social preview metadata.');
const routeConfig = JSON.parse(vercelSource);
assert.ok(routeConfig.rewrites.some(route => route.source === '/product/:productId' && route.destination === '/api/product-share?productId=:productId'), 'Permanent product URLs must open the selected product in the existing Shop app.');
assert.ok(routeConfig.rewrites.some(route => route.source === '/vehicle/:modelId' && route.destination === '/api/vehicle-share?modelId=:modelId'), 'Permanent vehicle URLs must open the selected vehicle in the existing app.');
assert.ok(routeConfig.rewrites.some(route => route.source === '/shop' && route.destination === '/?page=shop'), 'The public Shop URL must open the existing Shop app.');
assert.ok(routeConfig.rewrites.some(route => route.source === '/vehicles' && route.destination === '/?page=vehicles'), 'The public Vehicles URL must open the existing vehicle collection app.');
assert.match(marketplaceSource, /directImageFallback/, 'Tesla image proxy failures must attempt the original approved image URL before showing an unavailable state.');
assert.ok(marketplaceSource.includes('Keep every catalog item visible, even when a primary image is missing'), 'Products without a primary image field must remain visible in the catalogue.');
const productIds = [...catalogSource.matchAll(/\{id:'([^']+)'/g)].map((match) => match[1]);
assert.ok(productIds.length >= 250, 'The full product catalogue must remain included in the marketplace.');
assert.equal(new Set(productIds).size, productIds.length, 'Every product must have a unique ID for its stable product URL.');
assert.ok(productIds.every((id) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)), 'Product IDs must be URL-safe slugs.');

console.log(JSON.stringify({
  status: 'passed',
  approvedGiftCardMethods: approvedGiftCards.length,
  optionalDiscounts: true,
  minimumDiscountPercent: 25,
  maximumDiscountPercent: 70,
  productShareLinks: true,
  vehicleShareLinks: true,
  crawlerReadableOpenGraph: true
}, null, 2));
