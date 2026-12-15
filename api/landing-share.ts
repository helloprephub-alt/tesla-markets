import { buildVisitTrackingScript } from './_lib/visit-tracking.js';
import { models } from '../src/vehicle-catalog.js';
import { storeProducts } from '../src/marketplace-catalog.js';
import { serializeJsonLd } from './_lib/seo-structured-data.js';
import { isCrawlerRequest } from './_lib/is-crawler.js';

type Request = { method?: string; query?: Record<string, string | string[] | undefined>; headers?: Record<string, string | string[] | undefined> };
type Response = { setHeader(name: string, value: string): void; status(code: number): Response; send(body: string): void };
const SITE = 'https://teslamarketsofficial.com';
const pages = {
  vehicles: {
    title: 'Tesla Vehicle Information & Model Guides | Tesla Markets',
    description: 'Explore Tesla Model 3, Model Y, Cybertruck, Roadster and Semi information, configurations and vehicle enquiry options.',
    heading: 'Explore Tesla vehicle information',
    intro: 'Compare the vehicle information available in the Tesla Markets catalogue. Review model overviews, listed configurations and the details to confirm before making a purchase enquiry.',
    sections: [
      ['Compare the model range', 'Browse electric sedans, SUVs, utility vehicles, sports-car information and commercial vehicle listings. Model specifications and market availability can change, so confirm current details with an authorized seller before making a decision.'],
      ['Check details before you enquire', 'Compare the configuration, market, taxes, delivery location, warranty, vehicle condition and final written quotation. Catalogue prices and promotional labels on this independent site are supplied for enquiry purposes and are not a substitute for a current manufacturer quotation.'],
      ['Vehicle catalogue', 'Open a model page to review its available catalogue information and send a question to the Tesla Markets team.']
    ]
  },
  shop: {
    title: 'Tesla Accessories, Charging & Lifestyle | Tesla Markets',
    description: 'Browse a catalogue of Tesla-related accessories, charging products, apparel and energy items. Check product details and availability before ordering.',
    heading: 'Browse the Tesla-related product catalogue',
    intro: 'Explore product listings across vehicle accessories, EV charging, apparel, lifestyle and home-energy categories. Product availability, compatibility, seller identity and fulfilment must be confirmed for your location before purchase.',
    sections: [
      ['Vehicle accessories', 'Review accessories by vehicle model and check compatibility with the exact model year and configuration. A product title alone does not establish manufacturer approval or fitment.'],
      ['Charging and energy', 'Compare charging equipment and energy-related listings. Confirm electrical requirements, local certification, installation requirements and warranty with the product supplier and a qualified installer.'],
      ['Apparel and lifestyle', 'Browse clothing and lifestyle listings. Check size, materials, seller, shipping destination and current stock before placing an order.'],
      ['Before you order', 'Tesla Markets is an independent catalogue and enquiry website, not the official Tesla website and not represented as an authorized Tesla retailer. Product brands, sourcing, pricing, stock and delivery terms should be verified with the responsible seller before payment.']
    ]
  },
  about: {
    title: 'About Tesla Markets | Independent Catalogue',
    description: 'Learn about Tesla Markets, an independent website for Tesla-related vehicle information, product catalogue browsing and customer enquiries.',
    heading: 'About Tesla Markets',
    intro: 'Tesla Markets is an independently operated website that brings together vehicle information, Tesla-related product catalogue listings and customer enquiries in one place.',
    sections: [
      ['What the website provides', 'Visitors can browse vehicle information, review catalogue listings, explore charging and energy-related products, and contact the Tesla Markets team with questions.'],
      ['Independent status', 'Tesla Markets is not Tesla, Inc., is not operated by Tesla, Inc., and does not claim manufacturer endorsement or authorization. Tesla and related model names and marks belong to their respective owners.'],
      ['Verify before making a decision', 'Vehicle specifications, catalogue prices, product compatibility, stock, shipping, warranties and seller relationships can vary by market and may change. Obtain current written details from the actual seller or manufacturer before committing funds.']
    ]
  },
  contact: {
    title: 'Contact Tesla Markets | Product & Vehicle Enquiries',
    description: 'Contact Tesla Markets with questions about vehicle information, catalogue products, charging equipment and customer support.',
    heading: 'Contact Tesla Markets',
    intro: 'Use the website contact and chat experience to send a question about a vehicle listing, catalogue product or general website support.',
    sections: [
      ['Vehicle enquiries', 'Include the model, configuration, destination country and the information you need confirmed. Ask for a current written quotation and the identity of the seller responsible for the transaction.'],
      ['Product enquiries', 'Include the product name, vehicle model and model year where relevant, destination country and any compatibility or fulfilment questions.'],
      ['Safety and payment', 'Do not send passwords, one-time codes, private keys or wallet recovery phrases. Confirm the recipient, payment terms and seller identity independently before transferring money.']
    ]
  },
  faq: {
    title: 'Frequently Asked Questions | Tesla Markets',
    description: 'Answers about Tesla Markets vehicle information, product listings, availability, compatibility, pricing and customer enquiries.',
    heading: 'Frequently asked questions',
    intro: 'Find practical answers about browsing the Tesla Markets website and checking vehicle and product listings.',
    sections: [
      ['Is Tesla Markets the official Tesla website?', 'No. Tesla Markets is independently operated and is not Tesla, Inc. or an authorized representative unless a specific authorization is independently verified.'],
      ['Are catalogue prices final manufacturer prices?', 'Not necessarily. Catalogue prices are displayed for enquiry purposes and must be confirmed in a current written quotation from the actual seller. Taxes, destination charges, configuration and availability can affect the final price.'],
      ['Are products compatible with every Tesla?', 'No. Compatibility depends on model, model year, trim, region and product specification. Confirm fitment with the seller or manufacturer before ordering.'],
      ['Can you guarantee availability or delivery?', 'No availability or delivery date should be assumed from a catalogue listing. Obtain written confirmation from the responsible seller.'],
      ['How do I ask a question?', 'Use the website contact or chat experience and include the relevant model or product name and your destination market. Never share passwords, one-time codes or wallet recovery phrases.']
    ]
  },
  how: {
    title: 'How Tesla Markets Works | Browse, Compare & Enquire',
    description: 'Learn how to browse vehicle and product information on Tesla Markets, check details and submit a customer enquiry.',
    heading: 'How Tesla Markets works',
    intro: 'Use the website to explore listings, gather information and send a question. An enquiry is a request for information; it is not a confirmed order, investment, reservation or payment instruction.',
    sections: [
      ['1. Browse information', 'Explore vehicle model pages and product categories. Review the listed specifications, product details and any stated limitations.'],
      ['2. Verify the details', 'Ask for a current written quotation, seller identity, product compatibility, stock status, delivery terms, warranty and applicable taxes. Check these details independently with the responsible seller.'],
      ['3. Send an enquiry', 'Use the website chat or contact experience to share the model or product you are asking about and the destination market. Share only information needed to respond to the enquiry.'],
      ['4. Confirm directly before payment', 'Proceed only after you have verified the legal seller, the goods or service, the complete terms and the payment beneficiary. An enquiry alone does not establish a transaction or guarantee availability.']
    ]
  },
  markets: {
    title: 'Tesla Market Information & Enquiries | Tesla Markets',
    description: 'Explore general public-market information about Tesla, Inc. (NASDAQ: TSLA) and submit an enquiry for further information.',
    heading: 'Tesla market information',
    intro: 'This section provides a starting point for exploring publicly available information about Tesla, Inc. and its publicly traded shares (NASDAQ: TSLA).',
    sections: [
      ['Understand the public listing', 'Tesla, Inc. is publicly listed on Nasdaq under the ticker TSLA. Public market prices move and can be affected by company performance, market conditions, economic factors and investor sentiment.'],
      ['Use primary information sources', 'For current filings, company announcements and investor materials, consult Tesla Investor Relations and the US Securities and Exchange Commission. Check publication dates and distinguish company disclosures from commentary or third-party summaries.'],
      ['Enquiries are not brokerage services', 'Tesla Markets is not presented as a broker-dealer, investment adviser, exchange or custodian. This website does not execute stock trades, open brokerage accounts or take custody of securities. Use an appropriately regulated financial services provider for transactions and obtain independent professional advice where needed.'],
      ['Research before acting', 'Consider risks, fees, liquidity, time horizon and the possibility of losing money. Do not treat historical performance, illustrative examples or website content as a promise of future results.']
    ]
  }
} as const;
const escapeHtml = (value: string) => value.replace(/[&<>\"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char] || char));
const getOne = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] || '' : value || '';
const links = {
  vehicles: models.map(model => ({ label: 'Tesla ' + model.name, href: '/vehicle/' + encodeURIComponent(model.id), detail: model.subtitle + '. ' + model.priceNote })),
  shop: [...new Set(storeProducts.map(product => product.department))].map(department => ({ label: department, href: '/?page=shop', detail: 'Browse catalogue listings and confirm current compatibility and availability.' }))
};
export default function handler(req: Request, res: Response): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD'); res.status(405).send('Method not allowed'); return;
  }
  const slug = getOne(req.query?.slug) as keyof typeof pages;
  const page = pages[slug];
  if (!page) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.status(404).send('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Page not found | Tesla Markets</title></head><body><h1>Page not found</h1><a href="/">Home</a></body></html>');
    return;
  }
  const canonical = SITE + '/' + slug;
  // Search/social crawlers receive server-rendered SEO content. Visitors get
  // the actual Tesla Markets application and its full responsive page design.
  if (!isCrawlerRequest(req.headers)) {
    const target = SITE + '/?page=' + encodeURIComponent(slug);
    res.setHeader('Location', target);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'User-Agent');
    res.status(302).send(req.method === 'HEAD' ? '' : 'Redirecting to Tesla Markets.');
    return;
  }
  const sections = page.sections.map(([heading, body]) => '<section><h2>' + escapeHtml(heading) + '</h2><p>' + escapeHtml(body) + '</p></section>').join('');
  const items = slug === 'vehicles' ? links.vehicles : slug === 'shop' ? links.shop : [];
  const itemList = items.length ? '<section><h2>' + (slug === 'vehicles' ? 'Vehicle model pages' : 'Product categories') + '</h2><ul>' + items.map(item => '<li><a href="' + escapeHtml(item.href) + '">' + escapeHtml(item.label) + '</a><p>' + escapeHtml(item.detail) + '</p></li>').join('') + '</ul></section>' : '';
  const schema = serializeJsonLd({
    '@context':'https://schema.org',
    '@type':'WebPage',
    name:page.title,
    description:page.description,
    url:canonical,
    isPartOf:{'@type':'WebSite',name:'Tesla Markets',url:SITE + '/'}
  });
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + escapeHtml(page.title) + '</title>' +
    '<meta name="description" content="' + escapeHtml(page.description) + '">' +
    '<meta name="robots" content="index, follow, max-image-preview:large">' +
    '<link rel="canonical" href="' + canonical + '">' +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="Tesla Markets">' +
    '<meta property="og:title" content="' + escapeHtml(page.title) + '"><meta property="og:description" content="' + escapeHtml(page.description) + '">' +
    '<meta property="og:url" content="' + canonical + '">' +
    '<meta name="twitter:card" content="summary"><meta name="twitter:title" content="' + escapeHtml(page.title) + '">' +
    '<meta name="twitter:description" content="' + escapeHtml(page.description) + '">' +
    '<script type="application/ld+json">' + schema + '</script></head><body><main><header><p><a href="/">Tesla Markets</a></p><h1>' + escapeHtml(page.heading) + '</h1><p>' + escapeHtml(page.intro) + '</p></header>' +
    sections + itemList +
    '<footer><p>Tesla Markets is independently operated and is not affiliated with or endorsed by Tesla, Inc.</p><nav aria-label="Site links"><a href="/vehicles">Vehicles</a> · <a href="/shop">Shop</a> · <a href="/about">About</a> · <a href="/contact">Contact</a> · <a href="/faq">FAQs</a> · <a href="/markets">Market information</a></nav></footer>' +
    '<p><a href="/?page=' + (slug === 'markets' ? 'markets' : slug === 'vehicles' ? 'vehicles' : slug === 'shop' ? 'shop' : slug) + '">Open this section in Tesla Markets</a></p></main>' + buildVisitTrackingScript('landing:' + slug) + '</body></html>';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'User-Agent');
  res.setHeader('X-Robots-Tag', 'index, follow, max-image-preview:large');
  res.status(200).send(req.method === 'HEAD' ? '' : html);
}
