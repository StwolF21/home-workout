# Home Workout

Personal workout tracker for a home gym (Sunbanker stack, dumbbells up to 18 kg, barbell, bands, bike).
Installable web app. No login. Data stays on the phone, with backup export and import.

- `data.js`: exercise library and day templates
- `logic.js`: pin snapping, progression, layoff rule, rotation, HIIT rules
- `app.js`: screens and storage
- `node test/logic.test.js`: runs the logic tests

No build step. Serve the folder as static files.

Exercise pictures in `img/` are from [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain).
