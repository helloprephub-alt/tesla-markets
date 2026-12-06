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

const sitemapPaths = ['/', ...vehicles.models.map(v => '/vehicle/' + v.id), ...catalog.storeProducts.map(p => '/product/' + p.id), '/product/' + catalog.storeProducts[0].id];
const xml = seo.buildSitemapXml(sitemapPaths, site);
const locations = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
assert.equal(locations.length, 1 + vehicles.models.length + catalog.storeProducts.length);
assert.equal(new Set(locations).size, locations.length);
assert.ok(locations.includes(site + '/'));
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
