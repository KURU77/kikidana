/* 聞き棚 — オフライン用サービスワーカー
   HTML はネットワーク優先（更新をすぐ反映）、それ以外はキャッシュ優先。 */
var CACHE = 'kikidana-v3';
var ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

/* アプリの画面（index.html）の控え。
   同じドメインの別アプリがキャッシュをまとめて消すことがあるので、IndexedDB にも置いておく。 */
function shell(mode, fn){
  return new Promise(function(ok, ng){
    var r = indexedDB.open('kikidana-shell', 1);
    r.onupgradeneeded = function(){ r.result.createObjectStore('f'); };
    r.onerror = function(){ ng(r.error); };
    r.onsuccess = function(){
      var d = r.result, t = d.transaction('f', mode), q = fn(t.objectStore('f'));
      t.oncomplete = function(){ d.close(); ok(q.result); };
      t.onabort = function(){ d.close(); ng(t.error); };
    };
  });
}
function keep(res){
  var forText = res.clone();
  return Promise.all([
    caches.open(CACHE).then(function(c){ return c.put('./index.html', res); }),
    forText.text().then(function(html){ return shell('readwrite', function(s){ return s.put(html, 'index.html'); }); })
  ]);
}
function saved(){
  return caches.open(CACHE).then(function(c){ return c.match('./index.html'); }).catch(function(){}).then(function(m){
    return m || shell('readonly', function(s){ return s.get('index.html'); }).then(function(html){
      return html ? new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }) : undefined;
    });
  });
}

self.addEventListener('install', function(e){
  e.waitUntil(
    caches.open(CACHE).then(function(c){ return c.addAll(ASSETS.map(function(u){ return new Request(u, { cache: 'reload' }); })).then(function(){ return c.match('./index.html'); }); }).then(keep).then(function(){ return self.skipWaiting(); })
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
    var net = fetch(req).then(function(res){
      if(res.ok && !res.redirected && new URL(req.url).pathname === new URL('./', self.registration.scope).pathname){
        var copy = res.clone();
        e.waitUntil(keep(copy));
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
