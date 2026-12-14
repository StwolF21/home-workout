const assert = require('assert');
const L = require('../logic.js');
const now = new Date('2026-12-14T20:00:00');
const ago = (d) => new Date(now.getTime() - d * 86400000).toISOString();
const st = (sessions, seedLast) => ({ sessions: sessions || [], seedLast: seedLast || {}, settings: { dbStep: 1 } });
const sess = (group, d, items) => ({ type: 'lift', group, date: ago(d), items });
const it = (exId, w, reps, pin) => ({ exId, sets: reps.map((r) => ({ w, pin, reps: r, done: true })) });

// pins
assert.deepStrictEqual(L.PINS, [9.2, 14.8, 20.4, 26, 31.6, 37.2, 42.8, 48.4, 54, 59.6, 65.2, 70.8]);
assert.strictEqual(L.snapDown(L.getEx('lat_pulldown'), 40).pin, 6); // between pins -> lower pin
// next group: legs never trained -> legs
assert.strictEqual(L.nextGroup(st([], { push: ago(3), back: ago(1) })), 'legs');
assert.strictEqual(L.nextGroup(st([sess('legs', 0, [])], { push: ago(3), back: ago(1) })), 'push');
// seed
let s = L.suggest(L.getEx('lat_pulldown'), st(), 0);
assert.strictEqual(s.sets.length, 3); assert.strictEqual(s.sets[0].pin, 7); assert.strictEqual(s.sets[0].w, 42.8);
// 3x12 on stack -> next pin
s = L.suggest(L.getEx('lat_pulldown'), st([sess('back', 3, [it('lat_pulldown', 42.8, [12, 12, 12], 7)])]), 0);
assert.strictEqual(s.sets[0].pin, 8); assert.strictEqual(s.sets[0].reps, 8);
// not all 12 -> same pin, +1 rep
s = L.suggest(L.getEx('lat_pulldown'), st([sess('back', 3, [it('lat_pulldown', 42.8, [12, 10, 9], 7)])]), 0);
assert.strictEqual(s.sets[0].pin, 7); assert.strictEqual(s.sets[0].reps, 10);
// DB never above 18, at cap rep range grows to 20
s = L.suggest(L.getEx('db_row'), st([sess('back', 3, [it('db_row', 18, [12, 12, 12])])]), 0);
assert.strictEqual(s.sets[0].w, 18); assert.strictEqual(s.range[1], 20); assert.strictEqual(s.sets[0].reps, 13);
s = L.suggest(L.getEx('incline_db_row'), st([sess('back', 3, [it('incline_db_row', 17.5, [12, 12, 12])])]), 0);
assert.strictEqual(s.sets[0].w, 18);
s = L.suggest(L.getEx('db_row'), st([sess('back', 3, [it('db_row', 18, [20, 20, 20])])]), 0);
assert.strictEqual(s.sets[0].w, 18); assert.ok(/slow/.test(s.note));
// barbell +2.5, cap 60
s = L.suggest(L.getEx('shrug'), st([sess('back', 3, [it('shrug', 60, [15, 15, 15])])]), 0);
assert.strictEqual(s.sets[0].w, 60);
s = L.suggest(L.getEx('bb_row'), st([sess('back', 3, [it('bb_row', 44, [12, 12, 12])])]), 0);
assert.strictEqual(s.sets[0].w, 46.5);
// layoff 1: first set lighter only
s = L.suggest(L.getEx('lat_pulldown'), st(), 1);
assert.strictEqual(s.sets[0].pin, 6); assert.strictEqual(s.sets[1].pin, 7);
s = L.suggest(L.getEx('db_squat'), st(), 1);
assert.strictEqual(s.sets[0].w, 15.5); assert.strictEqual(s.sets[1].w, 17.5);
// layoff 2: two sets, all lighter
s = L.suggest(L.getEx('deadlift'), st(), 2);
assert.strictEqual(s.sets.length, 2); assert.ok(s.sets[0].w <= 37.5 * 0.85 && s.sets[0].w >= 37.5 * 0.8);
assert.strictEqual(L.layoffLevel(st([sess('legs', 11, [])]), 'legs', now), 1);
assert.strictEqual(L.layoffLevel(st([sess('legs', 22, [])]), 'legs', now), 2);
// sessions: 9 exercises, right counts, no banned names
['push', 'back', 'legs'].forEach((g) => {
  const b = L.buildSession(g, st(), 0);
  assert.strictEqual(b.items.length, 9);
  assert.strictEqual(b.items.filter((i) => L.getEx(i.exId).g === 'abs').length, 3);
  b.items.forEach((i) => {
    const e = L.getEx(i.exId);
    assert.ok(!/pull-up|hanging|incline bench|barbell calf/i.test(e.name));
    i.sets.forEach((x) => { if (e.type === 'stack') assert.ok(L.PINS.includes(x.w)); if (e.type === 'db') assert.ok(x.w <= 18); });
  });
});
assert.strictEqual(L.buildSession('push', st(), 0).items.filter((i) => L.getEx(i.exId).slot === 'P6').length, 1);
// rotation: after using db_row, next back session picks a different row
const b1 = L.buildSession('back', st(), 0);
assert.strictEqual(b1.items[1].exId, 'db_row');
const b2 = L.buildSession('back', st([sess('back', 3, [it('db_row', 18, [10, 10, 10])])]), 0);
assert.strictEqual(b2.items[1].exId, 'bb_row');
// HIIT rules
assert.strictEqual(L.hiitAdvice(st([sess('legs', 1, [])]), now).ok, false);
assert.strictEqual(L.hiitAdvice(st([sess('legs', 0, [])]), now).ok, false);
assert.ok(L.hiitAdvice(st([], { push: ago(3), back: ago(1) }), now).warn);
assert.strictEqual(L.hiitAdvice(st([sess('legs', 2, []), sess('push', 1, [])], { back: ago(5) }), now).warn, undefined);
const plan = L.hiitPlan(4);
assert.strictEqual(plan.length, 10); assert.strictEqual(plan[plan.length - 1].sec, 300);
console.log('all logic tests passed');
// a new person starts light, still only on loads that exist
{
  const ns = { sessions: [], seedLast: {}, settings: { dbStep: 1 }, profile: { name: 'A', owner: false, factor: 0.35 } };
  ['push', 'back', 'legs'].forEach((g) => L.buildSession(g, ns, 0).items.forEach((i) => {
    const e = L.getEx(i.exId), own = L.suggest(e, st(), 0).sets[0].w, w = i.sets[0].w;
    assert.ok(w <= own, e.id); if (e.type === 'stack') assert.ok(L.PINS.includes(w)); if (e.type === 'bb') assert.ok(w >= 4.5); if (own > 9.2 && e.type !== 'wrist') assert.ok(w < own, e.id);
  }));
  assert.strictEqual(L.suggest(L.getEx('lat_pulldown'), ns, 0).sets[0].pin, 2);
  assert.strictEqual(L.suggest(L.getEx('db_squat'), ns, 0).sets[0].w, 6);
  console.log('new person tests passed');
}
