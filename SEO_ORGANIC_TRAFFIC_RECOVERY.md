# Tesla Markets — Organic Traffic Recovery

Status date: 2026-12-11  
Production domain: https://teslamarketsofficial.com/  
Target markets: United States and United Kingdom  
Release commit: `6070f81e61edb5724b7a7921efa1efa664f4f1e5`

## Objective
Increase qualified organic visitors from the US and UK and turn those visits into real product and vehicle enquiries. Measure distinct visitor IDs, pageviews, source, landing page, country, device and completed enquiries. Do not optimize for a perfect SEO score or raw traffic alone.

## Guardrails
- No paid upgrades, billing changes, hosting changes or paid SEO-credit top-ups.
- No further production release without explicit approval.
- Do not fabricate reviews, ratings, stock, delivery terms, Tesla affiliation, investment performance, search volume or product identifiers.
- Tesla Markets is independently operated and is not affiliated with or endorsed by Tesla, Inc.
- Search rankings and traffic are outcomes to measure, not guaranteed deliverables.

## Baseline before the recovery
- Google Search Console, 2026-09-08 through 2026-12-08: 60 impressions, 2 clicks, 3.33% CTR.
- US: 29 impressions, 0 clicks, average position 34.4.
- UK: 1 impression, 0 clicks.
- Nigeria: 9 impressions, 1 click; other countries: 21 impressions, 1 click.
- Roadster page: 23 impressions, 0 clicks, average position 41.5.
- Model Y page: 9 impressions, 0 clicks, average position 22.3.
- Model 3 page: 8 impressions, 0 clicks, average position 60.9.
- Supabase's previous 30-day event data: 2,925 pageviews and 1,512 visitor IDs; 1,487 visitor IDs lacked country/source/device attribution. The 2,901 click rows were click events, not unique people.
- Previous mobile Lighthouse sample: homepage score 76 / LCP about 4.87s; vehicle pages scored 73–82 / LCP about 3.89–4.93s.

## Released to production on 2026-12-11

### Phase 1 — Metadata and route inventory
- [x] Homepage title and description shortened; Open Graph and Twitter metadata aligned.
- [x] Added seven server-rendered public landing routes: `/vehicles`, `/shop`, `/about`, `/contact`, `/faq`, `/how`, `/markets`.
- [x] Added unique titles, descriptions, canonical URLs, social metadata and WebPage JSON-LD to the landing routes.
- [x] Added concise dynamic meta descriptions (maximum 155 characters) to vehicle and product detail pages.
- [x] Private/admin routes are excluded from the sitemap and private workspace routes receive noindex handling.
- [x] Verified the homepage social preview image returns HTTP 200 (JPEG, 133,019 bytes).
- [x] New public landing, vehicle and product pages include independent-site wording.

### Phase 2 — Crawlability and sitemap
- [x] Live `/robots.txt` and `/sitemap.xml` both return HTTP 200.
- [x] Sitemap contains 128 unique canonical URLs: homepage, seven landing pages, five vehicle pages and 115 product pages.
- [x] Public landing, vehicle and product detail routes return useful server-rendered HTML; representative vehicle and product pages were verified.
- [x] Admin/API paths are disallowed in robots.txt; non-production hosts are blocked from indexing.
- [ ] The homepage root still serves the SPA shell; Google can render the client app, but the root is not yet server-rendered like the new landing and detail pages.
- [ ] Google Search Console currently reports the seven new landing URLs as “URL is unknown to Google.” They are in the sitemap, but still need Google to crawl them. Use URL Inspection and request indexing in Search Console after release.

### Phase 3 — Keyword research and content
- [x] Saved 24 target keywords in the OpenSEO project, including four phrases observed in Search Console: “buy cybertruck”, “model y performance”, “tesla semi truck for sale” and “tesla roadster price”.
- [x] Added useful, differentiated public landing content for vehicle information, shopping, about, contact, FAQs, how it works and market information.
- [x] Expanded vehicle detail pages with model-specific comparison and enquiry checks.
- [x] Expanded product detail pages with category-specific buying checks for apparel, lifestyle, vehicle accessories, EV charging, solar/energy and batteries/inverters.
- [ ] The OpenSEO project has 33 credits remaining; a full US/UK keyword-volume refresh needs more credits than are available for the requested batch. No paid top-up was purchased. Current saved keyword volumes should not be presented as fresh UK-specific metrics.
- [ ] Continue product-by-product factual content improvements where the source listing provides enough verified specifications. Do not add repetitive filler to reach a word count.
- [ ] Publish original US/UK buying guides and comparisons after verifying every specification, price and availability statement.

### Phase 4 — Structured data and trust
- [x] Existing Product and Vehicle structured-data build checks pass.
- [x] Google Search Console detects Product snippets for inspected vehicle/product pages.
- [x] Independent-site wording is present on new landing, product and vehicle pages.
- [ ] Search Console reports warnings where data is genuinely absent: review/aggregate rating, availability, GTIN, shipping details and return policy. Add these only when the business can substantiate them; never invent reviews, identifiers or fulfilment promises.
- [ ] Continue validating Organization, BreadcrumbList and page-specific structured data against visible content.

### Phase 5 — Performance and mobile
- [x] Existing build image optimization ran successfully; the inspected Semi gallery images were reduced by 97–99%.
- [ ] Run a fresh mobile Lighthouse audit on homepage, landing, vehicle and product pages after the release.
- [ ] Improve LCP and mobile performance based on the new measurements without breaking the SPA, admin, chat or checkout.

### Phase 6 — Visitor and conversion measurement
- [x] Added server-side visit attribution for SPA routes and server-rendered landing, vehicle and product pages.
- [x] Captures Vercel edge country/city/region where available, referrer hostname, UTM source/medium/campaign, landing path, device, browser and OS.
- [x] Added a validated, narrowly scoped Supabase RPC for public visit recording; no service-role key is exposed.
- [x] Do Not Track, Global Privacy Control, common bots and private/admin pages are excluded. Raw IP addresses and full referrer URLs are not stored.
- [x] Admin visitor activity now displays country/city, source/referrer, campaign, device and landing path.
- [x] RPC write path was verified with the public key in preview; test row and notification were removed.
- [ ] New production attribution records will accumulate from real visitors after release. Historical records cannot be retroactively assigned a country or source when that data was never captured.
- [ ] GA4 is not connected to this OpenSEO project. Existing custom Supabase tracking is live; connect an existing GA4 property only if a Measurement ID is supplied/authorized.
- [ ] Tie qualified visitor IDs to completed enquiries/orders and validate conversion events. Pageviews and click events must remain separate from unique visitors and completed conversions.

### Phase 7 — Search distribution and authority
- [ ] IndexNow verification key is being added in a separate small release. IndexNow helps participating search engines such as Bing/Yandex; it does not submit URLs to Google.
- [ ] After the key file is live, submit only the new/updated URLs to IndexNow.
- [ ] Build legitimate US/UK editorial outreach and tagged social distribution; do not buy spam links or traffic.

### Phase 8 — Verification and reporting
- [x] Production deployment completed successfully from main at commit `6070f81`.
- [x] Production returned HTTP 200 for homepage, all seven new public landing routes, representative vehicle/product routes, sitemap and robots.
- [x] Production sitemap count verified at 128 unique URLs.
- [x] Preview and production builds passed TypeScript, i18n, marketplace, chat reliability, AI intelligence, structured-data and SEO landing checks.
- [x] Google Search Console inspection confirms the Model Y and inspected product detail pages are indexed, allowed by robots, successfully fetched and have matching canonicals.
- [ ] Google Search Console inspection reports the seven new landing pages as unknown to Google; submit indexing requests through Search Console.
- [ ] Re-run a full site audit and mobile Lighthouse after crawl/indexing has had time to update.
- [ ] Report weekly US/UK Search Console clicks, impressions, CTR, average position and indexed coverage alongside Supabase distinct visitor IDs, pageviews, source and real enquiry conversions.

## Current status
The foundational technical SEO release and visitor-attribution system are live. The site now has 128 sitemap URLs, seven new server-rendered landing pages, richer product/vehicle detail content, concise metadata and country/source-aware first-party visitor measurement. This is a starting baseline—not proof that organic traffic has already increased. Google has not yet discovered the seven new landing pages, and conversion attribution and the next performance audit remain in progress.

## Production addendum — 2026-12-11

### Latest production changes
- [x] Homepage now includes a semantic, crawler-readable fallback inside the initial HTML. The React application still mounts into the same root for normal visitors.
- [x] Shortened the About, Markets and Shop landing-page titles to fit the 60-character guideline.
- [x] Production verification: homepage, /about, /markets and /shop return HTTP 200. Homepage source contains an H1, navigation, model links, product categories, buyer-verification guidance and the independent-site statement.
- [x] Sitemap remains HTTP 200 with 128 URLs; robots.txt remains HTTP 200 and allows public pages while excluding admin, API and private account routes.
- [x] IndexNow verification key is live at the root and returns HTTP 200 with the expected key.
- [x] Submitted eight priority public URLs to IndexNow successfully. IndexNow notifies participating search engines such as Bing and Yandex; it does not submit URLs to Google.

### Latest audit
- Audit `1dfb07cd-bfe6-4938-a8a2-b64d304a5185` completed its 50-page free-plan crawl.
- It found 31 issues: 27 thin-content warnings, one JavaScript-rendering warning on the old homepage shell (now addressed), and three long-title info warnings (now addressed).
- Lighthouse produced only five usable results; 15 failed because the account did not have enough remaining credits. One completed mobile test for /about scored 100 performance, 100 accessibility, 96 best practices and 100 SEO, with LCP about 913 ms and CLS 0. Do not generalize this one-page result to the whole site. No credit top-up was purchased.

### First attribution sample
The first 24-hour sample after visitor-attribution rollout recorded 86 page visits and 35 distinct visitor IDs. 41 visits carried country/source attribution. Country breakdown: US 5 visits / 5 visitor IDs; Germany 6 / 5; Nigeria 30 / 2; unknown country 45 / 24. No UK visit was recorded in this sample. These are site-wide tracked visits, not Search Console organic clicks or independently verified human sessions.

### Remaining priorities
- [ ] Continue improving the 27 thin-content product pages with genuinely differentiated, verified specifications and buying information; do not add repetitive filler.
- [ ] Request Google indexing for the seven new landing pages through Search Console URL Inspection. IndexNow is not a substitute for Google indexing requests.
- [ ] Obtain complete US/UK keyword-volume and intent research only when available credits allow; no paid top-up without approval.
- [ ] Re-run mobile performance checks when free audit credits are available, or use a no-cost local Lighthouse run.
- [ ] Validate country/source attribution coverage and connect visitor IDs to completed enquiries/orders. Keep pageviews, clicks, visitor IDs and conversions separate.

The technical SEO foundation and crawlable homepage fix are live. This is not proof that organic traffic has grown: the previous Search Console baseline remains 2 clicks from 60 impressions, and actual US/UK organic growth must be measured over time.
