import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');
const index = read('index.html');
const app = read('src/App.tsx');
const marketplace = read('src/Marketplace.tsx');
const productShare = read('api/product-share.ts');
const vehicleShare = read('api/vehicle-share.ts');
const sharedVehicleSlugs = read('src/public-vehicle-slugs.ts');
const sitemap = read('api/sitemap.ts');
const vercel = JSON.parse(read('vercel.json'));
const robots = read('public/robots.txt');
const manifest = JSON.parse(read('public/manifest.webmanifest'));

assert.ok(index.includes('<title>Tesla Markets | Shop Tesla Vehicles, Accessories &amp; Apparel</title>'));
assert.ok(index.includes('Explore Tesla vehicles, accessories, clothing and lifestyle products at Tesla Markets.'));
assert.ok(index.includes('"@type": "WebSite"'));
assert.ok(index.includes('"name": "Tesla Markets"'));
assert.ok(index.includes('<link rel="canonical" href="https://teslamarketsofficial.com/" />'));
assert.ok(!/vehicle enquiries|send an enquiry/i.test(index), 'Homepage metadata must not use enquiry-led wording.');

for (const route of ['/shop', '/vehicles', '/market-information', '/how-it-works', '/about', '/contact', '/faqs']) {
  assert.ok(app.includes(route), 'App route metadata is missing ' + route);
}
assert.ok(app.includes('noindex,nofollow'));
assert.ok(app.includes('index,follow,max-image-preview:large'));
assert.ok(app.includes('window.history.pushState({}, \'\', nextPath)'), 'Public navigation must preserve crawlable paths.');
assert.ok(app.includes('const previousPath = PAGE_PATHS[previous]'), 'In-app back navigation must preserve crawlable paths.');
assert.ok(app.includes("page === 'admin' ? 'Tesla Markets Admin | Private Management'"), 'Preserve the admin browser title.');
assert.ok(app.includes("const vehiclePrefix = 'vehicle/'") && app.includes('path.startsWith(vehiclePrefix)'), 'Direct vehicle URLs must resolve in the app.');
assert.ok(app.includes("path.startsWith('product/')"), 'Product URLs must resolve in the shop.');
assert.ok(marketplace.includes("'/product/'"));
assert.ok(marketplace.includes("'/shop'"));
assert.ok(marketplace.includes("canonical.href = canonicalUrl"));
assert.ok(productShare.includes('<script type="application/ld+json">'));
assert.ok(productShare.includes("'@type': 'Product'"));
assert.ok(vehicleShare.includes('<script type="application/ld+json">'));
assert.ok(vehicleShare.includes('export const vehicleSlugs = publicVehicleSlugs'));
assert.ok(sitemap.includes("publicVehicleSlugs as vehicleSlugs"));
assert.ok(sitemap.includes('storeProducts'));
assert.ok(sitemap.includes('vehicleSlugs'));
assert.ok(sitemap.includes("application/xml; charset=utf-8"));
assert.ok(vercel.rewrites.some(route => route.source === '/sitemap.xml' && route.destination === '/api/sitemap'));
assert.ok(robots.includes('Disallow: /admin'));
assert.ok(robots.includes('Sitemap: https://teslamarketsofficial.com/sitemap.xml'));
assert.ok(/accessories, clothing, lifestyle products/i.test(manifest.description));
assert.equal(existsSync('public/sitemap.xml'), false, 'Static sitemap must be removed so Vercel can route to the dynamic sitemap API.');

console.log('SEO source checks passed.');
