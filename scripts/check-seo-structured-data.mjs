import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const loadTs = async path => {
  const source = fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
  }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));
};

const catalog = await loadTs('../src/marketplace-catalog.ts');
const vehicles = await loadTs('../src/vehicle-catalog.ts');
const seo = await loadTs('../api/_lib/seo-structured-data.ts');
const site = 'https://teslamarketsofficial.com';
assert.ok(catalog.storeProducts.length > 0, 'Published product catalogue must not be empty.');
assert.equal(new Set(catalog.storeProducts.map(p => p.id)).size, catalog.storeProducts.length, 'Published product IDs must be unique.');
assert.equal(vehicles.models.length, 5, 'There must be exactly five known vehicle routes.');

for (const product of catalog.storeProducts) {
  const price = catalog.getDiscountedPrice(product);
  assert.ok(Number.isFinite(price) && price > 0, 'Published product price must be valid: ' + product.id);
  const url = site + '/product/' + encodeURIComponent(product.id);
  const schema = seo.buildProductStructuredData(product, url, price);
  assert.equal(schema['@type'], 'Product');
  assert.equal(schema.productID, product.id);
  assert.equal(schema.offers.price, price, 'Product JSON-LD price must equal the catalogue sale price.');
  assert.equal(schema.offers.priceCurrency, 'USD');
  assert.equal(schema.offers.url, url);
  assert.ok(!('availability' in schema.offers), 'Do not claim stock availability.');
  assert.ok(!('aggregateRating' in schema) && !('review' in schema), 'Do not invent ratings or reviews.');
  JSON.parse(seo.serializeJsonLd(schema));
}

for (const vehicle of vehicles.models) {
  const offers = vehicle.variants.map(v => ({ name: v.name, price: vehicles.discountedVehiclePrice(v.price, v.discountPercent) }))
    .filter(v => v.price !== null);
  const vehicleType = ['model-3','model-y','roadster'].includes(vehicle.id) ? 'Car' : 'Vehicle';
  const schema = seo.buildVehicleStructuredData({
    name: 'Tesla ' + vehicle.name, category: vehicle.subtitle, description: vehicle.priceNote,
    image: site + vehicle.gallery[0], schemaType: vehicleType, offers
  }, site + '/vehicle/' + encodeURIComponent(vehicle.id));
  assert.deepEqual(schema['@type'], ['Product', vehicleType]);
  assert.ok(Array.isArray(schema.offers) || schema.offers?.['@type'] === 'Offer');
  assert.ok(!(Array.isArray(schema.offers) ? schema.offers : [schema.offers]).some(o => o && 'availability' in o));
  JSON.parse(seo.serializeJsonLd(schema));
}

const completeCommerce = {
  availability: 'https://schema.org/InStock',
  shippingRate: 0, shippingCurrency: 'USD', shippingCountry: 'US',
  handlingMinDays: 1, handlingMaxDays: 2, transitMinDays: 3, transitMaxDays: 7,
  returnPolicyCategory: 'https://schema.org/FiniteReturnWindow',
  merchantReturnDays: 30, returnMethod: 'https://schema.org/ReturnByMail',
  returnFees: 'https://schema.org/FreeReturn', returnCountry: 'US',
  brandName: 'Example Verified Brand', sku: 'SKU-TEST-001', gtin: '0123456789012', mpn: 'MPN-TEST-001'
};
const completeProduct = seo.buildProductStructuredData(
  { id:'test-product',name:'Test Product',category:'Test',description:'Test product',image:site+'/test.jpg' },
  site+'/product/test-product', 199, completeCommerce,
  { ratingValue:4.5, reviewCount:12, latestReview:{author:'Verified Customer',datePublished:'2026-12-01',reviewBody:'Test review body',ratingValue:5} }
);
assert.equal(completeProduct.offers.availability, completeCommerce.availability);
assert.equal(completeProduct.offers.shippingDetails.shippingRate.value, 0);
assert.equal(completeProduct.offers.shippingDetails.shippingDestination.addressCountry, 'US');
assert.equal(completeProduct.offers.shippingDetails.deliveryTime.handlingTime.minValue, 1);
assert.equal(completeProduct.offers.shippingDetails.deliveryTime.transitTime.maxValue, 7);
assert.equal(completeProduct.offers.hasMerchantReturnPolicy.merchantReturnDays, 30);
assert.equal(completeProduct.offers.hasMerchantReturnPolicy.applicableCountry, 'US');
assert.equal(completeProduct.aggregateRating.reviewCount, 12);
assert.equal(completeProduct.review[0].reviewRating.ratingValue, 5);
assert.equal(completeProduct.gtin, '0123456789012');
assert.equal(completeProduct.brand.name, 'Example Verified Brand');
assert.equal(completeProduct.mpn, 'MPN-TEST-001');
JSON.parse(seo.serializeJsonLd(completeProduct));
const partialCommerce = seo.buildProductStructuredData(
  { id:'partial-product',name:'Partial',category:'Test',description:'Test',image:site+'/partial.jpg' },
  site+'/product/partial-product', 49, { shippingRate:0, shippingCurrency:'USD', transitMinDays:1, transitMaxDays:2 }
);
assert.ok(!('shippingDetails' in partialCommerce.offers), 'Incomplete shipping data must not be emitted.');
assert.ok(!('hasMerchantReturnPolicy' in partialCommerce.offers), 'Incomplete return terms must not be emitted.');
assert.ok(!('brand' in partialCommerce), 'Unconfirmed brand must not be invented.');
assert.ok(!('aggregateRating' in partialCommerce), 'Ratings must not be invented.');

const completeVehicle = seo.buildVehicleStructuredData(
  {name:'Tesla Test',category:'Vehicle',description:'Test',image:site+'/vehicle.jpg',schemaType:'Car',offers:[{name:'Test trim',price:50000}]},
  site+'/vehicle/test', completeCommerce,
  {ratingValue:4.8,reviewCount:8,latestReview:{author:'Buyer',datePublished:'2026-12-02',reviewBody:'Vehicle review',ratingValue:5}}
);
assert.equal(completeVehicle.offers.availability, completeCommerce.availability);
assert.equal(completeVehicle.offers.shippingDetails.shippingDestination.addressCountry, 'US');
assert.equal(completeVehicle.offers.hasMerchantReturnPolicy.merchantReturnDays, 30);
assert.equal(completeVehicle.aggregateRating.reviewCount, 8);
JSON.parse(seo.serializeJsonLd(completeVehicle));
const sitemapPaths = ['/', '/investment-enquiries/', ...vehicles.models.map(v => '/vehicle/' + v.id), ...catalog.storeProducts.map(p => '/product/' + p.id), '/product/' + catalog.storeProducts[0].id];
const xml = seo.buildSitemapXml(sitemapPaths, site);
const locations = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
assert.equal(locations.length, 2 + vehicles.models.length + catalog.storeProducts.length);
assert.equal(new Set(locations).size, locations.length);
assert.ok(locations.includes(site + '/'));
assert.ok(locations.includes(site + '/investment-enquiries/'));
assert.ok(locations.every(url => url.startsWith(site + '/')));
assert.ok(!locations.some(url => /\/(?:admin|api)(?:\/|$)|vercel\.app|preview/i.test(url)));
assert.throws(() => seo.buildSitemapXml(['https://untrusted.example'], site));
const dangerous = '</script><img src=x>&' + String.fromCharCode(0x2028, 0x2029);
const encoded = seo.serializeJsonLd({ description: dangerous });
assert.ok(!encoded.includes('</script>'));
assert.equal(JSON.parse(encoded).description, dangerous);

const productApi = fs.readFileSync(new URL('../api/product-share.ts', import.meta.url), 'utf8');
const vehicleApi = fs.readFileSync(new URL('../api/vehicle-share.ts', import.meta.url), 'utf8');
const sitemapApi = fs.readFileSync(new URL('../api/sitemap.ts', import.meta.url), 'utf8');
assert.match(productApi, /buildProductStructuredData/);
assert.match(vehicleApi, /buildVehicleStructuredData/);
assert.doesNotMatch(productApi, /http-equiv=["']refresh|window\.location\.replace/);
assert.doesNotMatch(vehicleApi, /http-equiv=["']refresh|window\.location\.replace/);
assert.match(sitemapApi, /models\.map/);
assert.match(sitemapApi, /storeProducts\.map/);

console.log(JSON.stringify({
  status: 'passed', publishedProducts: catalog.storeProducts.length, vehicleModels: vehicles.models.length,
  sitemapUrls: locations.length, duplicateSitemapUrls: 0, productAndVehicleStructuredData: 'passed',
  JSONLDScriptEscaping: 'passed', automaticRefreshRedirects: 'removed; CTA retained'
}, null, 2));


const investmentLanding = fs.readFileSync(new URL('../public/investment-enquiries/index.html', import.meta.url), 'utf8');
assert.ok(investmentLanding.includes('<title>Tesla Investment Information &amp; Enquiries | Tesla Markets</title>'));
assert.ok(investmentLanding.includes('name="description"'));
assert.ok(investmentLanding.includes('href="https://teslamarketsofficial.com/investment-enquiries/"'));
assert.ok(investmentLanding.includes('"@type":"WebPage"'));
assert.ok(investmentLanding.includes('href="/#markets"'), 'Investment CTA must route into the existing Invest Now section.');
assert.ok(sitemapApi.includes("'/investment-enquiries/'"), 'Investment landing page must be included in the XML sitemap.');

const vercelConfig = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
assert.ok(vercelConfig.rewrites.some(rule => rule.source === '/investment-enquiries' && rule.destination === '/investment-enquiries/index.html'));
assert.ok(vercelConfig.rewrites.some(rule => rule.source === '/investment-enquiries/' && rule.destination === '/investment-enquiries/index.html'));

assert.ok(investmentLanding.includes('Understanding Tesla, Inc.'));
assert.ok(investmentLanding.includes('NASDAQ: TSLA'));
assert.ok(investmentLanding.includes('Energy generation &amp; storage'));
assert.ok(investmentLanding.includes('Tesla Investor Relations'));
assert.ok(investmentLanding.includes('Ready to make an enquiry?'));
assert.ok(investmentLanding.includes('/resources/tesla-hero.jpg'));
assert.ok(!investmentLanding.includes('Tesla Markets is an independent website'), 'Investment landing page must not display the unwanted footer disclaimer.');
assert.ok(investmentLanding.includes('Continue to Invest Now'));
