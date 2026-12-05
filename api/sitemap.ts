import { storeProducts } from '../src/marketplace-catalog.js';
import { publicVehicleSlugs as vehicleSlugs } from '../src/public-vehicle-slugs.js';

type Request = { method?: string };
type Response = {
  setHeader(name: string, value: string): void;
  status(code: number): Response;
  send(body: string): void;
};

const SITE = 'https://teslamarketsofficial.com';
const PUBLIC_PAGE_PATHS = [
  '/',
  '/shop',
  '/vehicles',
  '/market-information',
  '/how-it-works',
  '/about',
  '/contact',
  '/faqs',
] as const;

const xmlEscape = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

export default function handler(req: Request, res: Response): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.status(405).send('Method not allowed');
    return;
  }

  // Build from the same published catalogues used by the public share pages.
  // Unpublished products are excluded by storeProducts before sitemap generation.
  const paths = [
    ...PUBLIC_PAGE_PATHS,
    ...vehicleSlugs.map(slug => '/vehicle/' + encodeURIComponent(slug)),
    ...storeProducts.map(product => '/product/' + encodeURIComponent(product.id)),
  ];

  const uniquePaths = [...new Set(paths)];
  const urls = uniquePaths.map(path =>
    '  <url><loc>' + xmlEscape(SITE + path) + '</loc></url>'
  ).join('\n');

  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls + '\n' +
    '</urlset>\n';

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(200).send(req.method === 'HEAD' ? '' : xml);
}
