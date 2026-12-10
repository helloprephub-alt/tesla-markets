type Request = { method?: string; headers?: Record<string, string | string[] | undefined> };
type Response = { setHeader(name: string, value: string): void; status(code: number): Response; send(body: string): void };
const CANONICAL = 'https://teslamarketsofficial.com/how-to-invest-in-tesla-shares';
const CANONICAL_HOSTS = new Set(['teslamarketsofficial.com', 'www.teslamarketsofficial.com']);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char] || char));
const getHost = (req: Request) => {
  const raw = req.headers?.['x-forwarded-host'] || req.headers?.host || '';
  return (Array.isArray(raw) ? raw[0] || '' : raw).split(',')[0].trim().toLowerCase();
};
export default function handler(req: Request, res: Response): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD'); res.status(405).send('Method not allowed'); return;
  }
  const production = CANONICAL_HOSTS.has(getHost(req));
  const robots = production ? 'index, follow, max-image-preview:large' : 'noindex, nofollow, noarchive';
  const title = 'How to Invest in Tesla Shares | Tesla Markets';
  const description = 'Explore Tesla, Inc., its business, TSLA shares and investor resources. Learn about the company and submit an investment enquiry through Tesla Markets.';
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description,
    url: CANONICAL,
    isPartOf: { '@type': 'WebSite', name: 'Tesla Markets', url: 'https://teslamarketsofficial.com/' },
    about: { '@type': 'Corporation', name: 'Tesla, Inc.', tickerSymbol: 'NASDAQ: TSLA' },
    publisher: { '@type': 'Organization', name: 'Tesla Markets', url: 'https://teslamarketsofficial.com/' }
  }).replace(/</g, '\\u003c');
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + escapeHtml(title) + '</title><meta name="description" content="' + escapeHtml(description) + '">' +
    '<meta name="robots" content="' + robots + '"><link rel="canonical" href="' + CANONICAL + '">' +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="Tesla Markets">' +
    '<meta property="og:title" content="' + escapeHtml(title) + '"><meta property="og:description" content="' + escapeHtml(description) + '">' +
    '<meta property="og:url" content="' + CANONICAL + '"><meta name="twitter:card" content="summary">' +
    '<meta name="twitter:title" content="' + escapeHtml(title) + '"><meta name="twitter:description" content="' + escapeHtml(description) + '">' +
    '<script type="application/ld+json">' + jsonLd + '</script></head><body><main>' +
    '<header><p>Tesla Markets</p><h1>How to Invest in Tesla Shares</h1><p>Explore Tesla, Inc., its business and information about TSLA shares.</p></header>' +
    '<section><h2>Understanding Tesla shares</h2><p>Tesla, Inc. is listed on the Nasdaq under the ticker symbol TSLA. People researching how to invest in Tesla shares can begin by learning how publicly traded shares work, reviewing company information and understanding the risks of investing in individual companies.</p></section>' +
    '<section><h2>How buying shares generally works</h2><ol><li>Choose a brokerage service authorised to operate in your country.</li><li>Review its fees, account requirements and available market access.</li><li>Search for Tesla, Inc. using the ticker TSLA.</li><li>Review the company information and consider whether the investment suits your circumstances.</li><li>If you decide to proceed, place and manage any share order through your chosen brokerage service.</li></ol></section>' +
    '<section><h2>Tesla Markets investment enquiries</h2><p>Tesla Markets provides company and share information and an enquiry channel for people who want to contact its management about Tesla-related investment questions.</p><p>Tesla Markets is an independent website and is not affiliated with or endorsed by Tesla, Inc. It does not execute securities trades or hold shares.</p><p><a href="/">Visit Tesla Markets</a> to explore the website and submit an enquiry.</p></section>' +
    '</main></body></html>';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', robots);
  res.status(200).send(req.method === 'HEAD' ? '' : html);
}
