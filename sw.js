/**
 * ============================================================================
 * sw.js - Progressive Web App Service Worker (PDPA Compliant & Edge Compatible)
 * ระบบจองห้องประชุมออนไลน์ เทศบาลเมืองสมุทรสงคราม
 * ============================================================================
 */

// 1. Install Event: ข้ามขั้นตอนรอและบังคับใช้ Service Worker ทันที
self.addEventListener('install', function(event) {
  event.waitUntil(self.skipWaiting());
});

// 2. Activate Event: ควบคุม Client ทั้งหมดทันทีหลังติดตั้ง
self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(cacheNames) {
      // ล้างแคชเก่าทิ้งทั้งหมดเพื่อความปลอดภัยทางข้อมูล (PDPA)
      return Promise.all(
        cacheNames.map(function(cacheName) {
          return caches.delete(cacheName);
        })
      );
    }).then(function() {
      return self.clients.claim();
    })
  );
});

// 3. Fetch Event (Required for PWA Installability in Edge/Chrome)
// บังคับส่งผ่านเครือข่าย (Network-Only) แบบสดๆ 100% ไม่มีการเก็บแคชข้อมูลส่วนตัวหรือข้อมูลการจองตามกฎ PDPA
self.addEventListener('fetch', function(event) {
  event.respondWith(
    fetch(event.request).catch(function() {
      // กรณีออฟไลน์ (สำหรับ Static Assets พื้นฐานที่ไม่ใช่ API ของ GAS)
      if (event.request.mode === 'navigate') {
        return caches.match('./index.html');
      }
    })
  );
});
