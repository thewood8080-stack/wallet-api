// sw.js - Service Worker
// מאפשר התקנת האפליקציה כ-PWA על מסך הבית של הטלפון

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', () => clients.claim());
