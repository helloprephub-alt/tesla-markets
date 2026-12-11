# Tesla Markets — Organic Traffic Recovery

Status date: 2026-12-11  
Working branch: `seo/organic-growth-recovery-20261211`  
Production domain: https://teslamarketsofficial.com/

## Guardrails
- Work on a dedicated branch; preserve the current production site.
- No production deployment, merge to `main`, paid upgrade, new paid service, or billing change without explicit approval.
- Do not fabricate reviews, ratings, stock, delivery terms, Tesla affiliation, investment performance, or search-volume claims.
- Target qualified visitors in the United States and United Kingdom.
- Search rankings and traffic are outcomes to measure, not guaranteed deliverables.

## Evidence captured before changes
- Google Search Console, 2026-09-08 through 2026-12-08: 60 impressions, 2 clicks, 3.33% CTR.
- Country dimensions: US 29 impressions / 0 clicks; UK 1 / 0; Nigeria 9 / 1; other countries 21 / 1.
- The homepage and primary vehicle pages inspected were indexed, allowed by robots.txt, successfully fetched, and had matching declared/Google canonicals.
- The inspected `/shop`, `/marketplace`, and `/about` paths were reported as unknown to Google. Confirm the intended canonical route for each before requesting indexing.
- Latest mobile Lighthouse audit: homepage performance 76 with LCP about 4.87s; key vehicle pages scored 73–82 with LCP about 3.89–4.93s.
- A rendered-JavaScript audit reported fetch failures for many catalogue URLs; reconcile this with Search Console URL Inspection before treating it as a Google crawl failure.
- The sitemap API currently emits the homepage, vehicle catalogue URLs, and product catalogue URLs. It does not include all public informational/landing routes.
- The robots API permits public crawling and blocks admin/API paths on the canonical production host; non-production hosts are disallowed.

## Implementation checklist

### Phase 1 — Safe metadata and route inventory
- [x] Shorten homepage title and description; align Open Graph and Twitter descriptions.
- [ ] Inventory every real public route and its canonical URL from the React router and server endpoints.
- [ ] Generate unique, accurate title/description/canonical/social metadata for each indexable public page.
- [ ] Ensure private account, admin, login, chat, and transactional routes are noindex and excluded from sitemap.
- [ ] Verify every social preview image exists and returns a successful response.

### Phase 2 — Crawlability and index coverage
- [ ] Validate live `/robots.txt` and `/sitemap.xml` responses, content types, status codes, canonical host and XML validity.
- [ ] Expand sitemap only with real, canonical, indexable pages; remove stale or duplicate URLs.
- [ ] Confirm important routes return useful HTML to crawlers, not only an empty SPA shell.
- [ ] Add contextual internal links from relevant landing pages to vehicle, product, category, investment-information and support pages.
- [ ] Inspect representative URLs in Search Console and submit indexing requests only after fixes are live.

### Phase 3 — Content that can earn search demand
- [ ] Research US and UK query demand and intent before choosing target keywords.
- [ ] Build genuinely useful, differentiated vehicle pages: model overview, accurate specifications, configuration context, pricing provenance, availability caveats and FAQs.
- [ ] Build useful category/collection landing pages for accessories, apparel and energy products.
- [ ] Improve product descriptions with unique factual details, clear pricing provenance, fulfilment information only when verified, and useful related links.
- [ ] Publish original comparison and buying-guide content that answers real search questions; avoid mass-generated thin pages.
- [ ] Keep investment content factual and transparent; do not imply Tesla endorsement, guaranteed returns, direct share ownership or brokerage execution unless verified and legally accurate.

### Phase 4 — Structured data and trust
- [ ] Validate Product, Vehicle/Car, BreadcrumbList and Organization/WebSite structured data against visible page content.
- [ ] Add review/rating markup only when genuine published reviews and accurate aggregate calculations exist.
- [ ] Add availability, shipping and return fields only when the business can substantiate them.
- [ ] Clarify business identity, contact details, policies, fulfilment model and relationship to Tesla to avoid misleading brand-affiliation signals.
- [ ] Validate schema with Google's rich-results tooling and Search Console enhancements.

### Phase 5 — Performance and mobile
- [ ] Re-run mobile Lighthouse on representative home, vehicle, product and landing pages.
- [ ] Prioritize LCP image delivery, responsive image sizes, modern formats, preload/fetch priority and lazy loading below the fold.
- [ ] Reduce unnecessary JavaScript and defer non-critical work without breaking the existing SPA, admin, chat or checkout.
- [ ] Test mobile navigation, page rendering and key conversion flows.

### Phase 6 — Analytics and conversion measurement
- [ ] Check for an existing GA4 property/tag before adding anything; avoid duplicate page_view events.
- [ ] If GA4 is not configured, request the user's existing Measurement ID or explicit approval to connect an available property; do not create paid services.
- [ ] Configure and test page_view, view_item, select_item, begin_checkout, purchase (only after verified completion), investment_enquiry_start, investment_enquiry_submit and contact events as applicable.
- [ ] Verify consent/privacy behavior and exclude admin/internal traffic where feasible.
- [ ] Create a baseline dashboard by channel, landing page, country, device and conversion.

### Phase 7 — Authority and distribution
- [ ] Identify relevant, legitimate US/UK automotive, EV, energy and product publications/directories for editorial outreach.
- [ ] Create useful shareable guides and assets; earn links rather than buying spam links.
- [ ] Coordinate organic distribution through the brand's existing Pinterest, Telegram and social channels with tagged campaign URLs.
- [ ] Do not use bots, click farms, fake visits, misleading ads, keyword stuffing or doorway pages.

### Phase 8 — Verification and reporting
- [ ] Run production-safe build/typecheck and existing SEO structured-data tests on the branch.
- [ ] Preview-test all changed routes and metadata before requesting release approval.
- [ ] After an approved release, revalidate sitemap, robots, canonical tags, rendered HTML, structured data and key user flows.
- [ ] Track weekly Search Console clicks, impressions, CTR, average position and indexed-page coverage, segmented by US/UK.
- [ ] Track GA4 engaged sessions and genuine enquiries/orders separately from search clicks.

## Current first change
The homepage title and description were shortened and the social descriptions were aligned. This is a metadata hygiene fix, not a traffic guarantee. Further page-level changes require the route inventory and verification above.
