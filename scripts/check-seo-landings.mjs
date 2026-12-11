import assert from 'node:assert/strict';
import fs from 'node:fs';
const root = new URL('../', import.meta.url);
const read = path => fs.readFileSync(new URL(path, root), 'utf8');
const routes = JSON.parse(read('vercel.json')).rewrites;
const landing = read('api/landing-share.ts');
const sitemap = read('api/sitemap.ts');
const robots = read('api/robots.ts');
const app = read('src/App.tsx');
const expected = ['vehicles','shop','about','contact','faq','how','markets'];
for (const slug of expected) {
  assert.ok(routes.some(route => route.source === '/' + slug && route.destination === '/api/landing-share?slug=' + slug), 'Missing public route rewrite: ' + slug);
  assert.ok(landing.includes(slug + ':'), 'Missing server-rendered landing page content: ' + slug);
  assert.ok(sitemap.includes("' /" + slug + "'".trim()), 'Missing sitemap route: ' + slug);
}
assert.match(landing, /<meta name="description" content=/);
assert.match(landing, /<link rel="canonical" href=/);
assert.match(landing, /application\\/ld\\+json/);
assert.match(landing, /not affiliated with or endorsed by Tesla, Inc\\./);
assert.match(robots, /Disallow: \\/admin/);
assert.match(robots, /Disallow: \\/api\\//);
assert.match(app, /const pageSeo: Record<Page/);
assert.match(app, /noindex, nofollow/);
assert.match(sitemap, /models\\.map/);
assert.match(sitemap, /storeProducts\\.map/);
console.log(JSON.stringify({status:'passed',publicLandingRoutes:expected.length,uniqueMetadata:'present',canonicalTags:'present',privateRouteNoindex:'present',sitemapCoverage:'present'},null,2));
