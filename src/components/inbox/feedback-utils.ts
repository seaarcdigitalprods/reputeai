export const statuses = [
  'NEW',
  'ASSIGNED',
  'DRAFTING',
  'AWAITING_APPROVAL',
  'RESPONDED',
  'ESCALATED',
  'RESOLVED',
] as const;
export const sources = ['GOOGLE', 'FACEBOOK', 'YELP', 'INSTAGRAM', 'TRUSTPILOT'] as const;
export const sentiments = [
  'VERY_NEGATIVE',
  'NEGATIVE',
  'NEUTRAL',
  'POSITIVE',
  'VERY_POSITIVE',
] as const;
export const urgencies = ['NONE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export function enumLabel(value: string) {
  return value
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function toneFor(
  value: string,
): 'neutral' | 'success' | 'warning' | 'danger' | 'brand' {
  if (['VERY_NEGATIVE', 'NEGATIVE', 'CRITICAL', 'HIGH', 'ESCALATED'].includes(value))
    return 'danger';
  if (['POSITIVE', 'VERY_POSITIVE', 'RESPONDED', 'RESOLVED'].includes(value))
    return 'success';
  if (['MEDIUM', 'LOW', 'AWAITING_APPROVAL', 'DRAFTING'].includes(value))
    return 'warning';
  if (['ASSIGNED'].includes(value)) return 'brand';
  return 'neutral';
}

export function stars(rating: number | null) {
  return rating === null ? 'Comment' : `${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}`;
}

export function shortDate(value: string | Date) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));
}
