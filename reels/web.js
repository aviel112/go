// 12.12: the dashboard on the internet, like the trainee app. This file loads before the page's own scripts, in place of data.js.
// It keeps the last data in the phone (so the page opens at once), logs in against the Google server (the password is checked
// there, never here), and answers the page's own server calls (/stamp, /data, /control/said ...) from that server.
(function () {
  var API = 'https://script.google.com/macros/s/AKfycbyEVRiwDzwsp07moNM2kHhZg9toAIy9FfhX0PNgjZ6RC6xOGQv3GZnCcNTPlfHxHZOC/exec', K = 'dash_tok', DK = 'dash_data', OV = 'dash_ov';
  // 12.12 (Aviel: "בלי סיסמה"): the personal link carries a login made by the Mac; it is kept here and removed from the address
  // it stays in the address (?k=): on the iPhone a home-screen icon keeps its own storage and opens the address it was saved with
  var lk = location.search.match(/[?&]k=([a-f0-9]{40,80})/) || location.hash.match(/(?:^#|&)k=([a-f0-9]{40,80})/);
  if (lk) {
    localStorage.setItem(K, lk[1]);
    if (!/[?&]k=/.test(location.search)) history.replaceState(null, '', location.pathname + '?k=' + lk[1]);
  }
  var tok = localStorage.getItem(K), raw = null;
  try { raw = JSON.parse(localStorage.getItem(DK) || 'null'); } catch (e) {}
  localStorage.setItem('aviel_gate', 'web');   // the page's own gate is replaced by the server login below
  window.__WEB = 1;
  window.DATA = raw && raw.payload ? withOv(raw).data : null;
  var gated = !(tok && window.DATA);   // our login screen is up: the page's own calls get a quiet "not now", never a reload
  var css = 'position:fixed;inset:0;z-index:99;background:#141416;color:#f1efe8;display:grid;place-items:center;padding:24px;font:17px -apple-system,system-ui,sans-serif;direction:rtl;text-align:center';

  function call(o) {
    o.t = localStorage.getItem(K);
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(o) }).then(function (r) { return r.json(); });
  }
  function ovs() { try { return JSON.parse(localStorage.getItem(OV) || '[]'); } catch (e) { return []; } }
  // a "תזמנתי" pressed here shows at once; it stays until the Mac has taken it and pushed new data (pushed is the server's clock)
  function withOv(j) {
    var p = j.payload, o = ovs().filter(function (x) { return x.at >= (j.pushed || 0); });
    if (!o.length || !p || !p.data) return p || {};
    var d = JSON.parse(JSON.stringify(p.data));
    o.forEach(function (x) { (d.schedule || []).forEach(function (s) { if (s.id === x.id) { if (x.kind === 'trial') s.trial_said = x.on; else s.said = x.on; } }); });
    return { data: d, control: p.control };
  }
  function keep(j) {
    try { localStorage.setItem(DK, JSON.stringify(j)); } catch (e) {}
    localStorage.setItem(OV, JSON.stringify(ovs().filter(function (x) { return x.at >= (j.pushed || 0); })));
  }
  function resp(x, code) { return new Response(JSON.stringify(x), { status: code || 200, headers: { 'Content-Type': 'application/json' } }); }
  // a press on the phone: queued at Google, done by the Mac (about 20 seconds), then the result and the new data come back
  function act(o, wait) {
    o.a = 'act';
    try { var el = document.getElementById('toast'); el.textContent = o.op === 'refresh' ? 'המחשב מושך מספרים חדשים, זה לוקח עד דקה...' : 'שולח למחשב...'; el.classList.remove('bad'); el.classList.add('on'); } catch (e) {}
    return call(o).then(function (j) {
      if (j.login) { lost(); throw 0; }
      if (!j.ok) return { ok: false, error: j.error || 'לא נשמר. לנסות שוב.' };
      var end = Date.now() + wait;
      return new Promise(function (done) {
        (function poll() {
          setTimeout(function () {
            call({ a: 'res', aid: j.aid }).then(function (q) {
              if (q.done) return call({ a: 'data' }).then(function (d) { if (d.ok && d.payload) keep(d); done(q.r || { ok: true }); }, function () { done(q.r || { ok: true }); });
              if (Date.now() > end) return done({ ok: true, late: true, msg: 'נשלח למחשב. הוא לא ענה עדיין, כנראה כבוי או ישן. זה יבוצע כשהוא יתעורר.' });
              poll();
            }, function () { if (Date.now() > end) done({ ok: false, error: 'אין חיבור. לנסות שוב.' }); else poll(); });
          }, 2500);
        })();
      });
    });
  }
  function ctl() { var r = JSON.parse(localStorage.getItem(DK) || '{}'); return (r.payload && r.payload.control) || {}; }
  function lost() { localStorage.removeItem(K); if (!gated) { gated = true; login('הכניסה פגה. צריך להיכנס שוב.'); } }

  var of = window.fetch.bind(window);
  window.fetch = function (u, o) {
    if (typeof u !== 'string' || u.charAt(0) !== '/') return of(u, o);
    var p = u.split('?')[0];
    if (gated && p !== '/index.html') return Promise.resolve(resp({}, 503));
    if (p === '/stamp' || p === '/ping') return call({ a: 'stamp' }).then(function (j) { if (j.login) lost(); return resp(j.ok ? { stamp: j.stamp } : {}, j.ok ? 200 : 503); });
    if (p === '/refresh') return act({ op: 'refresh' }, 150000).then(function () { return call({ a: 'data' }); }).then(function (j) {
      if (j.login) { lost(); throw 0; }
      if (!j.ok || !j.payload) throw 0;
      keep(j); return resp({ stamp: j.stamp, result: { ok: true, sources: {} }, data: withOv(j).data });
    });
    if (p === '/data') return call({ a: 'data' }).then(function (j) {
      if (j.login) { lost(); throw 0; }
      if (!j.ok || !j.payload) throw 0;
      keep(j); return resp({ stamp: j.stamp, data: withOv(j).data });
    });
    if (p === '/control') return Promise.resolve(resp(ctl()));
    var b = {}; try { b = JSON.parse(o && o.body || '{}'); } catch (e) {}
    if (p === '/control/said') {   // shows green at once; the Mac confirms in the background
      return call({ a: 'act', op: 'said', id: b.id, on: b.on !== false, kind: b.kind }).then(function (j) {
        if (j.login) { lost(); throw 0; }
        if (!j.ok) return resp({ ok: false, error: j.error || 'לא נשמר. לנסות שוב.' });
        var a = ovs(); a.push({ id: b.id, on: b.on !== false, kind: b.kind === 'trial' ? 'trial' : 'regular', at: j.at }); localStorage.setItem(OV, JSON.stringify(a.slice(-30)));
        return resp({ ok: true, msg: b.on === false ? 'הסימון בוטל. המחשב יעדכן תוך חצי דקה.' : 'נשמר. אם הפוסט לא יעלה בזמן, המערכת מעלה אותו עשר דקות אחרי.' });
      });
    }
    if (p === '/control/move' || p === '/control/music') {   // waits for the Mac's answer (a clash question, an error, or done)
      var q = p === '/control/move' ? { op: 'move', id: b.id, to: b.at, force: !!b.force } : { op: 'music', id: b.id, mode: b.mode };
      return act(q, 75000).then(function (r) { r.state = ctl(); return resp(r); });
    }
    if (p === '/index.html') return of('index.html', o);
    return of(u, o);
  };

  // ---- first time on this phone, or the login expired: our own screen, on top of everything
  if (!gated) return;
  function screen(html) {
    var d = document.getElementById('wlog') || document.createElement('div');
    d.id = 'wlog'; d.style.cssText = css; d.innerHTML = html;
    (document.body || document.documentElement).appendChild(d); return d;
  }
  function loadThen() {
    screen('<div><h1 style="font-size:26px;margin:0 0 8px">דשבורד רילסים</h1><p style="color:#a8a49a;margin:0">טוען את הנתונים...</p></div>');
    call({ a: 'data' }).then(function (j) {
      if (j.login) { localStorage.removeItem(K); return login(''); }
      if (!j.ok || !j.payload) return screen('<div><h1 style="font-size:24px;margin:0 0 8px">עוד אין נתונים</h1><p style="color:#a8a49a;margin:0">המחשב עוד לא שלח עדכון. לנסות שוב בעוד כמה דקות.</p></div>');
      keep(j); location.reload();
    }).catch(function () { screen('<div><h1 style="font-size:24px;margin:0 0 8px">אין חיבור</h1><p style="color:#a8a49a;margin:0">לבדוק את האינטרנט ולפתוח שוב.</p></div>'); });
  }
  function login(err) {
    var d = screen('<form style="width:min(340px,100%)"><h1 style="font-size:28px;margin:0 0 6px">דשבורד רילסים</h1><p style="color:#a8a49a;margin:0;font-size:15px">אותה סיסמה של הדשבורד</p>' +
      '<input type="password" autocomplete="current-password" aria-label="סיסמה" required style="width:100%;box-sizing:border-box;font:inherit;color:#f1efe8;background:#1d1d21;border:1px solid #3a3a40;border-radius:12px;padding:14px;margin:18px 0 10px;text-align:center">' +
      '<button style="width:100%;font:inherit;font-weight:700;border:0;background:#f1efe8;color:#141416;padding:14px;border-radius:12px">כניסה</button><div role="alert" style="color:#e57373;font-size:14px;min-height:20px;margin-top:10px"></div></form>');
    var f = d.querySelector('form'), i = d.querySelector('input'), e = d.querySelector('[role=alert]'), bt = d.querySelector('button');
    e.textContent = err || ''; setTimeout(function () { i.focus(); }, 50);
    f.onsubmit = function (ev) {
      ev.preventDefault(); bt.disabled = true; e.textContent = '';
      call({ a: 'login', p: i.value }).then(function (j) {
        bt.disabled = false;
        if (!j.ok) { e.textContent = j.error || 'לא הצלחתי להיכנס.'; i.select(); return; }
        localStorage.setItem(K, j.t); loadThen();
      }).catch(function () { bt.disabled = false; e.textContent = 'אין חיבור לשרת. לנסות שוב.'; });
    };
  }
  function go() { tok ? loadThen() : login(''); }
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();
