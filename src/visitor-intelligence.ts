import { supabase } from './lib/supabase';

export type VisitorActivityEvent =
  | 'page_view' | 'navigation' | 'shop_opened' | 'category_viewed' | 'product_viewed'
  | 'cart_opened' | 'cart_item_added' | 'cart_item_removed' | 'cart_updated'
  | 'checkout_started' | 'checkout_details_submitted' | 'order_submitted' | 'order_confirmed' | 'payment_proof_submitted'
  | 'vehicle_collection_viewed' | 'vehicle_selected' | 'vehicle_configuration_updated'
  | 'vehicle_checkout_started' | 'vehicle_enquiry_started' | 'vehicle_enquiry_submitted'
  | 'investment_started' | 'investment_option_selected' | 'investment_details_submitted'
  | 'investment_enquiry_submitted' | 'enquiry_started' | 'enquiry_submitted'
  | 'account_signup' | 'account_login' | 'interaction';

export function getVisitorId(): string | null {
  try {
    const current = localStorage.getItem('tesla-markets-visitor-id');
    if (current && /^visitor_[0-9a-f-]{36}$/i.test(current)) return current;
    const created = 'visitor_' + crypto.randomUUID();
    localStorage.setItem('tesla-markets-visitor-id', created);
    return created;
  } catch {
    return null;
  }
}

export function recordVisitorActivity(
  eventType: VisitorActivityEvent,
  page: string,
  label?: string,
  metadata: Record<string, unknown> = {}
): void {
  const visitorId = getVisitorId();
  if (!visitorId) return;
  const safePage = String(page || 'website').slice(0, 120);
  const safeLabel = label ? String(label).replace(/\\s+/g, ' ').slice(0, 160) : null;
  const safeMetadata: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(metadata).slice(0, 12)) {
    if (!/^[a-z][a-z0-9_]{0,39}$/i.test(key)) continue;
    if (typeof value === 'string') safeMetadata[key] = value.slice(0, 180);
    else if (typeof value === 'number' && Number.isFinite(value)) safeMetadata[key] = value;
    else if (typeof value === 'boolean' || value === null) safeMetadata[key] = value;
  }
  void supabase.from('visitor_activity_events').insert({
    visitor_id: visitorId,
    event_type: eventType,
    page: safePage,
    label: safeLabel,
    metadata: safeMetadata
  }).then(({ error }) => {
    if (error && !/visitor_activity_events/i.test(error.message)) {
      console.warn('[Visitor intelligence] Activity could not be recorded:', error.message);
    }
  });
}
