const PUSH_DEDUPE_DB = 'tesla-markets-push-dedupe';
const PUSH_DEDUPE_STORE = 'delivered';
const PUSH_DEDUPE_TTL = 7 * 24 * 60 * 60 * 1000;

function hasAlreadyDisplayed(messageId) {
  if (!messageId || !('indexedDB' in self)) return Promise.resolve(false);

  return new Promise(resolve => {
    const request = indexedDB.open(PUSH_DEDUPE_DB, 1);
    request.onerror = () => resolve(false);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PUSH_DEDUPE_STORE)) {
        db.createObjectStore(PUSH_DEDUPE_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(PUSH_DEDUPE_STORE, 'readwrite');
      const store = transaction.objectStore(PUSH_DEDUPE_STORE);
      const now = Date.now();
      const lookup = store.get(messageId);

      lookup.onsuccess = () => {
        const existing = lookup.result;
        if (existing && now - existing.seenAt < PUSH_DEDUPE_TTL) {
          resolve(true);
        } else {
          store.put({ id: messageId, seenAt: now });
          resolve(false);
        }
      };
      lookup.onerror = () => resolve(false);

      const cursorRequest = store.openCursor();
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) return;
        if (!cursor.value || now - cursor.value.seenAt >= PUSH_DEDUPE_TTL) cursor.delete();
        cursor.continue();
      };
      transaction.oncomplete = () => db.close();
      transaction.onerror = () => db.close();
      transaction.onabort = () => db.close();
    };
  });
}

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let payload = {};
    try {
      payload = event.data?.json() || {};
    } catch {
      payload = { body: event.data?.text() || 'A customer sent a new message.' };
    }

    const messageId = typeof payload.tag === 'string' ? payload.tag : '';
    if (messageId && await hasAlreadyDisplayed(messageId)) return;

    await self.registration.showNotification(payload.title || 'Tesla Markets Management', {
      body: payload.body || 'A customer sent a new message.',
      icon: '/icons/tesla-app-icon-192.png',
      badge: '/icons/tesla-app-icon-192.png',
      tag: messageId || 'tesla-customer-message',
      renotify: false,
      data: {
        url: payload.url || '/admin.html?page=admin&app=tesla-markets-admin',
        conversationId: payload.conversationId || null
      },
      vibrate: [200, 100, 200],
      requireInteraction: true
    });
  })());
});

self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      client.postMessage({ type: 'TESLA_PUSH_SUBSCRIPTION_CHANGED' });
    }
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = event.notification.data?.url || '/admin.html?page=admin&app=tesla-markets-admin';
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.focus();
        if ('navigate' in client) await client.navigate(url);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(url);
  })());
});
