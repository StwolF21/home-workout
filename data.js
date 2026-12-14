// Exercise library. Only things the home equipment can do.
// type: stack | db | bb | ez | wrist | band | bw      cat: heavy | machine | iso | abs
// seed: pin number for stack, kg for the rest (kg per hand for dumbbells)
(function (root) {
  const E = (id, name, g, slot, type, cat, range, seed, extra) =>
    Object.assign({ id, name, g, slot, type, cat, range, seed }, extra || {});

  const EXERCISES = [
    // ---------- PUSH ----------
    E('sb_incline', 'Sunbanker incline press', 'push', 'P1', 'stack', 'machine', [8, 12], 8, { where: 'Press arms, upper handles' }),
    E('sb_flat', 'Sunbanker flat chest press', 'push', 'P2', 'stack', 'machine', [8, 12], 8, { where: 'Press arms, lower handles', guess: true }),
    E('bb_bench', 'Barbell flat bench press', 'push', 'P2', 'bb', 'heavy', [8, 12], 30, { where: 'Flat bench, low stand', guess: true }),
    E('db_shoulder', 'Dumbbell shoulder press', 'push', 'P3', 'db', 'heavy', [8, 12], 11, { where: 'Bench upright' }),
    E('wrist_lateral', 'Wrist-weight lateral raise', 'push', 'P4', 'wrist', 'iso', [12, 20], 3, { where: 'Sand wrist weights' }),
    E('cable_lateral', 'Cable lateral raise', 'push', 'P4', 'stack', 'iso', [8, 12], 1, { where: 'Low pulley', uni: true, guess: true }),
    E('db_pullover', 'Dumbbell pullover', 'push', 'P5', 'db', 'iso', [10, 15], 13, { where: 'Flat bench, one dumbbell', oneDb: true }),
    E('band_side_press', 'Band chest side press', 'push', 'P5', 'band', 'iso', [12, 15], 0, { where: 'Resistance band', uni: true }),
    E('ez_skull', 'EZ bar skullcrusher', 'push', 'P6', 'ez', 'iso', [10, 15], 17.5, { where: 'Flat bench, EZ bar' }),
    E('pushdown', 'Triceps pushdown', 'push', 'P6', 'stack', 'iso', [8, 12], 3, { where: 'High pulley' }),

    // ---------- BACK ----------
    E('lat_pulldown', 'Lat pulldown', 'back', 'B1', 'stack', 'machine', [8, 12], 7, { where: 'High pulley' }),
    E('db_row', 'Dumbbell row', 'back', 'B2', 'db', 'heavy', [8, 12], 18, { where: 'One hand on bench', uni: true }),
    E('bb_row', 'Barbell row', 'back', 'B2', 'bb', 'heavy', [8, 12], 44, { where: 'Straight bar' }),
    E('incline_db_row', 'Incline dumbbell row', 'back', 'B2', 'db', 'heavy', [8, 12], 17, { where: 'Chest on incline bench' }),
    E('straight_arm', 'Straight-arm pulldown', 'back', 'B3', 'stack', 'iso', [8, 12], 3, { where: 'High pulley' }),
    E('sa_high_row', 'Single-arm high lat row', 'back', 'B3', 'stack', 'machine', [8, 12], 3, { where: 'High pulley', uni: true }),
    E('face_pull', 'Face pull', 'back', 'B4', 'stack', 'iso', [8, 12], 6, { where: 'High pulley, rope' }),
    E('y_raise', 'Incline dumbbell Y raise', 'back', 'B4', 'db', 'iso', [12, 15], 6, { where: 'Chest on incline bench' }),
    E('shrug', 'Barbell shrug', 'back', 'B5', 'bb', 'iso', [10, 15], 52.5, { where: 'Straight bar, use hooks' }),
    E('upright_row', 'Cable upright row', 'back', 'B5', 'stack', 'machine', [8, 12], 5, { where: 'Low pulley' }),
    E('db_curl', 'Dumbbell curl', 'back', 'B6', 'db', 'iso', [10, 15], 10, { where: 'Standing' }),
    E('conc_curl', 'Concentration curl', 'back', 'B6', 'db', 'iso', [10, 15], 8, { where: 'Seated', uni: true }),
    E('cable_curl', 'Cable curl', 'back', 'B6', 'stack', 'iso', [8, 12], 2, { where: 'Low pulley', guess: true }),

    // ---------- LEGS ----------
    E('db_squat', 'Dumbbell squat', 'legs', 'L1', 'db', 'heavy', [8, 12], 17.5, { where: 'Dumbbells at sides' }),
    E('bulgarian', 'Bulgarian split squat', 'legs', 'L1', 'db', 'heavy', [8, 12], 10, { where: 'Back foot on bench', uni: true, guess: true }),
    E('deadlift', 'Deadlift', 'legs', 'L2', 'bb', 'heavy', [8, 12], 37.5, { where: 'Straight bar' }),
    E('db_rdl', 'Dumbbell Romanian deadlift', 'legs', 'L2', 'db', 'heavy', [8, 12], 18, { where: 'Dumbbells' }),
    E('db_lunge', 'Dumbbell lunge', 'legs', 'L3', 'db', 'heavy', [8, 12], 17.5, { where: 'Dumbbells at sides', uni: true }),
    E('leg_ext', 'Leg extension', 'legs', 'L4', 'stack', 'iso', [8, 12], 7, { where: 'Leg extension pad' }),
    E('hip_abd', 'Cable hip abduction', 'legs', 'L5', 'stack', 'iso', [8, 12], 1, { where: 'Low pulley, ankle strap', uni: true }),
    E('band_add', 'Banded hip adduction', 'legs', 'L5', 'band', 'iso', [12, 15], 0, { where: 'Resistance band', uni: true }),
    E('ball_leg_curl', 'Stability ball leg curl', 'legs', 'L5', 'bw', 'iso', [10, 15], 0, { where: 'Lying, heels on ball' }),
    E('sl_calf', 'Single-leg calf raise on step', 'legs', 'L6', 'db', 'iso', [10, 15], 0, { where: 'Step, dumbbell in one hand', uni: true, oneDb: true }),

    // ---------- ABS ----------
    E('decline_leg_raise', 'Decline leg raise', 'abs', 'A1', 'bw', 'abs', [12, 15], 0, { where: 'Decline bench' }),
    E('rope_crunch', 'Rope crunch', 'abs', 'A2', 'stack', 'abs', [10, 12], 6, { where: 'High pulley, rope' }),
    E('ab_wheel', 'Ab wheel rollout', 'abs', 'A3', 'bw', 'abs', [8, 10], 0, { where: 'Ab wheel' }),
    E('ball_pullin', 'Stability ball pull-in', 'abs', 'AX', 'bw', 'abs', [10, 15], 0, { where: 'Feet on ball' }),
    E('side_plank', 'Side plank', 'abs', 'AX', 'bw', 'abs', [30, 45], 0, { where: 'Floor', uni: true, unit: 'sec' }),
    E('russian_twist', 'Russian twist', 'abs', 'AX', 'db', 'abs', [16, 20], 8, { where: 'One dumbbell', oneDb: true }),
  ];

  // Slot order for each day. Each slot picks the option used longest ago.
  // Pictures: img/<id>_0.jpg (start) and img/<id>_1.jpg (end). Public domain, from free-exercise-db.
  const PIC_NOTES = {"sb_incline": "Similar machine. On yours, use the upper handles.", "sb_flat": "Similar machine. On yours, use the lower handles.", "wrist_lateral": "Same move, with the sand weights on your wrists.", "band_side_press": "Similar move. Use your band instead of the cable.", "hip_abd": "Same move, with the low cable strapped to your ankle.", "sl_calf": "Do it on one leg, on your step, dumbbell in one hand.", "lat_pulldown": "Sit at your high pulley and pull the bar to your chest.", "russian_twist": "Hold one dumbbell instead of the plate.", "band_add": "Band around the ankle. Pull the leg in across your body."};
  const PIC_ALIAS = { cable_lateral: 'wrist_lateral' }; // reuse a picture
  const NO_PIC = ['y_raise'];
  EXERCISES.forEach((e) => { e.pic = NO_PIC.includes(e.id) ? null : PIC_ALIAS[e.id] || e.id; e.picNote = PIC_NOTES[e.id] || ''; });
  byPicFix();
  function byPicFix() { const c = EXERCISES.find((e) => e.id === 'cable_lateral'); c.picNote = 'Same move, one arm at a time, holding the low cable.'; const y = EXERCISES.find((e) => e.id === 'y_raise'); y.picNote = 'No picture yet. Lie chest-down on the incline bench. Lift both arms up and out into a Y shape.'; }

  const TEMPLATES = {
    push: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'],
    back: ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'],
    legs: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'],
    abs: ['A1', 'A2', 'A3'],
  };

  const GROUP_NAMES = { push: 'Push', back: 'Back', legs: 'Legs', abs: 'Abs' };

  const api = { EXERCISES, TEMPLATES, GROUP_NAMES };
  if (typeof module !== 'undefined') module.exports = api;
  else root.DATA = api;
})(typeof self !== 'undefined' ? self : this);
