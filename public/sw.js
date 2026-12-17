const CACHE_NAME = 'amazetrack-v28';
const PRECACHE_ASSETS = [
  '/manifest.json',
  '/pwa-192x192.png',
  '/pwa-maskable-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/apple-touch-icon-180x180.png',
  '/apple-touch-icon-precomposed.png',
  '/icon.png',
  '/icon.svg',
  '/favicon.ico',
  '/favicon-32x32.png',
  '/favicon-16x16.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch(() => {});
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => clients.claim())
  );
});

// Let all document navigations (and mobile auth/proxy redirects) pass straight through natively.
// Only cache static icon/manifest assets with network-first fallback.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (!event.request.url.startsWith('http')) return;

  // Never intercept top-level page navigations so OAuth/Cloud Run redirects and fresh HTML
  // never fail with opaque-redirect or stale bundle errors on mobile browsers / PWAs.
  if (event.request.mode === 'navigate') {
    return;
  }

  const url = new URL(event.request.url);

  // Bypass cross-origin, Vite dev modules, source files, Firebase Auth handlers, and API calls.
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/__/auth/') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.endsWith('.ts') ||
    url.pathname.endsWith('.tsx') ||
    url.pathname.endsWith('.jsx')
  ) {
    return;
  }

  // Network-first for manifest and icon files only
  const isIconOrManifest =
    url.pathname.includes('manifest.json') ||
    url.pathname.includes('manifest.webmanifest') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.ico') ||
    url.pathname.startsWith('/icons/');

  if (isIconOrManifest) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) return cached;
          return new Response('', { status: 404 });
        })
    );
  }
});

// ============================================================
// MOBILE PUSH & BACKGROUND NOTIFICATIONS
// ============================================================

// 1. Push Event - Triggered when server sends a Web Push notification
self.addEventListener('push', (event) => {
  let payload = {
    title: 'AmazeTrack 🏃',
    body: 'You have a new running update.',
    url: '/',
    tag: 'amazetrack-notice'
  };

  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const notificationOptions = {
    body: payload.body,
    icon: payload.icon || '/icon.png',
    badge: payload.badge || '/icon.png',
    vibrate: [250, 100, 250],
    tag: payload.tag || 'amazetrack-alert',
    renotify: true,
    requireInteraction: true,
    data: {
      url: payload.url || '/',
      timestamp: Date.now()
    },
    actions: [
      { action: 'open', title: 'Open AmazeTrack' }
    ]
  };

  event.waitUntil(
    self.registration.showNotification(payload.title, notificationOptions)
  );
});

// 2. Notification Click Event - Handles tapping the notification on mobile lock screen/drawer
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetPath = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // If a window is already open, focus it and navigate
      for (let i = 0; i < windowClients.length; i++) {
        const client = windowClients[i];
        if ('focus' in client) {
          if (client.url && !client.url.includes(targetPath)) {
            client.navigate(targetPath);
          }
          return client.focus();
        }
      }
      // Otherwise open a new window with the destination URL
      if (clients.openWindow) {
        return clients.openWindow(targetPath);
      }
    })
  );
});

// 3. Client Message Event - Allows in-app or background timers to display mobile notifications
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SHOW_NOTIFICATION') {
    const { title, options } = event.data;
    const finalOptions = {
      icon: '/icon.png',
      badge: '/icon.png',
      vibrate: [250, 100, 250],
      tag: 'amazetrack-alert',
      renotify: true,
      requireInteraction: true,
      ...options,
      data: {
        url: options?.url || '/',
        timestamp: Date.now(),
        ...(options?.data || {})
      }
    };

    self.registration.showNotification(title || 'AmazeTrack 🏃', finalOptions);
  }

  if (event.data.type === 'SCHEDULED_NOTIFICATION') {
    const { title, options, delayMs } = event.data;
    setTimeout(() => {
      self.registration.showNotification(title || 'AmazeTrack 🏃', {
        icon: '/icon.png',
        badge: '/icon.png',
        vibrate: [250, 100, 250],
        tag: 'amazetrack-test',
        renotify: true,
        ...options,
        data: {
          url: options?.url || '/',
          timestamp: Date.now(),
          ...(options?.data || {})
        }
      });
    }, delayMs || 1000);
  }
});
