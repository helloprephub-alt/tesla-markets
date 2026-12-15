type HeaderValue = string | string[] | undefined;

export function isCrawlerRequest(headers?: Record<string, HeaderValue>): boolean {
  const rawAgent = headers?.['user-agent'];
  const userAgent = (Array.isArray(rawAgent) ? rawAgent[0] || '' : rawAgent || '').toLowerCase();
  return /bot|crawler|spider|slurp|facebookexternalhit|facebot|twitterbot|linkedinbot|slackbot|discordbot|whatsapp|telegrambot|pinterestbot|redditbot|google-inspectiontool|google-extended|embedly|quora link preview/i.test(userAgent);
}
