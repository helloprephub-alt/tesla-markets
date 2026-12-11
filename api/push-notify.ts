import webpush from 'web-push';
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

type PushSubscriptionRecord = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

type IncomingRequest = IncomingMessage & { body?: unknown };

export default async function handler(request: IncomingRequest, response: ServerResponse) {
  const send = (status: number, data: Record<string, unknown>) => {
    response.statusCode = status;
    response.setHeader('Content-Type', 'application/json');
    response.setHeader('Cache-Control', 'no-store');
    response.end(JSON.stringify(data));
  };

  if (request.method !== 'POST') return send(405, { error: 'Method not allowed' });

  const expected = process.env.TESLA_PUSH_WEBHOOK_SECRET || '';
  const header = request.headers['x-tesla-push-secret'];
  const supplied = Array.isArray(header) ? header[0] || '' : header || '';
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  if (!expected || !supplied || expectedBytes.length !== suppliedBytes.length ||
      !timingSafeEqual(expectedBytes, suppliedBytes)) {
    return send(401, { error: 'Unauthorized' });
  }

  const publicKey = process.env.TESLA_PUSH_VAPID_PUBLIC_KEY;
  const privateKey = process.env.TESLA_PUSH_VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return send(503, { error: 'Push keys are not configured' });

  let payload: {
    record?: { id?: string; title?: string; body?: string; conversation_id?: string; customer_name?: string; url?: string };
    subscriptions?: PushSubscriptionRecord[];
  } | null = null;
  try {
    payload = typeof request.body === 'string' ? JSON.parse(request.body) : request.body as typeof payload;
  } catch {
    return send(400, { error: 'Invalid JSON body' });
  }

  if (!payload?.record || !Array.isArray(payload.subscriptions)) {
    return send(400, { error: 'Invalid webhook payload' });
  }
  if (payload.subscriptions.length === 0) {
    return send(422, { error: 'No push subscriptions were supplied' });
  }
  if (payload.subscriptions.length > 50) {
    return send(413, { error: 'Too many push subscriptions in one request' });
  }

  const subscriptions = payload.subscriptions.filter(subscription => {
    if (!subscription || typeof subscription.endpoint !== 'string' ||
        typeof subscription.keys?.p256dh !== 'string' || typeof subscription.keys?.auth !== 'string') return false;
    try {
      return new URL(subscription.endpoint).protocol === 'https:' &&
        subscription.keys.p256dh.length > 0 && subscription.keys.auth.length > 0;
    } catch {
      return false;
    }
  });
  const invalidSubscriptions = payload.subscriptions.length - subscriptions.length;
  if (subscriptions.length === 0) {
    return send(422, { error: 'No valid push subscriptions were supplied', invalidSubscriptions });
  }

  webpush.setVapidDetails('mailto:oyejideoluwatobi7@gmail.com', publicKey, privateKey);
  const body = (payload.record.body || 'A customer sent a new message.').replace(/\s+/g, ' ').slice(0, 180);
  const adminUrl = '/admin.html?page=admin&app=tesla-markets-admin';
  const fallbackUrl = payload.record.conversation_id
    ? adminUrl + '&conversation=' + encodeURIComponent(payload.record.conversation_id)
    : adminUrl;
  const requestedUrl = typeof payload.record.url === 'string' ? payload.record.url : '';
  const notificationUrl = requestedUrl.startsWith('/') && !requestedUrl.startsWith('//') ? requestedUrl : fallbackUrl;
  const notificationTitle = (payload.record.title || `Tesla Markets alert · ${payload.record.customer_name || 'Customer'}`).replace(/\\s+/g, ' ').slice(0, 120);
  const message = JSON.stringify({
    title: notificationTitle,
    body,
    tag: payload.record.id || 'tesla-customer-message',
    url: notificationUrl,
    conversationId: payload.record.conversation_id
  });

  const results = await Promise.allSettled(subscriptions.map(async subscription => {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await webpush.sendNotification(subscription, message, {
          TTL: 60 * 60 * 24 * 28,
          urgency: 'high'
        });
      } catch (error) {
        lastError = error;
        const failure = error as { statusCode?: number };
        if (failure?.statusCode === 404 || failure?.statusCode === 410 || attempt === 2) throw error;
        await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
      }
    }
    throw lastError;
  }));

  const sent = results.filter(result => result.status === 'fulfilled').length;
  const failed = results.length - sent;
  const failureCodes = results
    .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
    .map(result => {
      const reason = result.reason as { statusCode?: number; code?: string };
      return {
        statusCode: reason?.statusCode || null,
        code: reason?.code || null,
        stale: reason?.statusCode === 404 || reason?.statusCode === 410
      };
    });
  const staleSubscriptions = failureCodes.filter(failure => failure.stale).length;

  if (failed > 0 || invalidSubscriptions > 0) {
    // Keep provider endpoints and subscription keys out of logs and responses.
    console.error('Tesla Markets Web Push delivery incomplete', {
      sent, failed, invalidSubscriptions, staleSubscriptions, failureCodes
    });
    return send(502, {
      ok: false, sent, failed, invalidSubscriptions, staleSubscriptions, failureCodes
    });
  }

  return send(200, { ok: true, sent, failed: 0, invalidSubscriptions: 0, staleSubscriptions: 0 });
}
