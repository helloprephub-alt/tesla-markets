type Request = { method?: string; headers?: Record<string, string | string[] | undefined> };
type Response = { setHeader(name: string, value: string): void; status(code: number): Response; send(body: string): void };

const CANONICAL_HOSTS = new Set(['teslamarketsofficial.com', 'www.teslamarketsofficial.com']);
const getHost = (req: Request) => {
  const raw = req.headers?.['x-forwarded-host'] || req.headers?.host || '';
  return (Array.isArray(raw) ? raw[0] || '' : raw).split(',')[0].trim().toLowerCase();
};

export default function handler(req: Request, res: Response): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.status(405).send('Method not allowed');
    return;
  }

  const isCanonicalProductionHost = CANONICAL_HOSTS.has(getHost(req));
  const body = isCanonicalProductionHost
    ? [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /api/',
        'Disallow: /login',
        'Disallow: /signup',
        'Disallow: /dashboard',
        'Disallow: /portfolio',
        'Disallow: /history',
        'Disallow: /profile',
        'Disallow: /orders',
        'Disallow: /chat',
        '',
        'Sitemap: https://teslamarketsofficial.com/sitemap.xml',
        '',
      ].join('\n')
    : ['User-agent: *', 'Disallow: /', ''].join('\n');

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(200).send(req.method === 'HEAD' ? '' : body);
}
