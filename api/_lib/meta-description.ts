export function truncateMetaDescription(input: string, limit = 155): string {
  const normalized = input.replace(/\\s+/g, ' ').trim();
  if (normalized.length <= limit) return normalized;
  const candidate = normalized.slice(0, limit - 1);
  const boundary = candidate.lastIndexOf(' ');
  const shortened = (boundary > 70 ? candidate.slice(0, boundary) : candidate)
    .replace(/[\\s,;:.!?-]+$/, '')
    .trim();
  return (shortened + '…').slice(0, limit);
}
