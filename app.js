/* Home Workout: screens and storage. Training rules live in logic.js. */
(function () {
  const L = LOGIC, D = DATA;
  const KEY = 'hw_state_v1';
  const $ = (s) => document.querySelector(s);
  const app = $('#app'), nav = $('#nav'), sheet = $('#sheet'), restEl = $('#rest');
  const DAY = 86400000;

  // ---------- storage ----------
  function fresh() {
    const now = Date.now();
    return {
      v: 1, sessions: [], body: [], draft: null, lastBackup: null,
      // Starting order from the owner: Back was last, Push before it, Legs longest ago.
      seedLast: { push: new Date(now - 3 * DAY).toISOString(), back: new Date(now - DAY).toISOString() },
      settings: { dbStep: 1 },
    };
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.v === 1) { if (!s.profile) s.profile = { name: 'Anthony', owner: true }; return s; } // data from before profiles existed
    } catch (e) { /* start fresh */ }
    return fresh(); // no profile yet: the welcome screen asks who this is
  }
  let S = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(S));
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

  // ---------- small helpers ----------
  let view = 'home', arg = null, hist = 'sessions';

  // ---------- install button (Chrome on Android offers this event) ----------
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (view === 'home' || view === 'welcome' || view === 'more') render(); });
  window.addEventListener('appinstalled', () => { installEvt = null; render(); });
  const installCard = () => (installEvt ? '<div class="card"><p><b>Put this app on your home screen</b></p><button class="pri" data-act="install">Install app</button></div>' : '');

  // ---------- WELCOME: who is using this phone? ----------
  function vWelcome() {
    return '<h1>Welcome</h1><p class="mut">This phone keeps its own workouts. Nobody else can see them.</p>' + installCard() +
      '<div class="card"><div class="lab" style="margin-top:0">Your name</div><input id="pname" placeholder="Type your name" maxlength="20" autocomplete="off">' +
      '<p style="margin-top:14px">Pick one:</p>' +
      '<p><button class="pri" data-act="newperson" data-v="0.35">I am new to lifting</button></p>' +
      '<p><button class="wide" data-act="newperson" data-v="0.55">I have lifted before</button></p>' +
      '<p class="small mut">Both start with light weights. You change them as you go, and the app remembers yours.</p></div>' +
      '<p><button class="wide ghost" data-act="owner">I am Anthony. Use my weights.</button></p>';
  }
  const go = (v, a) => { view = v; arg = a === undefined ? null : a; render(); window.scrollTo(0, 0); };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const gname = (g) => D.GROUP_NAMES[g];
  const fmtDate = (d) => new Date(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const mmss = (sec) => { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
  function agoText(d) {
    if (!d) return 'not logged yet';
    const n = L.daysBetween(d, Date.now());
    return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago';
  }
  const unitWord = (ex) => (ex.unit === 'sec' ? 'seconds' : 'reps') + (ex.uni ? ' each side' : '');
  const setText = (ex, s) => L.fmtLoad(ex, s) + ' × ' + s.reps + (ex.unit === 'sec' ? ' sec' : '');

  // ---------- sound, vibration, screen on ----------
  let actx = null, wake = null;
  function primeAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { /* no sound */ } }
  function tone(times, freq, len, gap, vol, type) {
    if (!actx) return;
    for (let i = 0; i < times; i++) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq; o.connect(g); g.connect(actx.destination);
      const t = actx.currentTime + i * (len + gap);
      g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + len - 0.03); g.gain.linearRampToValueAtTime(0.0001, t + len);
      o.start(t); o.stop(t + len + 0.01);
    }
  }
  function beep(times, freq) {
    if (navigator.vibrate) navigator.vibrate(times > 1 ? [300, 150, 300] : 150);
    tone(times, freq || 880, 0.22, 0.08, 0.5);
  }
  // Loud alarm: rest is over.
  function alarm() {
    if (navigator.vibrate) navigator.vibrate([600, 200, 600, 200, 600]);
    tone(3, 1040, 0.5, 0.2, 0.9, 'square');
    if (document.hidden && window.Notification && Notification.permission === 'granted' && navigator.serviceWorker) {
      navigator.serviceWorker.ready.then((r) => r.showNotification('Rest is over', { body: 'Do your next set.', tag: 'rest', vibrate: [600, 200, 600] })).catch(() => {});
    }
  }
  function say(n) {
    if (S.settings.voice === false || !window.speechSynthesis) return;
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(String(n)); u.rate = 1.2; u.volume = 1; speechSynthesis.speak(u); } catch (e) { /* no voice */ }
  }
  async function keepAwake() { try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch (e) { /* fine */ } }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (view === 'workout' || view === 'hiitrun')) keepAwake(); });

  // ---------- rest timer ----------
  let restInt = null, restBeeped = false, restTick = 0;
  function startRest(sec, label) {
    S.draft.restEnd = Date.now() + sec * 1000; S.draft.restLabel = label; restBeeped = false; restTick = 0; save(); tickRest();
  }
  function stopRest() { if (S.draft) { S.draft.restEnd = null; save(); } restEl.hidden = true; }
  function tickRest() {
    const d = S.draft;
    if (!d || !d.restEnd || view !== 'workout') { restEl.hidden = true; return; }
    const left = (d.restEnd - Date.now()) / 1000;
    restEl.hidden = false;
    if (left > 0) {
      const sec = Math.ceil(left);
      if (sec <= 3 && sec !== restTick) { restTick = sec; tone(1, 660, 0.12, 0, 0.5); } // 3, 2, 1
      restEl.className = '';
      restEl.innerHTML = '<div class="row"><div class="grow"><div class="small">Rest. ' + esc(d.restLabel || '') + '</div><div class="time">' + mmss(left) +
        '</div></div><button class="sm" data-act="rest+">+30 s</button><button class="sm" data-act="restskip">Skip</button></div>';
    } else {
      if (!restBeeped) { restBeeped = true; alarm(); }
      restEl.className = 'go';
      restEl.innerHTML = '<div class="row"><div class="grow"><div class="time">Go!</div><div class="small">Rest is over. Do your next set.</div></div><button class="sm" data-act="restskip">OK</button></div>';
      if (left < -120) stopRest();
    }
  }
  restInt = setInterval(() => { tickRest(); tickPacer(); if (view === 'hiitrun') tickHiit(); }, 200);

  // ---------- nav ----------
  function renderNav() {
    const hide = view === 'workout' || view === 'preview' || view === 'hiitrun' || view === 'welcome';
    nav.hidden = hide; nav.style.display = hide ? 'none' : 'flex';
    const tabs = [['home', 'Today'], ['history', 'History'], ['hiit', 'Bike'], ['more', 'More']];
    nav.innerHTML = tabs.map((t) => '<button data-go="' + t[0] + '" class="' + (view === t[0] || (t[0] === 'history' && view === 'exercise') ? 'on' : '') + '">' + t[1] + '</button>').join('');
  }

  // ---------- pictures ----------
  function picHtml(ex) {
    let h = '';
    if (ex.pic) h += '<div class="pic"><img src="img/' + ex.pic + '_0.jpg" alt="' + esc(ex.name) + ', start position"><img class="b" src="img/' + ex.pic + '_1.jpg" alt="' + esc(ex.name) + ', end position"></div>';
    if (ex.picNote) h += '<p class="small mut">' + esc(ex.picNote) + '</p>';
    return h;
  }
  const thumb = (ex) => (ex.pic ? '<img class="th" loading="lazy" src="img/' + ex.pic + '_1.jpg" alt="">' : '<div class="th"></div>');

  // ---------- rep timer: counts the reps out loud so you do not have to ----------
  let pacer = null;
  function startPacer() {
    const d = S.draft, it = d.items[d.ei], ex = L.getEx(it.exId), ci = curSetIndex(it);
    if (ci < 0) return;
    stopRest();
    pacer = { start: Date.now() + 3000, per: (S.settings.repSec || 3) * 1000, target: it.sets[ci].reps, sec: ex.unit === 'sec', last: -99, count: 0 };
    keepAwake(); render();
  }
  function endPacer(n) {
    const d = S.draft, it = d.items[d.ei], ci = curSetIndex(it);
    pacer = null;
    if (ci >= 0 && n > 0) { it.sets[ci].reps = n; setDone(); } else render();
  }
  function tickPacer() {
    if (!pacer) return;
    if (view !== 'workout') { pacer = null; return; }
    const box = $('#pacer'), t = Date.now() - pacer.start;
    let big, top, sub;
    if (t < 0) {
      const n = Math.ceil(-t / 1000);
      if (n !== pacer.last) { pacer.last = n; tone(1, 520, 0.12, 0, 0.5); }
      top = 'Get ready'; big = n; sub = 'Starts after the countdown';
    } else if (pacer.sec) {
      const left = pacer.target - t / 1000, n = Math.ceil(left);
      pacer.count = Math.floor(t / 1000);
      if (left <= 0) { alarm(); return endPacer(pacer.target); }
      if (n !== pacer.last) { pacer.last = n; if (n <= 3) tone(1, 660, 0.12, 0, 0.5); }
      top = 'Hold'; big = n; sub = 'seconds left';
    } else {
      const n = Math.floor(t / pacer.per) + 1;
      if (n !== pacer.last) {
        pacer.last = n; pacer.count = n; say(n);
        if (n === pacer.target) { tone(2, 1040, 0.15, 0.08, 0.6); if (navigator.vibrate) navigator.vibrate([200, 100, 200]); }
        else { tone(1, 700, 0.1, 0, 0.5); if (navigator.vibrate) navigator.vibrate(80); }
      }
      top = 'Rep'; big = n; sub = n < pacer.target ? 'Target: ' + pacer.target : n === pacer.target ? 'Target reached! Stop, or keep going.' : 'Bonus reps. Nice.';
    }
    if (box) box.innerHTML = '<div class="mut">' + top + '</div><div class="cnt">' + big + '</div><div>' + sub + '</div>';
  }

  // ---------- HOME ----------
  function vHome() {
    const d = S.draft;
    let h = '<h1>Hi ' + esc(S.profile.name) + '</h1>' + installCard();
    if (d && d.started) {
      h += '<div class="card"><p class="mut">Workout in progress</p><div class="big">' + gname(d.group) + ' + Abs</div>' +
        '<p><button class="pri" data-act="resume">Continue workout</button></p>' +
        '<p><button class="wide ghost danger" data-act="discard">Throw this workout away</button></p></div>';
      return h;
    }
    const g = L.nextGroup(S);
    h += '<div class="card"><p class="mut">Your next workout</p><div class="big">' + gname(g) + ' + Abs</div>' +
      '<p class="mut">Last ' + gname(g) + ' day: ' + agoText(L.lastTrained(S, g)) + '. It has waited the longest.</p>' +
      '<p><button class="pri" data-act="plan" data-g="' + g + '">Start ' + gname(g) + ' day</button></p></div>';
    h += '<div class="card"><p class="mut">Or pick another day</p><div class="row">' +
      ['push', 'back', 'legs'].filter((x) => x !== g).map((x) =>
        '<button class="grow" data-act="plan" data-g="' + x + '">' + gname(x) + '<br><span class="small mut">' + agoText(L.lastTrained(S, x)) + '</span></button>').join('') +
      '</div></div>';
    const a = L.hiitAdvice(S, Date.now());
    h += '<div class="card"><p class="mut">Bike HIIT (fat burning)</p><p>' + esc(a.why) + '</p>' +
      (a.ok ? '<button class="wide" data-go="hiit">Open bike timer</button>' : '') + '</div>';
    const lb = S.lastBackup ? L.daysBetween(S.lastBackup, Date.now()) : null;
    if (S.sessions.length >= 3 && (lb === null || lb >= 14)) {
      h += '<div class="warnbox">Time to save a backup. <button class="sm" data-go="more">Go to backup</button></div>';
    }
    h += '<p class="small mut">Abs show when body fat comes down. Follow the plan, do the bike, eat enough protein. The app remembers the rest for you.</p>';
    return h;
  }

  // ---------- PREVIEW ----------
  function planGroup(g) {
    const lay = L.layoffLevel(S, g, Date.now());
    S.draft = L.buildSession(g, S, lay); save(); go('preview');
  }
  function rebuildLayoff(lay) {
    const d = S.draft; d.layoff = lay;
    d.items = d.items.map((it) => L.makeItem(L.getEx(it.exId), S, lay)); save(); render();
  }
  function itemLine(it) {
    const ex = L.getEx(it.exId), s0 = it.sets[it.sets.length - 1];
    return it.sets.length + ' sets × ' + s0.reps + (ex.unit === 'sec' ? ' sec' : '') + ' · ' + L.fmtLoad(ex, s0);
  }
  function vPreview() {
    const d = S.draft; if (!d) return vHome();
    const lays = ['Under 10 days', '10+ days', '3+ weeks'];
    let h = '<button class="sm ghost" data-act="cancelplan">← Back</button><h1>' + gname(d.group) + ' + Abs</h1>' +
      '<p class="mut">How long since your last ' + gname(d.group) + ' day?</p><div class="row wrap">' +
      lays.map((t, i) => '<button class="chip ' + (d.layoff === i ? 'on' : '') + '" data-act="layoff" data-i="' + i + '">' + t + '</button>').join('') + '</div>';
    if (d.layoff === 1) h += '<div class="note">First set of each exercise is 10% lighter. Then normal.</div>';
    if (d.layoff === 2) h += '<div class="note">Everything is 15 to 20% lighter and only 2 sets. Ease back in.</div>';
    h += '<div class="card">' + d.items.map((it, i) => {
      const ex = L.getEx(it.exId);
      return '<div class="item"><div class="row">' + thumb(ex) + '<div class="grow"><div class="t">' + (i + 1) + '. ' + esc(ex.name) + '</div><div class="mut small">' + itemLine(it) + '</div></div></div>' +
        '<div class="row" style="margin-top:8px"><button class="sm" data-act="swap" data-i="' + i + '">Swap</button>' +
        '<button class="sm ghost danger" data-act="remove" data-i="' + i + '">Remove</button></div></div>';
    }).join('') + '<div class="item"><button class="wide" data-act="add">+ Add an exercise</button></div></div>';
    h += '<p class="small mut">Warm up first: 5 easy minutes on the bike, then 1 light set of exercise 1.</p>' +
      '<button class="pri" data-act="begin">Start workout</button>';
    return h;
  }

  // ---------- picker sheet ----------
  function openSheet(html) { sheet.innerHTML = '<div class="in">' + html + '<p><button class="wide ghost" data-act="closesheet">Close</button></p></div>'; sheet.hidden = false; }
  function closeSheet() { sheet.hidden = true; sheet.innerHTML = ''; }
  function pickerList(list, act, i) {
    return list.map((e) => '<div class="item"><button class="wide" style="text-align:left" data-act="' + act + '" data-i="' + i + '" data-id="' + e.id + '"><span class="row">' + thumb(e) + '<span class="grow">' +
      esc(e.name) + '<br><span class="small mut">' + gname(e.g) + ' · ' + esc(e.where) + '</span></span></span></button></div>').join('') || '<p class="mut">Nothing else to pick here.</p>';
  }
  function openSwap(i) {
    const used = S.draft.items.map((x) => x.exId);
    openSheet('<h2>Swap for…</h2>' + pickerList(L.alternatives(S.draft.items[i].exId, used), 'doswap', i));
  }
  function openAdd() {
    const used = S.draft.items.map((x) => x.exId);
    const list = D.EXERCISES.filter((e) => (e.g === S.draft.group || e.g === 'abs') && !used.includes(e.id));
    openSheet('<h2>Add an exercise</h2>' + pickerList(list, 'doadd', 0));
  }

  // ---------- WORKOUT ----------
  function curSetIndex(it) { const i = it.sets.findIndex((s) => !s.done); return i; }
  function nextOpenItem(from) {
    const n = S.draft.items.length;
    for (let k = 0; k < n; k++) { const i = (from + k) % n; if (curSetIndex(S.draft.items[i]) >= 0) return i; }
    return -1;
  }
  function vWorkout() {
    const d = S.draft; if (!d) return vHome();
    const total = d.items.reduce((a, it) => a + it.sets.length, 0);
    const done = d.items.reduce((a, it) => a + it.sets.filter((s) => s.done).length, 0);
    const it = d.items[d.ei], ex = L.getEx(it.exId), ci = curSetIndex(it);
    let h = '<div class="row"><div class="grow mut small">' + gname(d.group) + ' day · exercise ' + (d.ei + 1) + ' of ' + d.items.length + '</div>' +
      '<button class="sm" data-act="list">List</button></div><div class="bar"><i style="width:' + Math.round(100 * done / Math.max(1, total)) + '%"></i></div>';
    h += '<h1>' + esc(ex.name) + '</h1><p class="mut">' + esc(ex.where) + '</p>' + picHtml(ex) +
      '<p>Aim for <b>' + it.range[0] + ' to ' + it.range[1] + ' ' + unitWord(ex) + '</b>. Stop when 1 or 2 good reps are left.</p>';
    if (ex.uni) h += '<p class="small mut">One side, then the other. Log the weight for one hand and the reps for one side.</p>';
    if (it.note) h += '<div class="note">' + esc(it.note) + '</div>';

    it.sets.forEach((s, i) => {
      if (i === ci) {
        h += '<div class="card" style="border-color:var(--acc)"><div class="row"><div class="set cur grow" style="margin:0;border:0;padding:0;background:transparent"><div class="n">' + (i + 1) + '</div><b>Set ' + (i + 1) + ' of ' + it.sets.length + '</b></div></div>';
        if (pacer) {
          h += '<div id="pacer" class="pacer"></div><button class="pri" data-act="pacerstop">Stop. Set done ✓</button><p><button class="wide ghost" data-act="pacercancel">Cancel timer</button></p></div>';
          return;
        }
        if (ex.type === 'band') h += '<p class="mut">Use your band. Just count the reps.</p>';
        else if (ex.type === 'bw') h += '';
        else {
          const steps = ex.type === 'stack' || ex.type === 'wrist' ? [[-1, '−'], [1, '+']] : ex.type === 'db' ? [[-1, '−1'], [-0.5, '−½'], [0.5, '+½'], [1, '+1']] : [[-2.5, '−2.5'], [-0.5, '−½'], [0.5, '+½'], [2.5, '+2.5']];
                    h += '<div class="lab">Weight</div><div class="v" style="font-size:28px;font-weight:800;text-align:center;margin-top:6px">' + L.fmtLoad(ex, s) + '</div><div class="stepper">' +
            steps.map((b) => '<button class="grow" style="flex:1" data-act="w" data-v="' + b[0] + '">' + b[1] + '</button>').join('') + '</div>';
        }
        h += '<div class="lab">' + (ex.unit === 'sec' ? 'Seconds' : 'Reps') + (ex.uni ? ' each side' : '') + ' you did</div><div class="stepper"><button data-act="r" data-v="' + (ex.unit === 'sec' ? -5 : -1) + '">−</button><div class="v">' + s.reps +
          '</div><button data-act="r" data-v="' + (ex.unit === 'sec' ? 5 : 1) + '">+</button></div>' +
          '<button class="pri" data-act="setdone">Set done ✓</button>' +
          '<p><button class="wide" data-act="pacer">' + (ex.unit === 'sec' ? '⏱ Time this hold for me' : '⏱ Count my reps for me') + '</button></p></div>';
      } else {
        h += '<div class="set ' + (s.done ? 'done' : '') + '" data-act="' + (s.done ? 'undo' : '') + '" data-i="' + i + '"><div class="n">' + (s.done ? '✓' : i + 1) + '</div><div class="grow">' + setText(ex, s) + '</div>' +
          (s.done ? '<span class="small mut">tap to fix</span>' : '') + '</div>';
      }
    });

    const allDone = nextOpenItem(0) < 0;
    if (ci < 0 && !allDone) h += '<button class="pri" data-act="nextex">Next exercise →</button>';
    if (allDone) h += '<div class="note">All sets done. Great work.</div><button class="pri" data-act="finish">Finish workout</button>';
    h += '<div class="row wrap" style="margin-top:14px"><button class="sm grow" data-act="addset">+ Set</button>' +
      '<button class="sm grow" data-act="swap" data-i="' + d.ei + '">Swap</button>' +
      (ci >= 0 ? '<button class="sm grow" data-act="skipex">Skip</button>' : '') + '</div>';
    if (!allDone) h += '<p style="margin-top:20px"><button class="wide ghost" data-act="finishask">Finish early</button></p>';
    return h;
  }
  function openList() {
    const d = S.draft;
    openSheet('<h2>Today\'s exercises</h2>' + d.items.map((it, i) => {
      const n = it.sets.filter((s) => s.done).length;
      return '<div class="item"><button class="wide" style="text-align:left" data-act="jump" data-i="' + i + '">' + (n === it.sets.length ? '✓ ' : '') + esc(L.getEx(it.exId).name) +
        '<br><span class="small mut">' + n + ' of ' + it.sets.length + ' sets done</span></button></div>';
    }).join('') + '<div class="item"><button class="wide" data-act="add">+ Add an exercise</button></div>');
  }
  function setDone() {
    const d = S.draft, it = d.items[d.ei], ex = L.getEx(it.exId), ci = curSetIndex(it);
    if (ci < 0) return;
    it.sets[ci].done = true; it.sets[ci].at = Date.now();
    let label = 'Next: set ' + (ci + 2) + ' of ' + it.sets.length;
    if (curSetIndex(it) < 0) {
      const nx = nextOpenItem(d.ei + 1);
      if (nx >= 0) { d.ei = nx; label = 'Next: ' + L.getEx(d.items[nx].exId).name; } else label = '';
    }
    save();
    if (label) startRest(L.restSeconds(ex), label); else stopRest();
    render(); window.scrollTo(0, 0);
  }
  function finish() {
    const d = S.draft;
    const items = d.items.map((it) => ({ exId: it.exId, sets: it.sets.filter((s) => s.done).map((s) => ({ w: s.w, pin: s.pin, reps: s.reps, done: true })) })).filter((it) => it.sets.length);
    stopRest();
    if (!items.length) { S.draft = null; save(); return go('home'); }
    const ses = { id: Date.now(), type: 'lift', group: d.group, date: new Date().toISOString(), layoff: d.layoff, minutes: Math.max(1, Math.round((Date.now() - d.startedAt) / 60000)), items };
    S.sessions.push(ses); S.draft = null; save();
    if (wake) { try { wake.release(); } catch (e) { /* fine */ } }
    go('done', ses.id);
  }
  function vDone() {
    const s = S.sessions.find((x) => x.id === arg); if (!s) return vHome();
    const n = s.items.reduce((a, it) => a + it.sets.length, 0);
    return '<h1>Workout saved ✓</h1><div class="card"><div class="big">' + gname(s.group) + ' + Abs</div><p>' + n + ' sets in ' + s.minutes + ' minutes.</p>' +
      '<p class="mut">Next time the app will suggest <b>' + gname(L.nextGroup(S)) + '</b>. Your new weights are already worked out.</p></div>' +
      '<button class="pri" data-go="home">Done</button>';
  }

  // ---------- HISTORY ----------
  function vHistory() {
    let h = '<h1>History</h1><div class="row">' + [['sessions', 'Workouts'], ['ex', 'Exercises'], ['body', 'Body']].map((t) =>
      '<button class="chip grow ' + (hist === t[0] ? 'on' : '') + '" data-act="hist" data-v="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>';
    if (hist === 'sessions') {
      if (!S.sessions.length) return h + '<p class="mut">No workouts yet. Your first one will show up here.</p>';
      h += S.sessions.slice().reverse().map((s) => {
        const open = arg === s.id;
        let c = '<div class="card"><div class="row" data-act="opensess" data-id="' + s.id + '"><div class="grow"><b>' + (s.type === 'hiit' ? 'Bike HIIT' : gname(s.group) + ' + Abs') + '</b><br><span class="small mut">' + fmtDate(s.date) +
          (s.type === 'hiit' ? ' · ' + s.rounds + ' rounds' + (s.completed ? '' : ' (stopped early)') : ' · ' + s.minutes + ' min') + '</span></div><span class="mut">' + (open ? '▲' : '▼') + '</span></div>';
        if (open) {
          if (s.type === 'lift') c += s.items.map((it) => { const ex = L.getEx(it.exId); return '<div class="item"><div class="t">' + esc(ex ? ex.name : it.exId) + '</div><div class="small mut">' + it.sets.map((x) => setText(ex, x)).join('<br>') + '</div></div>'; }).join('');
          c += '<p><button class="sm ghost danger" data-act="delsess" data-id="' + s.id + '">' + (delArm === s.id ? 'Tap again to delete' : 'Delete this workout') + '</button></p>';
        }
        return c + '</div>';
      }).join('');
    } else if (hist === 'ex') {
      const ids = {}; S.sessions.forEach((s) => (s.items || []).forEach((it) => (ids[it.exId] = 1)));
      const list = D.EXERCISES.filter((e) => ids[e.id]);
      if (!list.length) return h + '<p class="mut">Log a workout and each exercise will get its own chart here.</p>';
      h += '<div class="card">' + list.map((e) => { const p = L.lastPerf(S, e.id); return '<div class="item row" data-go="exercise" data-a="' + e.id + '"><div class="grow"><div class="t">' + esc(e.name) + '</div><div class="small mut">Last: ' + setText(e, p.sets[p.sets.length - 1]) + ' · ' + agoText(p.date) + '</div></div><span class="mut">›</span></div>'; }).join('') + '</div>';
    } else {
      h += '<div class="card"><p class="mut">Log once a week, same time of day. A shrinking waist means the abs are getting closer.</p>' +
        '<div class="lab">Body weight (kg)</div><input id="bw" inputmode="decimal" placeholder="e.g. 78.5">' +
        '<div class="lab">Waist at belly button (cm)</div><input id="waist" inputmode="decimal" placeholder="e.g. 88">' +
        '<p><button class="wide" data-act="savebody">Save</button></p></div>';
      if (S.body.length) {
        const wp = S.body.filter((b) => b.waist).map((b) => ({ d: b.date, v: b.waist }));
        const kp = S.body.filter((b) => b.kg).map((b) => ({ d: b.date, v: b.kg }));
        if (kp.length > 1) h += '<div class="card"><b>Body weight (kg)</b>' + chart(kp, 'kg') + '</div>';
        if (wp.length > 1) h += '<div class="card"><b>Waist (cm)</b>' + chart(wp, 'cm') + '</div>';
        h += '<div class="card"><table><tr><th>Date</th><th>kg</th><th>Waist cm</th></tr>' + S.body.slice().reverse().map((b) => '<tr><td>' + fmtDate(b.date) + '</td><td>' + (b.kg || '–') + '</td><td>' + (b.waist || '–') + '</td></tr>').join('') + '</table></div>';
      }
    }
    return h;
  }
  let delArm = null;

  // One line, one series: no legend needed. Tap a dot to read its value; the table below has every number.
  function chart(pts, unit) {
    const W = 520, H = 200, pl = 44, pr = 14, pt = 14, pb = 26;
    const vs = pts.map((p) => p.v); let lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
    if (lo === hi) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
    const x = (i) => pl + (pts.length === 1 ? (W - pl - pr) / 2 : i * (W - pl - pr) / (pts.length - 1));
    const y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo));
    const r1 = (v) => Math.round(v * 10) / 10;
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Line chart, values in ' + unit + '">';
    [0, 0.5, 1].forEach((f) => { const v = lo + (hi - lo) * f, yy = y(v); s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + yy + '" y2="' + yy + '" stroke="#2e3b4b" stroke-width="1"/><text x="' + (pl - 6) + '" y="' + (yy + 4) + '" text-anchor="end">' + r1(v) + '</text>'; });
    s += '<polyline fill="none" stroke="#4ade80" stroke-width="2" stroke-linejoin="round" points="' + pts.map((p, i) => x(i) + ',' + y(p.v)).join(' ') + '"/>';
    pts.forEach((p, i) => { s += '<circle cx="' + x(i) + '" cy="' + y(p.v) + '" r="5" fill="#4ade80" stroke="#1a222c" stroke-width="2"/><circle cx="' + x(i) + '" cy="' + y(p.v) + '" r="18" fill="transparent" data-act="tip" data-t="' + esc(fmtDate(p.d) + ': ' + p.v + ' ' + unit) + '"/>'; });
    s += '<text x="' + pl + '" y="' + (H - 6) + '">' + esc(fmtDate(pts[0].d)) + '</text><text x="' + (W - pr) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(fmtDate(pts[pts.length - 1].d)) + '</text></svg>';
    return s + '<p class="small mut tipout">Latest: ' + pts[pts.length - 1].v + ' ' + unit + '. Tap a dot to see its value.</p>';
  }
  function vExercise() {
    const ex = L.getEx(arg); const rows = [];
    S.sessions.forEach((s) => (s.items || []).forEach((it) => { if (it.exId === arg) rows.push({ d: s.date, sets: it.sets }); }));
    const weighted = rows.some((r) => r.sets.some((x) => x.w > 0));
    const pts = rows.map((r) => ({ d: r.d, v: Math.max.apply(null, r.sets.map((x) => (weighted ? x.w : x.reps))) }));
    let h = '<button class="sm ghost" data-go="history">← Back</button><h1>' + esc(ex.name) + '</h1>';
    h += '<div class="card"><b>' + (weighted ? 'Top weight (kg' + (ex.type === 'db' && !ex.oneDb ? ' per hand' : '') + ')' : 'Best ' + (ex.unit === 'sec' ? 'seconds' : 'reps')) + '</b>' +
      (pts.length > 1 ? chart(pts, weighted ? 'kg' : ex.unit === 'sec' ? 'sec' : 'reps') : '<p class="mut">The chart appears after 2 workouts.</p>') + '</div>';
    h += '<div class="card"><table><tr><th>Date</th><th>Sets</th></tr>' + rows.slice().reverse().map((r) => '<tr><td>' + fmtDate(r.d) + '</td><td>' + r.sets.map((x) => setText(ex, x)).join('<br>') + '</td></tr>').join('') + '</table></div>';
    return h;
  }

  // ---------- BIKE HIIT ----------
  let hiit = null; // {plan, start, rounds, lastIdx}
  function vHiit() {
    const a = L.hiitAdvice(S, Date.now());
    if (!S.hiitRounds) S.hiitRounds = L.hiitRounds(S);
    const r = S.hiitRounds, total = Math.round(L.hiitPlan(r).reduce((x, p) => x + p.sec, 0) / 60);
    let h = '<h1>Bike HIIT</h1><div class="' + (a.ok && !a.warn ? 'note' : 'warnbox') + '">' + esc(a.why) + '</div>' +
      '<div class="card"><p><b>1.</b> Warm-up: 6 minutes easy</p><p><b>2.</b> ' + r + ' rounds: 30 seconds HARD, then 90 seconds easy</p><p><b>3.</b> Cool-down: 5 minutes easy (always)</p>' +
      '<div class="lab">Rounds</div><div class="stepper"><button data-act="hr" data-v="-1">−</button><div class="v">' + r + '</div><button data-act="hr" data-v="1">+</button></div>' +
      '<p class="mut">About ' + total + ' minutes. The app beeps when it is time to change.</p></div>';
    h += a.ok ? '<button class="pri" data-act="hiitstart">Start bike timer</button>' : '<p class="mut">Rest or lift today. The timer unlocks on a better day.</p>';
    return h;
  }
  function hiitPos() {
    let t = (Date.now() - hiit.start) / 1000;
    for (let i = 0; i < hiit.plan.length; i++) { if (t < hiit.plan[i].sec) return { i, left: hiit.plan[i].sec - t }; t -= hiit.plan[i].sec; }
    return { i: hiit.plan.length, left: 0 };
  }
  function vHiitRun() { return '<div id="hiitbox"></div><p><button class="wide ghost danger" data-act="hiitstop">' + (stopArm ? 'Tap again to stop' : 'Stop early') + '</button></p>'; }
  let stopArm = false;
  function tickHiit() {
    if (!hiit) return;
    const p = hiitPos(), box = $('#hiitbox');
    if (p.i >= hiit.plan.length) { beep(2, 660); logHiit(true); return; }
    if (p.i !== hiit.lastIdx) { hiit.lastIdx = p.i; beep(hiit.plan[p.i].k === 'hard' ? 2 : 1, hiit.plan[p.i].k === 'hard' ? 1040 : 660); }
    if (!box) return;
    const ph = hiit.plan[p.i], nx = hiit.plan[p.i + 1];
    box.innerHTML = '<div class="hiit ' + ph.k + '"><div class="ph">' + ph.label + '</div><div class="time">' + mmss(p.left) + '</div><p>' + esc(ph.sub) + '</p></div>' +
      '<p class="mut" style="text-align:center">' + (nx ? 'Next: ' + nx.label + ' (' + mmss(nx.sec) + ')' : 'Last part. Almost done.') + '</p>';
  }
  function logHiit(completed) {
    const p = hiitPos(); const roundsDone = hiit.plan.slice(0, p.i).filter((x) => x.k === 'hard').length;
    if (completed || roundsDone > 0) S.sessions.push({ id: Date.now(), type: 'hiit', date: new Date().toISOString(), rounds: completed ? hiit.rounds : roundsDone, completed });
    S.hiitRounds = null; hiit = null; stopArm = false; save();
    if (wake) { try { wake.release(); } catch (e) { /* fine */ } }
    hist = 'sessions'; go(completed ? 'hiitdone' : 'home');
  }

  // ---------- MORE ----------
  function vMore() {
    return '<h1>More</h1>' + installCard() + '<div class="card"><h2 style="margin-top:0">Backup</h2><p class="mut">Your data lives only on this phone. Save a backup file now and then.</p>' +
      '<p class="small mut">Last backup: ' + (S.lastBackup ? fmtDate(S.lastBackup) : 'never') + '</p>' +
      '<p><button class="wide" data-act="export">Save backup file</button></p><p><button class="wide ghost" data-act="import">Load a backup file</button></p>' +
      '<input type="file" id="file" accept="application/json,.json" hidden></div>' +
      '<div class="card"><h2 style="margin-top:0">Dumbbell jump</h2><p class="mut">How much the app adds per hand when you earn a heavier dumbbell.</p><div class="row">' +
      [0.5, 1, 2].map((v) => '<button class="chip grow ' + (S.settings.dbStep === v ? 'on' : '') + '" data-act="dbstep" data-v="' + v + '">' + v + ' kg</button>').join('') + '</div></div>' +
      '<div class="card"><h2 style="margin-top:0">Rep timer speed</h2><p class="mut">Seconds for one rep when the app counts for you. Slower is harder.</p><div class="row">' +
      [2, 3, 4, 5].map((v) => '<button class="chip grow ' + ((S.settings.repSec || 3) === v ? 'on' : '') + '" data-act="repsec" data-v="' + v + '">' + v + ' s</button>').join('') + '</div>' +
      '<p class="mut" style="margin-top:14px">Say the rep number out loud?</p><div class="row">' +
      [[1, 'Voice on'], [0, 'Voice off']].map((o) => '<button class="chip grow ' + ((S.settings.voice !== false) === (o[0] === 1) ? 'on' : '') + '" data-act="voice" data-v="' + o[0] + '">' + o[1] + '</button>').join('') + '</div></div>' +
      '<div class="card"><h2 style="margin-top:0">Put it on your home screen</h2><p class="mut">If you see a green Install app button, tap it. If not: in Chrome, tap the ⋮ menu, then "Add to Home screen". It then works without internet.</p></div>' +
      '<div class="card"><h2 style="margin-top:0">Who uses this phone</h2><p class="mut">Now: ' + esc(S.profile.name) + '. Starting over for a different person erases the workouts on this phone.</p>' +
      '<button class="wide ghost danger" data-act="wipe">' + (wipeArm ? 'Tap again to erase everything' : 'Erase and start over for a new person') + '</button></div>';
  }
  let wipeArm = false;
  function doExport() {
    const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'workout-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    S.lastBackup = new Date().toISOString(); save(); render();
  }
  function doImport(file) {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const s = JSON.parse(fr.result);
        if (!s || s.v !== 1 || !Array.isArray(s.sessions)) throw new Error('bad');
        if (!s.profile) s.profile = { name: 'Anthony', owner: true };
        S = s; save(); go('home');
      } catch (e) { openSheet('<h2>That file did not work</h2><p class="mut">Pick a file named workout-backup-….json that this app made.</p>'); }
    };
    fr.readAsText(file);
  }

  // ---------- render + events ----------
  function render() {
    if (!S.profile) view = 'welcome';
    const views = { welcome: vWelcome, home: vHome, preview: vPreview, workout: vWorkout, done: vDone, history: vHistory, exercise: vExercise, hiit: vHiit, hiitrun: vHiitRun, more: vMore,
      hiitdone: () => '<h1>Bike done ✓</h1><div class="card"><p>HIIT is logged. Drink some water.</p></div><button class="pri" data-go="home">Done</button>' };
    app.innerHTML = (views[view] || vHome)();
    renderNav(); tickRest(); tickPacer(); if (view === 'hiitrun') tickHiit();
  }

  document.addEventListener('change', (e) => { if (e.target.id === 'file' && e.target.files[0]) doImport(e.target.files[0]); });
  document.addEventListener('click', (e) => {
    primeAudio();
    if (e.target === sheet) return closeSheet();
    const t = e.target.closest('[data-act],[data-go]'); if (!t) return;
    if (t.dataset.go) { closeSheet(); return go(t.dataset.go, t.dataset.a); }
    const act = t.dataset.act, i = +t.dataset.i, v = +t.dataset.v, d = S.draft;
    const it = d && d.items[d.ei], ex = it && L.getEx(it.exId), ci = it ? curSetIndex(it) : -1;
    switch (act) {
      case 'plan': planGroup(t.dataset.g); break;
      case 'install': if (installEvt) { installEvt.prompt(); installEvt = null; } break;
      case 'newperson': {
        const nm = ($('#pname').value || '').trim();
        if (!nm) { $('#pname').focus(); $('#pname').placeholder = 'Please type your name first'; break; }
        S.profile = { name: nm, owner: false, factor: v }; S.seedLast = {}; save(); go('home'); break;
      }
      case 'owner': S.profile = { name: 'Anthony', owner: true }; save(); go('home'); break;
      case 'cancelplan': S.draft = null; save(); go('home'); break;
      case 'layoff': rebuildLayoff(i); break;
      case 'remove': d.items.splice(i, 1); save(); render(); break;
      case 'swap': openSwap(i); break;
      case 'add': openAdd(); break;
      case 'doswap': {
        const old = d.items[i], ni = L.makeItem(L.getEx(t.dataset.id), S, d.layoff);
        if (old.sets.some((x) => x.done)) { old.sets = old.sets.filter((x) => x.done); d.items.splice(i + 1, 0, ni); d.ei = i + 1; } // keep what was already lifted
        else d.items[i] = ni;
        save(); closeSheet(); render(); break;
      }
      case 'doadd': {
        const ne = L.getEx(t.dataset.id), ni = L.makeItem(ne, S, d.layoff);
        // main lifts go before the abs block, abs go at the end
        let pos = d.items.length;
        if (ne.g !== 'abs') { const fa = d.items.findIndex((x) => L.getEx(x.exId).g === 'abs'); if (fa >= 0) pos = fa; }
        d.items.splice(pos, 0, ni); if (d.started && pos <= d.ei) d.ei++;
        save(); closeSheet(); render(); break;
      }
      case 'closesheet': closeSheet(); break;
      case 'begin':
        if (!d.items.length) break;
        d.started = true; d.startedAt = Date.now(); d.ei = 0; save(); keepAwake();
        try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e2) { /* fine */ }
        go('workout'); break;
      case 'resume': keepAwake(); go('workout'); break;
      case 'discard': S.draft = null; save(); stopRest(); render(); break;
      case 'w': {
        if (ci < 0) break; const s = it.sets[ci];
        let n;
        if (ex.type === 'stack' || ex.type === 'wrist') n = L.stepUp(ex, s, v);
        else { let w = Math.max(0, Math.round((s.w + v) * 2) / 2); if (ex.type === 'db') w = Math.min(L.DB_CAP, w); if (ex.type === 'bb') w = Math.min(L.BB_CAP, w); n = { w }; }
        for (let k = ci; k < it.sets.length; k++) if (!it.sets[k].done) { it.sets[k].w = n.w; it.sets[k].pin = n.pin; }
        save(); render(); break;
      }
      case 'r': if (ci >= 0) { it.sets[ci].reps = Math.max(0, it.sets[ci].reps + v); save(); render(); } break;
      case 'setdone': setDone(); break;
      case 'pacer': startPacer(); break;
      case 'pacerstop': endPacer(pacer ? pacer.count : 0); break;
      case 'pacercancel': pacer = null; render(); break;
      case 'repsec': S.settings.repSec = v; save(); render(); break;
      case 'voice': S.settings.voice = v === 1; save(); render(); break;
      case 'undo': it.sets[i].done = false; save(); render(); break;
      case 'addset': { const l = it.sets[it.sets.length - 1] || { w: 0, reps: it.range[0] }; it.sets.push({ w: l.w, pin: l.pin, reps: l.reps, done: false }); save(); render(); break; }
      case 'skipex': case 'nextex': { pacer = null; const nx = nextOpenItem(d.ei + 1); if (nx >= 0 && nx !== d.ei) { d.ei = nx; save(); go('workout'); } else if (act === 'skipex') { openSheet('<h2>This is the last one</h2><p class="mut">Do it, or finish the workout.</p><button class="pri" data-act="finish">Finish workout</button>'); } break; }
      case 'list': openList(); break;
      case 'jump': pacer = null; d.ei = i; save(); closeSheet(); go('workout'); break;
      case 'finishask': openSheet('<h2>Finish now?</h2><p class="mut">Only the sets you marked done are saved.</p><button class="pri" data-act="finish">Yes, finish and save</button>'); break;
      case 'finish': closeSheet(); finish(); break;
      case 'rest+': d.restEnd += 30000; save(); tickRest(); break;
      case 'restskip': stopRest(); break;
      case 'hist': hist = t.dataset.v; arg = null; render(); break;
      case 'opensess': arg = arg === +t.dataset.id ? null : +t.dataset.id; delArm = null; render(); break;
      case 'delsess': { const id = +t.dataset.id; if (delArm === id) { S.sessions = S.sessions.filter((s) => s.id !== id); delArm = null; save(); } else delArm = id; render(); break; }
      case 'tip': { const o = t.closest('.card').querySelector('.tipout'); if (o) o.textContent = t.dataset.t; break; }
      case 'savebody': {
        const kg = parseFloat(($('#bw').value || '').replace(',', '.')), waist = parseFloat(($('#waist').value || '').replace(',', '.'));
        if (kg > 0 || waist > 0) { S.body.push({ date: new Date().toISOString(), kg: kg > 0 ? kg : null, waist: waist > 0 ? waist : null }); save(); render(); }
        break;
      }
      case 'hr': S.hiitRounds = Math.max(4, Math.min(7, S.hiitRounds + v)); save(); render(); break;
      case 'hiitstart': hiit = { rounds: S.hiitRounds, plan: L.hiitPlan(S.hiitRounds), start: Date.now(), lastIdx: -1 }; stopArm = false; keepAwake(); go('hiitrun'); break;
      case 'hiitstop': if (stopArm) logHiit(false); else { stopArm = true; render(); } break;
      case 'export': doExport(); break;
      case 'import': $('#file').click(); break;
      case 'dbstep': S.settings.dbStep = v; save(); render(); break;
      case 'wipe': if (wipeArm) { S = fresh(); wipeArm = false; save(); go('home'); } else { wipeArm = true; render(); } break;
    }
  });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (S.draft && !S.draft.started) { S.draft = null; save(); }
  render();
})();
