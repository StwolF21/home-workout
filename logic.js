// Pure training logic. No DOM here, so it can be tested with Node.
(function (root) {
  const DATA = typeof module !== 'undefined' ? require('./data.js') : root.DATA;
  const { EXERCISES, TEMPLATES } = DATA;

  // Sunbanker stack: load = plates x 5.6 + 3.6
  const PINS = [];
  for (let p = 1; p <= 12; p++) PINS.push(Math.round((p * 5.6 + 3.6) * 10) / 10);
  const pinKg = (p) => PINS[p - 1];
  const DB_CAP = 18;
  const BB_CAP = 60;
  const WRIST = [3, 4];
  const REST = { heavy: 150, machine: 105, iso: 75, abs: 50 };

  const byId = {};
  EXERCISES.forEach((e) => (byId[e.id] = e));
  const getEx = (id) => byId[id];

  const dayMs = 86400000;
  const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const daysBetween = (a, b) => Math.round((dayStart(b) - dayStart(a)) / dayMs);

  // ---- history helpers ----
  function lastPerf(state, exId) {
    for (let i = state.sessions.length - 1; i >= 0; i--) {
      const s = state.sessions[i];
      if (s.type !== 'lift') continue;
      const it = s.items.find((x) => x.exId === exId);
      if (it) {
        const sets = it.sets.filter((z) => z.done);
        if (sets.length) return { date: s.date, sets };
      }
    }
    return null;
  }

  function lastTrained(state, group) {
    for (let i = state.sessions.length - 1; i >= 0; i--) {
      const s = state.sessions[i];
      if (s.type === 'lift' && s.group === group) return s.date;
    }
    return (state.seedLast && state.seedLast[group]) || null;
  }

  // Suggest the group trained longest ago. Never trained counts as oldest.
  function nextGroup(state) {
    let best = null, bestT = Infinity;
    ['legs', 'push', 'back'].forEach((g) => {
      const d = lastTrained(state, g);
      const t = d ? new Date(d).getTime() : -Infinity;
      if (t < bestT) { bestT = t; best = g; }
    });
    return best;
  }

  // 0 = normal, 1 = 10+ days (first set 10% lighter), 2 = 3+ weeks (all lighter, 2 sets)
  function layoffLevel(state, group, now) {
    const d = lastTrained(state, group);
    if (!d) return 0;
    const n = daysBetween(d, now);
    return n >= 21 ? 2 : n >= 10 ? 1 : 0;
  }

  // ---- weights the equipment really has ----
  function snapDown(ex, kg, settings) {
    if (ex.type === 'stack') {
      let p = 1;
      for (let i = 0; i < PINS.length; i++) if (PINS[i] <= kg + 1e-9) p = i + 1;
      return { pin: p, w: pinKg(p) };
    }
    if (ex.type === 'wrist') return { w: kg >= 4 ? 4 : 3 };
    if (ex.type === 'band' || ex.type === 'bw') return { w: 0 };
    let w = Math.floor(kg * 2 + 1e-9) / 2; // half-kilo steps
    if (ex.type === 'db') w = Math.min(DB_CAP, w);
    if (ex.type === 'bb') w = Math.min(BB_CAP, w);
    return { w: Math.max(0, w) };
  }

  function stepUp(ex, cur, dir, settings) {
    // cur = {w, pin}. Returns the next loadable weight up (dir 1) or down (dir -1).
    if (ex.type === 'stack') {
      const p = Math.max(1, Math.min(12, (cur.pin || 1) + dir));
      return { pin: p, w: pinKg(p) };
    }
    if (ex.type === 'wrist') return { w: dir > 0 ? 4 : 3 };
    if (ex.type === 'band' || ex.type === 'bw') return { w: 0 };
    const step = ex.type === 'db' ? (settings && settings.dbStep) || 1 : 2.5;
    let w = Math.round((cur.w + dir * step) * 2) / 2;
    if (ex.type === 'db') w = Math.min(DB_CAP, w);
    if (ex.type === 'bb') w = Math.min(BB_CAP, w);
    return { w: Math.max(0, w) };
  }

  // The owner starts from his own working weights. Anyone else starts light.
  const isLight = (state) => !!(state.profile && !state.profile.owner);
  function seedLoad(ex, state) {
    if (!isLight(state)) {
      if (ex.type === 'stack') return { pin: ex.seed, w: pinKg(ex.seed) };
      return { w: ex.seed || 0 };
    }
    const f = state.profile.factor || 0.35;
    if (ex.type === 'stack') return snapDown(ex, pinKg(ex.seed) * f);
    if (ex.type === 'wrist') return { w: 3 };
    if (!ex.seed) return { w: 0 };
    let w = Math.floor(ex.seed * f * 2) / 2;
    if (ex.type === 'db') w = Math.max(2, w);
    if (ex.type === 'bb') w = Math.max(4.5, w);   // empty straight bar
    if (ex.type === 'ez') w = Math.max(6.5, w);   // empty EZ bar
    return { w };
  }

  // ---- progression ----
  // Returns { sets:[{w,pin,reps}], range:[lo,hi], note }
  function suggest(ex, state, layoff) {
    const settings = state.settings || {};
    const last = lastPerf(state, ex.id);
    let lo = ex.range[0], hi = ex.range[1];
    let load, reps, note = '';
    const weighted = ['stack', 'db', 'bb', 'ez', 'wrist'].includes(ex.type);

    if (!last) {
      load = seedLoad(ex, state);
      if (ex.type === 'db' && load.w >= DB_CAP) hi = 20;
      reps = hi - lo >= 4 ? lo + 2 : lo; // start low in narrow ranges (abs block: 12, 10, 8)
      if (isLight(state) && ex.type !== 'bw' && ex.type !== 'band') note = 'First time: this is a light start. Change the weight until the last 2 reps feel hard.';
      else if (ex.guess) note = 'First time: this weight is my guess. Change it so the last 2 reps feel hard.';
    } else {
      const top = last.sets.reduce((a, b) => (b.w > a.w ? b : a), last.sets[0]);
      const atTop = last.sets.filter((s) => s.w === top.w);
      load = { w: top.w, pin: top.pin };
      const atCap = (ex.type === 'db' && load.w >= DB_CAP) || (ex.type === 'bb' && load.w >= BB_CAP) ||
        (ex.type === 'wrist' && load.w >= 4) || (ex.type === 'stack' && load.pin >= 12);
      if (atCap && ex.type !== 'stack') hi = Math.max(hi, 20);
      const minReps = Math.min.apply(null, atTop.map((s) => s.reps));
      const allTop = atTop.length >= 2 && minReps >= hi;

      if (allTop && weighted && !atCap) {
        load = stepUp(ex, load, 1, settings);
        reps = lo;
        note = 'You hit the top reps last time. Weight goes up today.';
        if (ex.type === 'db' && load.w >= DB_CAP) note += ' This is the 18 kg cap.';
      } else if (allTop) {
        reps = hi;
        if (ex.type === 'band') note = 'Top reps reached. Use the next heavier band.';
        else if (ex.unit === 'sec') note = 'Top time reached. Hold 5 seconds longer.';
        else note = (weighted ? 'You are at the heaviest weight. ' : '') +
          'Make it harder: lower for 3 slow seconds' + (ex.uni ? '.' : ', or do one side at a time.');
      } else if (weighted && minReps < lo - 1 && !(ex.type === 'stack' && load.pin <= 1)) {
        load = stepUp(ex, load, -1, settings);
        reps = lo + 1;
        note = 'A bit lighter today so you can hit the reps.';
      } else {
        reps = Math.max(lo, Math.min(hi, minReps + 1));
        if (minReps >= lo) note = 'Same weight. Try for 1 more rep than last time.';
      }
    }

    let n = 3;
    let sets = [];
    for (let i = 0; i < n; i++) sets.push({ w: load.w, pin: load.pin, reps });

    if (weighted && layoff === 1 && load.w > 0) {
      const l = snapDown(ex, load.w * 0.9, settings);
      if (l.w < load.w) { sets[0].w = l.w; sets[0].pin = l.pin; }
      note = 'Back after 10+ days: first set is lighter, then normal.';
    } else if (layoff === 2) {
      sets = sets.slice(0, 2);
      if (weighted && load.w > 0) {
        const l = snapDown(ex, load.w * 0.825, settings);
        sets.forEach((s) => { s.w = l.w; s.pin = l.pin; });
      }
      note = 'Back after 3+ weeks: lighter and only 2 sets today.';
    }
    return { sets, range: [lo, hi], note };
  }

  // ---- session builder ----
  function lastUsed(state, exId) {
    const p = lastPerf(state, exId);
    return p ? new Date(p.date).getTime() : -Infinity;
  }

  function pickForSlot(state, slot, exclude) {
    const opts = EXERCISES.filter((e) => e.slot === slot && !(exclude || []).includes(e.id));
    let best = null, bestT = Infinity;
    opts.forEach((e) => { const t = lastUsed(state, e.id); if (t < bestT) { bestT = t; best = e; } });
    return best;
  }

  function makeItem(ex, state, layoff) {
    const s = suggest(ex, state, layoff);
    return {
      exId: ex.id, range: s.range, note: s.note,
      sets: s.sets.map((x) => ({ w: x.w, pin: x.pin, reps: x.reps, done: false })),
    };
  }

  function buildSession(group, state, layoff) {
    const slots = TEMPLATES[group].concat(TEMPLATES.abs);
    const items = slots.map((sl) => makeItem(pickForSlot(state, sl), state, layoff));
    return { group, layoff, items, ei: 0, started: false };
  }

  // Alternatives for a swap: same slot first, then same group.
  function alternatives(exId, usedIds) {
    const ex = getEx(exId);
    const pool = EXERCISES.filter((e) => e.g === ex.g && e.id !== exId && !usedIds.includes(e.id));
    return pool.sort((a, b) => (a.slot === ex.slot ? 0 : 1) - (b.slot === ex.slot ? 0 : 1));
  }

  const restSeconds = (ex) => REST[ex.cat] || 75;

  // ---- bike HIIT ----
  // Never the day before or after Legs.
  function hiitAdvice(state, now) {
    const legs = lastTrained(state, 'legs');
    const dl = legs ? daysBetween(legs, now) : null;
    const today = state.sessions.filter((s) => daysBetween(s.date, now) === 0);
    if (today.some((s) => s.type === 'hiit')) return { ok: false, why: 'You already did HIIT today.' };
    if (today.some((s) => s.group === 'legs')) return { ok: false, why: 'You trained Legs today. No HIIT.' };
    if (dl === 1) return { ok: false, why: 'You trained Legs yesterday. No HIIT today.' };
    if (nextGroup(state) === 'legs') {
      return { ok: true, warn: true, why: 'Legs is next. Only do HIIT today if you will NOT train Legs tomorrow.' };
    }
    return { ok: true, why: 'Good day for HIIT. It helps burn fat.' };
  }

  function hiitRounds(state) {
    const n = state.sessions.filter((s) => s.type === 'hiit' && s.completed).length;
    return Math.min(7, 4 + Math.floor(n / 2)); // add a round every 2 finished sessions
  }

  function hiitPlan(rounds) {
    const ph = [{ k: 'warm', label: 'Warm-up', sub: 'Easy pedalling', sec: 360 }];
    for (let i = 1; i <= rounds; i++) {
      ph.push({ k: 'hard', label: 'HARD', sub: 'Round ' + i + ' of ' + rounds + '. Go fast!', sec: 30 });
      ph.push({ k: 'easy', label: 'Easy', sub: 'Slow pedalling. Breathe.', sec: 90 });
    }
    ph.push({ k: 'cool', label: 'Cool-down', sub: 'Easy pedalling. Do not skip this.', sec: 300 });
    return ph;
  }

  function fmtLoad(ex, s) {
    if (ex.type === 'stack') return 'Pin ' + s.pin + ' · ' + pinKg(s.pin).toFixed(1) + ' kg';
    if (ex.type === 'band') return 'Band';
    if (ex.type === 'bw' || !s.w) return ex.type === 'db' ? 'Bodyweight' : 'Bodyweight';
    if (ex.type === 'db') return s.w + ' kg' + (ex.oneDb ? '' : ' per hand');
    if (ex.type === 'wrist') return s.w + ' kg per wrist';
    return s.w + ' kg';
  }

  const api = {
    PINS, pinKg, DB_CAP, BB_CAP, getEx, lastPerf, lastTrained, nextGroup, layoffLevel, daysBetween,
    snapDown, stepUp, suggest, buildSession, makeItem, pickForSlot, alternatives, restSeconds,
    hiitAdvice, hiitRounds, hiitPlan, fmtLoad,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.LOGIC = api;
})(typeof self !== 'undefined' ? self : this);
