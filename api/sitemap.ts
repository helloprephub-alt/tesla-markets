import { storeProducts } from '../src/marketplace-catalog.js';
import { models } from '../src/vehicle-catalog.js';
import { buildSitemapXml } from './_lib/seo-structured-data.js';
type Request = { method?: string };
type Response = { setHeader(name: string, value: string): void; status(code: number): Response; send(body: string): void };
const SITE = 'https://teslamarketsofficial.com';
export default function handler(req: Request, res: Response): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD'); res.status(405).send('Method not allowed'); return;
  }
  const publicLandingPages = ['/vehicles', '/shop', '/about', '/contact', '/faq', '/how', '/markets'];
  const paths = [
    '/',
    ...publicLandingPages,
    ...models.map(vehicle => '/vehicle/' + encodeURIComponent(vehicle.id)),
    ...storeProducts.map(product => '/product/' + encodeURIComponent(product.id))
  ];
  const xml = buildSitemapXml(paths, SITE);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(200).send(req.method === 'HEAD' ? '' : xml);
}
