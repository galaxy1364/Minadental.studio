// Notification click, badge handler, and automatic OS Home Screen Widget updater
const WIDGET_CACHE_NAME = 'minadental-widget-v2';
const WIDGET_DATA_FALLBACK = {
  appName: 'مینادنتال',
  mood: 'happy',
  iconUrl: 'tooth-happy-192x192.png?v=3',
  badgeUrl: 'tooth-badge-96x96.png?v=3',
  themeColorHex: '#10B981',
  headline: 'برنامه کلینیک مرتب و آماده',
  subtitle: 'همگام‌سازی خودکار وضعیت مطب',
  overdueCount: 0,
  overdueCountFa: '۰',
  inProgressCount: 0,
  inProgressCountFa: '۰',
  completedCount: 0,
  completedCountFa: '۰',
  todayAppointmentsCount: 0,
  todayAppointmentsCountFa: '۰',
  nextAppointmentText: 'یونیت‌ها آماده پذیرش',
  openFinancialsCount: 0,
  openFinancialsTotalText: '۰ تومان',
  activeLabsCount: 0,
  activeImplantsCount: 0,
  progressPercent: 100,
};

async function readCachedWidgetData() {
  try {
    const cache = await caches.open(WIDGET_CACHE_NAME);
    const cached = (await cache.match('./widgets/widget-data.json')) || (await cache.match('widgets/widget-data.json'));
    if (cached) {
      return await cached.json();
    }
  } catch {
    // ignore
  }
  return WIDGET_DATA_FALLBACK;
}

async function refreshAllOsWidgets(overridePayload) {
  if (!self.widgets || typeof self.widgets.updateByTag !== 'function') return;
  const dataObj = overridePayload || (await readCachedWidgetData());
  const dataStr = JSON.stringify(dataObj);

  const tags = [
    { tag: 'minadental-mood-2x2', tplUrl: './widgets/minadental-mood-2x2.json' },
    { tag: 'minadental-clinic-2x1', tplUrl: './widgets/minadental-clinic-2x1.json' },
  ];

  for (const item of tags) {
    try {
      const tplRes = await fetch(item.tplUrl).catch(() => caches.match(item.tplUrl));
      if (!tplRes) continue;
      const template = await tplRes.text();
      await self.widgets.updateByTag(item.tag, { template, data: dataStr });
    } catch {
      // ignore if widget tag not installed on this platform
    }
  }
}

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'MINADENTAL_WIDGET_UPDATE' && event.data.payload) {
    event.waitUntil(
      (async () => {
        try {
          const cache = await caches.open(WIDGET_CACHE_NAME);
          await cache.put(
            './widgets/widget-data.json',
            new Response(JSON.stringify(event.data.payload), {
              headers: { 'Content-Type': 'application/json; charset=utf-8' },
            })
          );
        } catch {
          // ignore
        }
        await refreshAllOsWidgets(event.data.payload);
      })()
    );
  }
  if (event.data && event.data.type === 'MINADENTAL_SHOW_NOTIFICATION' && event.data.payload) {
    const p = event.data.payload;
    const delayMs = Math.max(0, Math.min(60000, Number(p.delayMs || 0)));
    event.waitUntil(
      new Promise((resolve) => {
        setTimeout(async () => {
          try {
            await self.registration.showNotification(p.title || 'مینادنتال', {
              body: p.body || 'یادآوری جدید در مطب مینادنتال',
              icon: p.icon || './tooth-happy-192x192.png?v=3',
              badge: p.badge || './tooth-badge-96x96.png?v=3',
              tag: p.tag || `minadental-${Date.now()}`,
              renotify: true,
              requireInteraction: Boolean(p.requireInteraction),
              vibrate: [200, 100, 200],
              dir: 'rtl',
              lang: 'fa',
              actions: [
                { action: 'open', title: 'مشاهده در برنامه' },
                { action: 'dismiss', title: 'بستن' },
              ],
              data: { url: p.url || './?module=reminders', mood: p.mood || 'happy' },
            });
          } catch {
            // ignore platform restrictions
          }
          resolve();
        }, delayMs);
      })
    );
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'minadental-reminder-digest') {
    event.waitUntil(
      (async () => {
        const widgetData = await readCachedWidgetData();
        const overdue = Number(widgetData.overdueCount || 0);
        const todayApts = Number(widgetData.todayAppointmentsCount || 0);
        const totalBadge = overdue + todayApts;
        if (self.navigator && typeof self.navigator.setAppBadge === 'function') {
          try {
            if (totalBadge > 0) await self.navigator.setAppBadge(totalBadge);
            else if (typeof self.navigator.clearAppBadge === 'function') await self.navigator.clearAppBadge();
          } catch {
            // ignore
          }
        }
        if (overdue > 0 || todayApts > 0) {
          await self.registration.showNotification('یادآوری روزانه مینادنتال', {
            body:
              widgetData.subtitle ||
              `${todayApts} نوبت امروز و ${overdue} مورد نیازمند پیگیری در مطب.`,
            icon: `./${widgetData.iconUrl || 'tooth-happy-192x192.png?v=3'}`,
            badge: './tooth-badge-96x96.png?v=3',
            tag: 'minadental-periodic-digest',
            renotify: true,
            vibrate: [200, 90, 200],
            dir: 'rtl',
            lang: 'fa',
            actions: [
              { action: 'open', title: 'مشاهده یادآورها' },
              { action: 'dismiss', title: 'بستن' },
            ],
            data: { url: './?module=reminders' },
          });
        }
        await refreshAllOsWidgets(widgetData);
      })()
    );
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'minadental-reminder-sync') {
    event.waitUntil(refreshAllOsWidgets());
  }
});

self.addEventListener('widgetinstall', (event) => {
  event.waitUntil(refreshAllOsWidgets());
});

self.addEventListener('widgetresume', (event) => {
  event.waitUntil(refreshAllOsWidgets());
});

self.addEventListener('widgetclick', (event) => {
  const targetUrl =
    event.action === 'appointments' ? './?module=appointments' : './?module=reminders';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client && typeof client.navigate === 'function') {
            return client.navigate(targetUrl).catch(() => client);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;
  const targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) || './?module=reminders';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client && typeof client.navigate === 'function') {
            return client.navigate(targetUrl).catch(() => client);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      const widgetData = await readCachedWidgetData();
      let payload = {};
      try {
        payload = event.data ? event.data.json() : {};
      } catch {
        payload = { body: event.data ? event.data.text() : '' };
      }
      const mood = payload.mood || widgetData.mood || 'happy';
      const iconFile =
        mood === 'crying'
          ? './tooth-crying-192x192.png?v=3'
          : mood === 'surprised'
          ? './tooth-surprised-192x192.png?v=3'
          : './tooth-happy-192x192.png?v=3';
      const title = payload.title || 'مینادنتال';
      const body = payload.body || widgetData.subtitle || 'یادآوری جدید در مطب مینادنتال';
      const badgeCount = Number(payload.badgeCount);
      if (Number.isFinite(badgeCount) && self.navigator) {
        try {
          if (badgeCount > 0 && typeof self.navigator.setAppBadge === 'function') {
            await self.navigator.setAppBadge(badgeCount);
          } else if (badgeCount === 0 && typeof self.navigator.clearAppBadge === 'function') {
            await self.navigator.clearAppBadge();
          }
        } catch {
          // ignore unsupported platforms
        }
      }
      await self.registration.showNotification(title, {
        body,
        icon: iconFile,
        badge: './tooth-badge-96x96.png?v=3',
        tag: payload.tag || `minadental-push-${Date.now()}`,
        renotify: true,
        silent: false,
        requireInteraction: Boolean(payload.urgent),
        vibrate: payload.urgent ? [300, 100, 300, 100, 300] : [220, 100, 220],
        dir: 'rtl',
        lang: 'fa',
        actions: [
          { action: 'open', title: 'مشاهده فوری' },
          { action: 'dismiss', title: 'بستن' },
        ],
        data: { url: payload.url || './?module=reminders', mood },
      });
    })()
  );
});


