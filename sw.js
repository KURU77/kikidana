/* 聞き棚 — オフライン用サービスワーカー
   HTML はネットワーク優先（更新をすぐ反映）、それ以外はキャッシュ優先。 */
var CACHE = 'kikidana-v2';
var ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', function(e){
  e.waitUntil(
    caches.open(CACHE).then(function(c){ return c.addAll(ASSETS.map(function(u){ return new Request(u, { cache: 'reload' }); })); }).then(function(){ return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.map(function(k){ return k!==CACHE && k.indexOf('kikidana-')===0 ? caches.delete(k) : null; }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(e){
  var req = e.request;
  if(req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  var wantsHTML = req.mode === 'navigate' ||
    (req.headers.get('accept') || '').indexOf('text/html') >= 0;

  if(wantsHTML){
    // 圏外だけでなく「つながっているのに遅い」ときも、3秒で保存済みの画面に切り替える
    var saved = function(){ return caches.open(CACHE).then(function(c){ return c.match('./index.html'); }); };
    var net = fetch(req).then(function(res){
      if(res.ok && !res.redirected && new URL(req.url).pathname === new URL('./', self.registration.scope).pathname){
        var copy = res.clone();
        e.waitUntil(caches.open(CACHE).then(function(c){ return c.put('./index.html', copy); }));
      }
      return res;
    });
    e.waitUntil(net.catch(function(){}));
    var slow = new Promise(function(ok){ setTimeout(ok, 3000); }).then(saved).then(function(m){ return m || net; });
    e.respondWith(Promise.race([net, slow]).catch(function(){ return saved().then(function(m){ return m || Response.error(); }); }));
    return;
  }

  e.respondWith(
    caches.match(req).then(function(hit){
      return hit || fetch(req).then(function(res){
        if(res && res.status === 200 && res.type === 'basic'){
          var copy = res.clone();
          caches.open(CACHE).then(function(c){ c.put(req, copy); });
        }
        return res;
      });
    })
  );
});
