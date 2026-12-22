// Logiktests ohne Abhängigkeiten: node tests/logic.test.js
const assert = require('assert');
const L = require('../logic.js');
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('PASS ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n   ' + e.message); }
}
const today = L.todayISO();
const sets = arr => arr.map(([w, r]) => ({ w, r }));
let t0 = 1;
/** Fügt ein abgeschlossenes Training für den Standardplan hinzu. values: {Name: [[w,r],...] | 'skip'} */
function addTraining(db, date, values) {
  const plan = db.plans.find(p => p.id === L.START_PLAN_ID);
  const s = L.newSession(plan, date);
  s.createdAt = Date.now() + (t0++);
  s.status = 'done';
  s.exercises.forEach(ex => {
    const v = values[ex.name];
    if (v === 'skip' || v === undefined) ex.skipped = true; else ex.sets = sets(v);
  });
  db.sessions.push(s);
  return s;
}
const exOf = (s, name) => s.exercises.find(e => e.name === name);
/** Plan ohne Wechselpaare – damit ältere Tests alle Übungen in einem Training haben. */
const noAlt = p => ({ ...p, exercises: p.exercises.map(e => ({ ...e, alt: null })) });

test('Standardplan: 14 Übungen, ein Supersatz mit Tag-Varianten', () => {
  const db = L.freshDb(); L.setDb(db);
  const p = db.plans[0];
  assert.deepStrictEqual(p.exercises.map(e => e.name), ['Squats', 'Kreuzheben', 'Latziehen', 'Bankdrücken mit Kurzhanteln',
    'Rudern sitzend', 'Schrägbankdrücken mit Kurzhanteln', 'Bizepscurls', 'Hammercurls', 'Trizeps am Turm 1', 'Trizeps am Turm 2', 'Seitheben', 'Vorgebeugtes Seitheben', 'Crunches auf dem Boden', 'Seitbeugen mit Kurzhantel']);
  assert.deepStrictEqual(p.exercises.map(e => e.group || '-').join(''), '------AAAAAAAA');
  assert.deepStrictEqual(p.exercises.map(e => e.sets), [3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2]);
  assert.deepStrictEqual(p.exercises.filter(e => e.warmup).map(e => e.name), ['Squats', 'Kreuzheben', 'Latziehen', 'Bankdrücken mit Kurzhanteln']);
  assert.strictEqual(new Set(p.exercises.map(e => e.id)).size, p.exercises.length, 'IDs eindeutig');
  assert.deepStrictEqual(p.exercises.slice(2, 6).map(e => e.guide), [45, 17.5, 20, null]);
  assert.strictEqual(db.activePlanId, p.id);
  assert.ok(!db.sessions[0].exercises.some(e => e.name === 'Schulterdrücken'), 'keine Startwerte für gestrichene Übung');
  const blocks = L.blocks(p.exercises);
  assert.strictEqual(blocks.length, 7);
  assert.strictEqual(blocks[6].items.length, 8);
});

test('Startwerte: Ausgangstraining mit heutigem Datum und Dezimalgewichten', () => {
  const db = L.freshDb(true); L.setDb(db);
  const b = db.sessions[0];
  assert.strictEqual(b.kind, 'baseline'); assert.strictEqual(b.date, today); assert.strictEqual(b.status, 'done');
  assert.deepStrictEqual(exOf(b, 'Kreuzheben').sets, sets([[42.5, 12], [42.5, 10]]));
  assert.deepStrictEqual(exOf(b, 'Hammercurls').sets, sets([[12.5, 13], [12.5, 12]]));
  assert.strictEqual(L.fmtSets(exOf(b, 'Latziehen').sets), '45 kg × 12 / 12 / 10');
  assert.strictEqual(L.fmtSets(exOf(b, 'Kreuzheben').sets), '42,5 kg × 12 / 10');
});

test('Dezimaleingaben 12,5 / 42,5 / 12.5 werden gelesen, Unsinn abgelehnt', () => {
  assert.strictEqual(L.parseNum('12,5'), 12.5); assert.strictEqual(L.parseNum('42,5'), 42.5); assert.strictEqual(L.parseNum('12.5'), 12.5);
  assert.strictEqual(L.parseNum(''), null); assert.ok(Number.isNaN(L.parseNum('12,5,1'))); assert.ok(Number.isNaN(L.parseInt0('1,5')));
  assert.strictEqual(L.fmtNum(42.5), '42,5');
});

// Ein erstes echtes Training gegenüber den Startwerten
const db1 = L.freshDb(true); L.setDb(db1);
const s1 = addTraining(db1, today, {
  'Latziehen': [[45, 12], [45, 12], [45, 12]],            // grün
  'Squats': [[10, 12], [10, 12], [10, 8]],         // gelb
  'Rudern sitzend': [[20, 12], [20, 11], [20, 12]],      // orange
  'Kreuzheben': [[45, 10], [42.5, 10]],                   // gegensätzlich, 1RM +0,8 % => gelb
  'Schulterdrücken': [[10, 10], [7.5, 12], [7.5, 10]],    // gegensätzlich, 1RM +27 % => grün
  'Butterfly mit Kurzhanteln': [[11, 13], [12.5, 11], [12.5, 9]], // Rang: 12,5×11 vs 12,5×12 => orange
  'Hammercurls': [[12.5, 13], [12.5, 13]],                // Dezimal, grün
  'Bankdrücken mit Kurzhanteln': [[17.5, 12]],              // nur 1 Satz, bester gleich => gelb, fehlende Sätze nicht schwächer
  'Bizepscurls': [[12, 14], [12, 13]],
  'Trizeps am Turm 1': [[18, 13], [18, 13]],
  'Seitheben': 'skip',
  'Trizeps am Turm 2': [[18, 13], [18, 11]],
});
const A = name => L.analyzeExercise(s1, exOf(s1, name));

test('Grün: mehr Wiederholungen bei gleichem Gewicht', () => {
  const a = A('Latziehen');
  assert.strictEqual(a.status, 'up');
  assert.ok(a.text.includes('45 kg × 12 statt 45 kg × 10 – zwei Wiederholungen mehr bei gleichem Gewicht'), a.text);
});
test('Gelb: alles gleich', () => { assert.strictEqual(A('Squats').status, 'same'); });
test('Orange: weniger Wiederholungen bei gleichem Gewicht', () => {
  const a = A('Rudern sitzend'); assert.strictEqual(a.status, 'down'); assert.ok(a.text.includes('eine Wiederholung weniger'), a.text);
});
test('Gegensätzlich, 1RM-Änderung < 1 % => Stagnation mit Hinweis', () => {
  const a = A('Kreuzheben');
  assert.strictEqual(a.status, 'same'); assert.ok(a.viaE1rm);
  assert.ok(a.text.includes('45 kg × 10 statt 42,5 kg × 12'), a.text);
  assert.ok(a.text.includes('über geschätztes Maximalgewicht bewertet'), a.text);
});
test('Gegensätzlich, 1RM deutlich höher => stärker', () => {
  const a = A('Schulterdrücken'); assert.strictEqual(a.status, 'up'); assert.ok(a.viaE1rm);
  assert.ok(a.text.includes('10 kg × 10 statt 7,5 kg × 12'), a.text);
});
test('Vergleich nach Rang (bester mit bestem)', () => { const a = A('Butterfly mit Kurzhanteln'); assert.strictEqual(a.status, 'down'); assert.ok(a.text.includes('12,5 kg × 11 statt 12,5 kg × 12'), a.text); });
test('Dezimalgewicht 12,5 wird korrekt verglichen', () => { const a = A('Hammercurls'); assert.strictEqual(a.status, 'up'); assert.ok(a.text.includes('12,5 kg × 13 statt 12,5 kg × 12'), a.text); });
test('Fehlende Sätze zählen nicht als schwächer', () => { const a = A('Bankdrücken mit Kurzhanteln'); assert.strictEqual(a.status, 'same'); assert.ok(a.text.includes('fehlende Sätze zählen nicht als schwächer')); });
test('Übersprungen => grau, nicht orange; Supersatz-Partner normal', () => {
  assert.strictEqual(A('Seitheben').status, 'skipped');
  assert.strictEqual(L.latestProgress('seitheben').status, 'skipped');
  assert.strictEqual(A('Bizepscurls').status, 'up');
  assert.strictEqual(A('Trizeps am Turm 1').status, 'same');
});
test('Fortschritt: letztes Training gegen vorheriges', () => {
  assert.strictEqual(L.latestProgress('latziehen').status, 'up');
  assert.strictEqual(L.latestProgress('trizeps am turm 2').status, 'up');
  assert.strictEqual(L.latestProgress('rudern sitzend').status, 'down');
});
test('Plan-Kraftkurve startet bei 0 % (Startwerte) und steigt', () => {
  const pr = L.planProgress(db1.plans[0]);
  assert.strictEqual(pr.points.length, 2);
  assert.ok(Math.abs(pr.points[0].y) < 1e-9);
  assert.ok(pr.points[1].y > 0 && pr.points[1].y < 5, String(pr.points[1].y));
});

test('Trend erst ab 3 Trainings: "seit 3 Trainings steigend"', () => {
  const db = L.freshDb(true); L.setDb(db);
  const a = addTraining(db, L.addDaysISO(today, 2), { 'Latziehen': [[45, 12], [45, 12], [45, 11]] });
  assert.strictEqual(L.trendFor('latziehen', a), null);
  const b = addTraining(db, L.addDaysISO(today, 4), { 'Latziehen': [[45, 12], [45, 12], [45, 12]] });
  const t = L.trendFor('latziehen', b);
  assert.strictEqual(t.dir, 'up'); assert.strictEqual(t.text, 'seit 3 Trainings steigend');
});

test('Ausblick: mit 2 Trainings Hinweistext', () => {
  L.setDb(db1);
  const f = L.forecastFor('latziehen', 182, false);
  assert.strictEqual(f.status, 'few'); assert.strictEqual(f.text, 'Für eine Prognose brauche ich mindestens 3 Trainings.');
});
test('Ausblick: plausible, gerundete Prognose (2,5 kg / 1 kg) über Datum', () => {
  const db = L.freshDb(true); L.setDb(db);
  db.sessions[0].date = L.addDaysISO(today, -28);
  addTraining(db, L.addDaysISO(today, -14), { 'Latziehen': [[45, 13], [45, 12], [45, 11]], 'Hammercurls': [[12.5, 13], [12.5, 13]] });
  addTraining(db, today, { 'Latziehen': [[47.5, 12], [45, 12], [45, 12]], 'Hammercurls': [[13, 13], [13, 12]] });
  const f = L.forecastFor('latziehen', 182, false);
  assert.strictEqual(f.status, 'up');
  assert.strictEqual(f.w % 2.5, 0); assert.ok(f.w > 47.5 && f.w <= 70, String(f.w)); assert.strictEqual(f.r, 12);
  assert.ok(f.usedWeeklyPct <= 2.0001);
  const txt = L.forecastText('Latziehen', f, 182);
  assert.ok(/^Latziehen: in 6 Monaten ca\. [\d,]+ kg × 12 \(heute 47,5 kg × 12\)$/.test(txt), txt);
  const h = L.forecastFor('hammercurls', 182, true);
  assert.strictEqual(h.w % 1, 0, String(h.w));
  console.log('   Beispiel: ' + txt + ' | ' + L.forecastText('Hammercurls', h, 182));
});
test('Ausblick: Deckelung auf +1 % pro Woche, mit der Zeit abflachend', () => {
  const db = L.freshDb(true); L.setDb(db);
  db.sessions[0].date = L.addDaysISO(today, -14);
  addTraining(db, L.addDaysISO(today, -7), { 'Latziehen': [[55, 12], [55, 12], [55, 12]] });
  addTraining(db, today, { 'Latziehen': [[65, 12], [65, 12], [65, 12]] });
  const f = L.forecastFor('latziehen', 182, false);
  assert.ok(f.capped); assert.ok(Math.abs(f.usedWeeklyPct - 1) < 1e-9);
  // 1 % pro Woche, aber abflachend: nach 26 Wochen wirken nur ca. 10,6 „volle“ Wochen
  assert.ok(Math.abs(L.effWeeks(182) - 10.63) < 0.01, String(L.effWeeks(182)));
  assert.ok(f.pct > 10 && f.pct < 11, String(f.pct));
  assert.strictEqual(f.w, 72.5); // 65 kg × 12 → ca. 72,5 kg × 12 in 6 Monaten
  // anfangs fast linear: 1 Monat ≈ 4 Wochen × 1 %
  const m1 = L.forecastFor('latziehen', 30, false);
  assert.ok(m1.pct > 3.5 && m1.pct < 4.3, String(m1.pct));
  assert.ok(f.at(91) - f.e0 < (f.at(182) - f.e0), 'steigt weiter');
  assert.ok((f.at(91) - f.e0) > (f.at(182) - f.at(91)), 'zweites Vierteljahr bringt weniger als das erste');
});
test('Ausblick: sinkender Trend => "aktuell kein Anstieg", keine sinkende Prognose', () => {
  const db = L.freshDb(true); L.setDb(db);
  db.sessions[0].date = L.addDaysISO(today, -14);
  addTraining(db, L.addDaysISO(today, -7), { 'Latziehen': [[45, 10], [45, 10], [45, 10]] });
  addTraining(db, today, { 'Latziehen': [[42.5, 10], [42.5, 10], [42.5, 9]] });
  const f = L.forecastFor('latziehen', 182, false);
  assert.strictEqual(f.status, 'flat'); assert.strictEqual(f.pct, 0); assert.strictEqual(f.w, 42.5);
  assert.ok(L.forecastText('Latziehen', f, 182).includes('aktuell kein Anstieg'));
});
test('Gesamtprognose des Plans in Prozent', () => {
  const db = L.freshDb(true); L.setDb(db);
  db.sessions[0].date = L.addDaysISO(today, -28);
  addTraining(db, L.addDaysISO(today, -14), { 'Latziehen': [[45, 12], [45, 12], [45, 11]] });
  addTraining(db, today, { 'Latziehen': [[47.5, 12], [45, 12], [45, 12]] });
  const pf = L.planForecast(db.plans[0], 30);
  assert.strictEqual(pf.count, 1); assert.ok(pf.pct > 0 && pf.pct <= 2 * 30 / 7 + 1e-9, String(pf.pct));
});

test('Vorausfüllen: kg vom letzten Training, Wiederholungen leer', () => {
  const db = L.freshDb(true); L.setDb(db);
  const plan = db.plans[0];
  const a = L.prefillWeights(L.newSession(plan, today));
  assert.deepStrictEqual(exOf(a, 'Kreuzheben').sets, [{ w: 42.5, r: null }, { w: 42.5, r: null }, { w: 42.5, r: null }]);
  assert.deepStrictEqual(exOf(a, 'Bankdrücken mit Kurzhanteln').sets.map(x => x.w), [17.5, 17.5, 17.5]);
  assert.deepStrictEqual(exOf(a, 'Hammercurls').sets.map(x => x.w), [12.5, 12.5]);
  assert.ok(a.exercises.every(e => e.sets.every(x => x.r == null)));
  assert.ok(L.isUntouched(a), 'nur vorausgefüllt = unberührt');
  // Letztes echtes Training hat Vorrang; fehlende Sätze nehmen das letzte vorhandene Gewicht
  addTraining(db, today, { 'Latziehen': [[47.5, 12], [45, 12]], 'Seitheben': 'skip' });
  const b2 = L.prefillWeights((() => { const x = L.newSession(plan, today); x.createdAt = Date.now() + 1000; return x; })());
  assert.deepStrictEqual(exOf(b2, 'Latziehen').sets.map(x => x.w), [47.5, 45, 45]);
  // Übersprungen zählt nicht: Seitheben fällt auf die Startwerte zurück
  assert.deepStrictEqual(exOf(b2, 'Seitheben').sets.map(x => x.w), [5, 5]);
  exOf(b2, 'Latziehen').sets[0].w = 50;
  assert.ok(!L.isUntouched(b2), 'geändertes Gewicht = angefangen');
  exOf(b2, 'Latziehen').sets[0].w = 47.5; exOf(b2, 'Latziehen').sets[0].r = 10;
  assert.ok(!L.isUntouched(b2), 'eingetragene Wiederholungen = angefangen');
});
test('Vorausfüllen ohne Vorgeschichte: Orientierungsgewicht oder leer', () => {
  const db = L.freshDb(true); L.setDb(db);
  const plan = { id: 'p', name: 'Neu', exercises: [L.mkPlanEx('Beinpresse', 2, 80), L.mkPlanEx('Plank', 2, null)] };
  const s = L.prefillWeights(L.newSession(plan, today));
  assert.deepStrictEqual(s.exercises[0].sets.map(x => x.w), [80, 80]);
  assert.deepStrictEqual(s.exercises[1].sets.map(x => x.w), [null, null]);
});
test('Muskelbereiche: Squats trainieren mehr als den Oberschenkel', () => {
  const m = L.musclesOf('Squats');
  assert.strictEqual(m.quads, 1); assert.strictEqual(m.glutes, 1);
  assert.ok(m.adductors > 0 && m.lowerback > 0 && m.abs > 0 && m.hamstrings > 0 && m.calves > 0);
  // Reihenfolge der Regeln: spezielle Namen vor allgemeinen
  assert.deepStrictEqual(Object.keys(L.musclesOf('Hammercurls')), ['biceps', 'forearms']);
  assert.ok(L.musclesOf('Rudern aufrecht').shoulders === 1 && !L.musclesOf('Rudern aufrecht').upperback);
  assert.strictEqual(L.musclesOf('Brustgestütztes Rudern').upperback, 1);
  assert.strictEqual(L.musclesOf('Reverse Butterfly').reardelts, 1);
  assert.strictEqual(L.musclesOf('Butterfly mit Kurzhanteln').chest, 1);
  assert.strictEqual(L.musclesOf('Beinbeuger (Leg Curl)').hamstrings, 1);
  assert.strictEqual(L.musclesOf('Trizeps am Turm 1').triceps, 1);
  assert.strictEqual(L.musclesOf('Crunches am Kabelzug').abs, 1);
  assert.strictEqual(L.musclesOf('Yoga'), null);
});
test('Muskelbereiche: Belastung je Plan = Sätze × Beteiligung, mit Stufen', () => {
  const plan = { exercises: [L.mkPlanEx('Squats', 3, 50), L.mkPlanEx('Wadenheben', 1, 40), L.mkPlanEx('Yoga', 2, null)] };
  const { load, unknown } = L.planMuscleLoad(plan);
  assert.strictEqual(load.quads, 3); assert.strictEqual(load.calves, 1.75); assert.strictEqual(load.adductors, 1.5);
  assert.deepStrictEqual(unknown, ['Yoga']);
  assert.deepStrictEqual([0, 1, 2, 4].map(L.muscleLevel), [0, 1, 2, 3]);
  const std = L.planMuscleLoad(L.defaultPlan()).load;
  assert.strictEqual(L.muscleLevel(std.chest), 3); assert.strictEqual(L.muscleLevel(std.glutes), 3);
  assert.strictEqual(L.muscleLevel(std.calves), 1);
});
test('Pausen: Grundübungen länger, Supersatz erst nach der ganzen Runde', () => {
  assert.deepStrictEqual(['Squats', 'Kreuzheben', 'Latziehen', 'Rudern sitzend', 'Bankdrücken mit Kurzhanteln', 'Butterfly mit Kurzhanteln', 'Seitheben', 'Rudern aufrecht'].map(L.defaultRest),
    [120, 120, 90, 90, 90, 60, 60, 60]);
  const db = L.freshDb(true); L.setDb(db);
  const s = L.newSession(db.plans[0], today);
  const idx = n => s.exercises.findIndex(e => e.name === n);
  assert.strictEqual(L.restAfter(s, 0, 0), null, 'leerer Satz: keine Pause');
  s.exercises[0].sets[0] = { w: 10, r: 12 };
  assert.strictEqual(L.restAfter(s, 0, 0), 120);
  const A = ['Bizepscurls', 'Trizeps am Turm 1', 'Seitheben', 'Crunches am Kabelzug'];
  s.exercises[idx('Bizepscurls')].sets[0] = { w: 12, r: 13 };
  assert.strictEqual(L.restAfter(s, idx('Bizepscurls'), 0), null, 'Runde noch nicht fertig');
  s.exercises[idx('Trizeps am Turm 1')].sets[0] = { w: 18, r: 13 };
  s.exercises[idx('Seitheben')].sets[0] = { w: 5, r: 13 };
  s.exercises[idx('Crunches am Kabelzug')].skipped = true;   // übersprungene Übung zählt nicht
  assert.strictEqual(L.restAfter(s, idx('Seitheben'), 0), 60, 'Runde komplett');
  assert.ok(A.every(n => db.plans[0].exercises.find(e => e.name === n).rest === 60));
});
test('Aufwärmsätze zählen nicht für Vergleich und Vorausfüllen', () => {
  const db = L.freshDb(true); L.setDb(db);
  const s = addTraining(db, today, { 'Latziehen': [[20, 15], [45, 12], [45, 12], [45, 11]] });
  exOf(s, 'Latziehen').sets[0].warm = true;
  assert.deepStrictEqual(L.validSets(exOf(s, 'Latziehen')).map(x => x.w), [45, 45, 45]);
  const a = L.analyzeExercise(s, exOf(s, 'Latziehen'));
  assert.strictEqual(a.status, 'up'); assert.strictEqual(a.curCount, 3);
  const n0 = L.newSession(db.plans[0], today); n0.createdAt = Date.now() + 9999;
  assert.deepStrictEqual(exOf(L.prefillWeights(n0), 'Latziehen').sets.map(x => x.w), [45, 45, 45], 'Aufwärmsatz nicht übernommen');
  assert.strictEqual(L.restAfter(s, s.exercises.indexOf(exOf(s, 'Latziehen')), 0), 60, 'kurze Pause nach dem Aufwärmen');
});
test('Rekorde: Gewicht, Wiederholungen bei bekanntem Gewicht, sonst 1RM; kein Rekord beim ersten Mal', () => {
  const db = L.freshDb(true); L.setDb(db);
  const a = addTraining(db, today, { 'Latziehen': [[47.5, 10], [45, 13], [45, 12]], 'Squats': [[10, 12], [10, 12], [10, 8]], 'Crunches am Kabelzug': [[20, 15], [20, 14]] });
  const rec = n => L.recordsFor(a, exOf(a, n)).map(r => r.type);
  assert.deepStrictEqual(rec('Latziehen'), ['weight', 'reps']); // 47,5 kg neu; 45 kg × 13 statt × 12
  assert.deepStrictEqual(rec('Squats'), []);                   // alles gleich wie Startwerte
  assert.deepStrictEqual(rec('Crunches am Kabelzug'), []);     // erstes Mal: kein Rekord
  assert.ok(L.recordsFor(a, exOf(a, 'Latziehen'))[0].text.startsWith('Höchstes Gewicht: 47,5 kg × 10'));
});
test('Trainingsstatistik und Kurztexte', () => {
  const db = L.freshDb(true); L.setDb(db);
  const s = addTraining(db, today, { 'Latziehen': [[45, 12], [45, 12], [45, 12]], 'Bankdrücken mit Kurzhanteln': [[17.5, 10]], 'Kreuzheben': [[45, 10], [42.5, 10]] });
  s.startedAt = 1000; s.finishedAt = 1000 + 62 * 60000;
  const st = L.sessionStats(s);
  assert.strictEqual(st.sets, 6); assert.strictEqual(Math.round(st.minutes), 62);
  assert.strictEqual(st.volume, 45 * 36 + 17.5 * 10 * 2 + 450 + 425);
  assert.strictEqual(L.shortDelta(L.analyzeExercise(s, exOf(s, 'Latziehen'))), '+2 Wdh. bei 45 kg');
  assert.ok(L.shortDelta(L.analyzeExercise(s, exOf(s, 'Kreuzheben'))).startsWith('1RM '));
  assert.strictEqual(L.shortDelta(L.analyzeExercise(s, exOf(s, 'Seitheben'))), 'zuletzt übersprungen');
  assert.strictEqual(L.weekCount(today), 2, 'Startwerte zählen als Training mit');
  // Woche wie bei dir: Startwerte Dienstag 24.11., Training Donnerstag 26.11., Training Sonntag 29.11.
  const w = L.freshDb(true); L.setDb(w);
  w.sessions[0].date = '2026-11-24';
  addTraining(w, '2026-11-26', { 'Latziehen': [[45, 12]] });
  assert.strictEqual(L.weekCount('2026-11-29'), 2);
  addTraining(w, '2026-11-29', { 'Latziehen': [[45, 13]] });
  assert.strictEqual(L.weekCount('2026-11-29'), 3);
  assert.strictEqual(L.weekCount('2026-11-30'), 0, 'neue Woche ab Montag');
  L.setDb(db);
});
test('Notizen hängen am Übungsnamen und folgen Umbenennungen', () => {
  const db = L.freshDb(true); L.setDb(db);
  L.setNote('latziehen', '  Sitz 4, Griff breit ');
  assert.strictEqual(L.noteFor('latziehen'), 'Sitz 4, Griff breit');
  L.renameExercise('Latziehen', 'Latzug');
  assert.strictEqual(L.noteFor('latzug'), 'Sitz 4, Griff breit', 'Notiz zieht beim Umbenennen mit');
  assert.strictEqual(L.noteFor('latziehen'), 'Sitz 4, Griff breit', 'auch über den alten Namen auffindbar');
  L.setNote('latzug', ''); assert.strictEqual(L.noteFor('latzug'), '', 'leere Notiz löscht');
});
test('Coach: Verlauf erkennen – wenig Daten, steigend, Stagnation, Rückgang', () => {
  const db = L.freshDb(true); L.setDb(db);
  db.sessions[0].date = L.addDaysISO(today, -21);
  const d = k => L.addDaysISO(today, -21 + k * 3);
  // Latziehen: steigt; Squats: bleibt 5× gleich (≥ 10 Tage); Kreuzheben: fällt; Bizepscurls: nur 2 Einträge
  const lat = [[45, 12], [45, 12], [45, 11]], sq = [[10, 12], [10, 12], [10, 8]];
  addTraining(db, d(1), { 'Latziehen': lat, 'Squats': sq, 'Kreuzheben': [[45, 12], [45, 10]], 'Bizepscurls': [[12, 14], [12, 13]] });
  addTraining(db, d(2), { 'Latziehen': [[45, 12], [45, 12], [45, 12]], 'Squats': sq, 'Kreuzheben': [[45, 11], [45, 9]] });
  addTraining(db, d(3), { 'Latziehen': [[47.5, 11], [45, 12], [45, 12]], 'Squats': sq, 'Kreuzheben': [[45, 10], [45, 8]] });
  addTraining(db, d(4), { 'Latziehen': [[47.5, 12], [47.5, 11], [45, 12]], 'Squats': sq, 'Kreuzheben': [[42.5, 10], [42.5, 8]] });
  addTraining(db, d(5), { 'Latziehen': [[47.5, 12], [47.5, 12], [45, 12]], 'Squats': sq, 'Kreuzheben': [[42.5, 9], [42.5, 8]] });
  const st = n => L.exerciseState(L.normKey(n));
  assert.strictEqual(st('Latziehen').state, 'up');
  const sqs = st('Squats'); assert.strictEqual(sqs.state, 'stagnant'); assert.strictEqual(sqs.since, 5);
  assert.strictEqual(st('Kreuzheben').state, 'down');
  assert.strictEqual(st('Bizepscurls').state, 'few');
  const r = L.coachReport(db.plans[0]);
  const ex = n => r.exercises.find(e => e.name === n);
  assert.ok(ex('Squats').alternatives.some(a => a.name === 'Beinpresse') && ex('Squats').tips.length === 3);
  assert.ok(ex('Kreuzheben').alternatives.length >= 2);
  assert.deepStrictEqual(ex('Latziehen').alternatives, [], 'keine Alternativen, wenn es läuft');
  assert.strictEqual(r.counts.up, 1); assert.strictEqual(r.counts.stagnant, 1); assert.strictEqual(r.counts.down, 1);
  assert.strictEqual(r.push, 7); assert.strictEqual(r.pull, 8);
  assert.ok(r.minutes > 50 && r.minutes < 90, String(r.minutes));
  assert.ok(r.weak.includes('Waden'));
  assert.strictEqual(r.weeks.length, 4);
});
test('Coach: Ein einzelnes schwächeres Training ist noch kein Rückgang', () => {
  const db = L.freshDb(true); L.setDb(db);
  db.sessions[0].date = L.addDaysISO(today, -18);
  const d = k => L.addDaysISO(today, -18 + k * 3);
  addTraining(db, d(1), { 'Latziehen': [[45, 13], [45, 12], [45, 11]] });
  addTraining(db, d(2), { 'Latziehen': [[45, 14], [45, 13], [45, 12]] });
  addTraining(db, d(3), { 'Latziehen': [[45, 15], [45, 14], [45, 13]] });
  addTraining(db, d(4), { 'Latziehen': [[45, 11], [45, 10], [45, 10]] });   // schlechter Tag
  assert.notStrictEqual(L.exerciseState('latziehen').state, 'down');
  addTraining(db, d(5), { 'Latziehen': [[45, 11], [45, 10], [45, 9]] });    // zweites schwaches Training
  assert.strictEqual(L.exerciseState('latziehen').state, 'down');
});
test('Coach: Alternativen für jede Übung des Standardplans, Tausch behält Sätze und Supersatz', () => {
  const db = L.freshDb(true); L.setDb(db);
  for (const e of db.plans[0].exercises) assert.ok(L.alternativesFor(e.name).length >= 2, e.name);
  assert.strictEqual(L.alternativesFor('Reverse Butterfly')[0].name, 'Reverse Butterfly an der Maschine');
  assert.ok(!L.alternativesFor('Beinbeuger (Leg Curl)').some(a => /Curls/.test(a.name)), 'Leg Curl bekommt keine Bizeps-Alternativen');
  const p = db.plans[0];
  const bz = p.exercises.find(e => e.name === 'Bizepscurls');
  assert.strictEqual(L.swapExercise(p, bz.id, 'Kabel-Curls'), 'Bizepscurls');
  assert.ok(bz.name === 'Kabel-Curls' && bz.group === 'A' && bz.sets === 2 && bz.perDumbbell === false && bz.guide === null);
  const sq = p.exercises.find(e => e.name === 'Squats');
  L.swapExercise(p, sq.id, 'Bulgarische Split Squats');
  assert.ok(sq.perDumbbell && sq.sets === 3 && sq.rest === 120);
  assert.strictEqual(L.exerciseHistory('bulgarische split squats').length, 0, 'neue Übung, neuer Verlauf');
});
test('Maximalkraft: Reihenfolge wie im Training, Startgewicht, Aufwärmen, nächster Versuch, Ergebnis, Fälligkeit', () => {
  const db = L.freshDb(true); L.setDb(db);
  db.sessions[0].date = L.addDaysISO(today, -20);
  const t = L.newMaxTest(db.plans[0], today);
  assert.deepStrictEqual(t.exercises.map(e => e.name), ['Squats', 'Kreuzheben', 'Latziehen', 'Bankdrücken mit Kurzhanteln', 'Rudern sitzend', 'Schulterdrücken'], 'Reihenfolge wie im Training');
  assert.strictEqual(L.maxRestBefore('Squats', 'Kreuzheben'), 300); assert.strictEqual(L.maxRestBefore('Kreuzheben', 'Latziehen'), 180);
  const lat = L.maxTestPlan('latziehen', false);          // Startwerte 45 × 12 → 1RM 63 → 5RM ≈ 54
  assert.ok(Math.abs(lat.expected - 54) < 0.01); assert.strictEqual(lat.start, 50);
  assert.deepStrictEqual(lat.warmups, [{ w: 25, r: 8 }, { w: 35, r: 5 }, { w: 42.5, r: 2 }]);
  assert.strictEqual(L.maxTestPlan('bankdrücken mit kurzhanteln', true).step, 1, 'Kurzhanteln in 1-kg-Schritten');
  const ex = { perDumbbell: false, attempts: [{ w: 50, r: 9 }] };
  let st = L.maxTestState(ex);
  assert.ok(!st.done && st.next === 55, String(st.next));   // 9 Wdh.: direkt auf das geschätzte 5RM (55,7 → abgerundet 55)
  ex.attempts.push({ w: 55, r: 5 }); st = L.maxTestState(ex);
  assert.ok(!st.done && st.next === 57.5);                  // +5 %, abgerundet auf 2,5
  ex.attempts.push({ w: 57.5, r: 3 }); st = L.maxTestState(ex);
  assert.ok(st.done); assert.strictEqual(st.result.w5, 55);
  assert.strictEqual(st.result.e1, 65);                      // bester Schätzwert: 50 × 9 → 65 kg
  assert.strictEqual(L.maxTestDue(today).due, true, 'ohne Test: fällig');
  t.exercises.find(e => e.name === 'Latziehen').attempts = ex.attempts; t.status = 'done'; t.date = L.addDaysISO(today, -10); db.maxTests.push(t);
  const due = L.maxTestDue(today);
  assert.ok(!due.due && due.inDays === 18);
  assert.strictEqual(L.maxTestHistory('latziehen').length, 1);
  assert.strictEqual(L.currentE1('latziehen').e1, 65, 'Test ist jünger als das letzte Training');
});
test('Gefühl: 2× „gut“ = bereit für mehr, 2 von 3 „schlecht“ = Hinweis, Tagesform', () => {
  const db = L.freshDb(true); L.setDb(db);
  db.sessions[0].date = L.addDaysISO(today, -12);
  const d = k => L.addDaysISO(today, -12 + k * 3);
  const a = addTraining(db, d(1), { 'Latziehen': [[45, 12], [45, 12], [45, 11]], 'Squats': [[10, 12], [10, 12], [10, 9]] });
  const b = addTraining(db, d(2), { 'Latziehen': [[45, 12], [45, 12], [45, 12]], 'Squats': [[10, 12], [10, 12], [10, 9]] });
  exOf(a, 'Latziehen').feel = 'good'; exOf(b, 'Latziehen').feel = 'good';
  exOf(a, 'Squats').feel = 'bad'; exOf(b, 'Squats').feel = 'bad';
  assert.deepStrictEqual(L.feelHint('latziehen'), { type: 'ready', feels: [null, 'good', 'good'], more: 'weight' });
  assert.strictEqual(L.feelHint('squats').type, 'bad');
  const r = L.coachReport(db.plans[0]);
  const ex = n => r.exercises.find(e => e.name === n);
  assert.ok(ex('Squats').issue && ex('Squats').alternatives.length >= 2, 'schlechtes Gefühl → Hinweis mit Alternativen, auch ohne Stagnation');
  assert.ok(ex('Squats').tips[0].startsWith('Erholung'), 'bei schlechtem Gefühl zuerst Erholung');
  assert.ok(!ex('Latziehen').issue); assert.strictEqual(r.counts.ready, 1); assert.strictEqual(r.counts.feelBad, 1);
  // Tagesform: ≥ 3 bewertet, mindestens die Hälfte „schlecht“
  const c = addTraining(db, d(3), { 'Latziehen': [[45, 11]], 'Squats': [[10, 10]], 'Kreuzheben': [[42.5, 10]] });
  ['Latziehen', 'Squats'].forEach(n => { exOf(c, n).feel = 'bad'; }); exOf(c, 'Kreuzheben').feel = 'ok';
  assert.deepStrictEqual(L.dayFeel(c), { rated: 3, bad: 2, tough: true });
  // Stagnation + gutes Gefühl → mehr Reiz statt Erholung
  assert.ok(L.coachTips('stagnant', 'good')[0].includes('Gewichtsstufe höher'));
  assert.ok(L.coachTips('stagnant', 'bad')[0].startsWith('Erholung'));
});
test('Check-in: trainierte Muskeln, Pump-Statistik, wenig Pump trotz viel Training, Trend', () => {
  const db = L.freshDb(true); L.setDb(db);
  const d = k => L.addDaysISO(today, -12 + k * 3);
  const full = { 'Squats': [[10, 12]], 'Latziehen': [[45, 12]], 'Rudern sitzend': [[20, 12]], 'Bankdrücken mit Kurzhanteln': [[17.5, 12]] };
  const s1 = addTraining(db, d(1), full);
  assert.deepStrictEqual(L.musclesInSession(s1).sort(), ['adductors', 'biceps', 'chest', 'glutes', 'lats', 'lowerback', 'quads', 'reardelts', 'shoulders', 'triceps', 'upperback'].sort());
  const pumps = [['chest', 'shoulders'], ['chest'], ['chest', 'biceps'], ['chest', 'quads']];
  const feels = ['good', 'bad', 'bad', 'ok'];
  [s1, ...[2, 3, 4].map(k => addTraining(db, d(k), full))].forEach((s, k) => { s.checkin = { feel: feels[k], pump: pumps[k], done: true }; });
  const ps = L.pumpStats(db.plans[0]);
  assert.strictEqual(ps.total, 4); assert.strictEqual(ps.count.chest, 4); assert.strictEqual(ps.top[0], 'chest');
  assert.ok(ps.low.includes('upperback') && ps.low.includes('lats'), 'Rücken stark trainiert, aber kaum Pump');
  assert.ok(!ps.low.includes('chest'));
  assert.ok(L.pumpTip('upperback').includes('Schulterblätter'));
  assert.deepStrictEqual(L.checkinTrend(), { bad: true, feels: ['bad', 'bad', 'ok'] });
  // Übersprungene Check-ins zählen nicht
  addTraining(db, d(5), full).checkin = { skipped: true };
  assert.strictEqual(L.recentCheckins().length, 4);
});
test('Check-in: Zwicken mit belasteten Übungen, Uhrzeit, Muster nach Schlaf/Uhrzeit/Essen', () => {
  const db = L.freshDb(true); L.setDb(db);
  assert.deepStrictEqual(L.painExercises(db.plans[0], 'knee').map(e => e.name), ['Squats']);
  assert.deepStrictEqual(L.painExercises(db.plans[0], 'lowback').map(e => e.name), ['Squats', 'Kreuzheben', 'Rudern sitzend']);
  assert.ok(L.painExercises(db.plans[0], 'shoulder').some(e => e.name === 'Schulterdrücken'));
  assert.strictEqual(L.timeOfDay(new Date(2026, 0, 1, 7, 30).getTime()), 'morning');
  assert.strictEqual(L.timeOfDay(new Date(2026, 0, 1, 12, 0).getTime()), 'noon');
  assert.strictEqual(L.timeOfDay(new Date(2026, 0, 1, 18, 45).getTime()), 'evening');
  db.sessions[0].date = L.addDaysISO(today, -30);
  const d = k => L.addDaysISO(today, -28 + k * 3);
  // 8 Trainings: nach gutem Schlaf / abends besser, nach schlechtem Schlaf / morgens schlechter
  let reps = 12;
  for (let k = 0; k < 8; k++) {
    const good = k % 2 === 0;
    reps += good ? 1 : -1;
    const s = addTraining(db, d(k), { 'Latziehen': [[45, reps]], 'Squats': [[10, reps]] });
    s.checkin = { done: true, feel: 'ok', sleep: good ? 'good' : 'bad', time: good ? 'evening' : 'morning', ate: true, pain: k >= 6 ? ['knee'] : [] };
  }
  const pr = L.painReport(db.plans[0]);
  assert.strictEqual(pr.length, 1); assert.strictEqual(pr[0].name, 'Knie');
  assert.ok(pr[0].repeat && pr[0].n4 === 2); assert.deepStrictEqual(pr[0].exercises, ['Squats']);
  const pat = L.contextPatterns();
  assert.strictEqual(pat.checkins, 8);
  const sleep = pat.patterns.find(p => p.dim === 'sleep'), time = pat.patterns.find(p => p.dim === 'time');
  assert.ok(sleep && sleep.best === 'good' && sleep.worst === 'bad');
  assert.strictEqual(L.patternText(sleep), 'Nach gutem Schlaf trainierst du deutlich besser als nach schlechtem Schlaf.');
  assert.strictEqual(L.patternText(time), 'Abends bist du im Schnitt stärker als morgens.');
  assert.ok(!pat.patterns.some(p => p.dim === 'ate'), 'immer gegessen → kein Vergleich möglich');
});
test('Profil: Erfahrung steuert die Prognose, Alter zählt weiter, Gewichtsverlauf und Hinweise', () => {
  const db = L.freshDb(true); L.setDb(db);
  assert.strictEqual(L.weeklyCap(), 0.01, 'ohne Angabe: 1 %');
  db.profile.experience = '1to3'; assert.strictEqual(L.weeklyCap(), 0.005);
  db.profile.experience = 'gt3'; assert.strictEqual(L.weeklyCap(), 0.0025);
  // Prognose wird mit der Erfahrung gedeckelt
  db.sessions[0].date = L.addDaysISO(today, -14);
  addTraining(db, L.addDaysISO(today, -7), { 'Latziehen': [[55, 12], [55, 12], [55, 12]] });
  addTraining(db, today, { 'Latziehen': [[65, 12], [65, 12], [65, 12]] });
  const f = L.forecastFor('latziehen', 182, false);
  assert.ok(f.capped && Math.abs(f.usedWeeklyPct - 0.25) < 1e-9 && f.cap === 0.0025);
  assert.strictEqual(L.currentAge({ age: 35, ageSetAt: L.addDaysISO(today, -800) }, today), 37);
  assert.strictEqual(L.currentAge({ age: 35, ageSetAt: today }, today), 35);
  assert.strictEqual(L.bmi(180, 81), 25);
  L.logWeight(L.addDaysISO(today, -21), 82); L.logWeight(L.addDaysISO(today, -14), 81.5); L.logWeight(today, 80.5); L.logWeight(today, 80.4);
  assert.strictEqual(db.weights.length, 3, 'gleicher Tag wird ersetzt');
  assert.strictEqual(L.latestWeight().kg, 80.4);
  const wt = L.weightTrend(today);
  assert.strictEqual(wt.dir, 'down'); assert.ok(wt.perWeek < -0.4 && wt.perWeek > -0.6, String(wt.perWeek));
  db.profile.bodyType = 'slim'; db.profile.height = 180; db.profile.experience = 'lt6';
  const ph = L.profileHints();
  assert.ok(!ph.empty && ph.bmi === 24.8);
  assert.deepStrictEqual(ph.hints.map(x => x.kind), ['exp', 'weight', 'body']);
  assert.ok(ph.hints[1].text.includes('Kraft halten schon ein Erfolg'));
  db.profile = {}; db.weights = []; assert.ok(L.profileHints().empty);
});
test('Wiederholungsvorgabe: Standardwerte, doppelte Progression, Vorschlag fürs nächste Training, Migration', () => {
  const db = L.freshDb(true); L.setDb(db);
  const r = n => L.repRange(db.plans[0].exercises.find(e => e.name === n));
  assert.deepStrictEqual([r('Squats'), r('Kreuzheben'), r('Latziehen'), r('Schulterdrücken'), r('Bizepscurls')], [[6, 10], [6, 10], [8, 12], [10, 15], [12, 15]]);
  assert.deepStrictEqual(L.defaultReps('Beinpresse'), [8, 12]); assert.deepStrictEqual(L.defaultReps('Kabel-Curls'), [12, 15]);
  assert.deepStrictEqual(L.progression(sets([[45, 12], [45, 12], [45, 12]]), [8, 12]), { type: 'up', w: 45 });
  assert.strictEqual(L.progression(sets([[45, 12], [45, 12], [45, 10]]), [8, 12]), null);
  assert.deepStrictEqual(L.progression(sets([[50, 7], [50, 6]]), [8, 12]), { type: 'down', w: 50 });
  // Startwerte Kreuzheben 42,5 × 12 / 10 bei 6–10 → heute 45 kg vorschlagen; Squats 12 / 12 / 8 → noch nicht
  const s = L.newSession(db.plans[0], today); s.createdAt = Date.now() + 5000;
  assert.deepStrictEqual(L.suggestIncrease(exOf(s, 'Kreuzheben'), s), { from: 42.5, to: 45, date: today });
  assert.strictEqual(L.suggestIncrease(exOf(s, 'Squats'), s), null);
  assert.deepStrictEqual([exOf(s, 'Kreuzheben').repMin, exOf(s, 'Kreuzheben').repMax], [6, 10], 'Vorgabe im Training gespeichert');
  // Migration: Pläne ohne Vorgabe bekommen Standardwerte
  const old = L.freshDb(true); old.version = 13; old.plans[0].exercises.forEach(e => { delete e.repMin; delete e.repMax; });
  const d = L.migrate(old);
  assert.strictEqual(d.version, L.DATA_VERSION);
  assert.deepStrictEqual([d.plans[0].exercises[0].repMin, d.plans[0].exercises[0].repMax], [6, 10]);
});
const v1 = require('./v1-sample.json'); // Daten im alten Format (Version 1)
test('Migration: Version 1 lädt ohne Fehler, Trainings bleiben erhalten', () => {
  const d = L.migrate(v1); L.setDb(d);
  assert.strictEqual(d.version, L.DATA_VERSION);
  assert.strictEqual(d.activePlanId, L.START_PLAN_ID);
  assert.deepStrictEqual(d.plans.map(p => p.name), ['Ganzkörperplan', 'Mein Oberkörper']);
  assert.deepStrictEqual(d.plans[1].exercises.map(e => e.name), ['Dips', 'Curl SZ', 'Curl KH']);
  assert.ok(d.sessions.some(s => s.id === 'old1'));
  assert.strictEqual(d.sessions.filter(s => s.kind === 'baseline').length, 1);
  const old = d.sessions.find(s => s.id === 'old1');
  assert.deepStrictEqual(old.exercises.map(e => e.name), ['Latziehen', 'Hammercurls', 'Kurzhantelbankdrücken (Flachbank)']);
  // Alte Übung, die im neuen Plan fehlt, bleibt im Verlauf
  assert.strictEqual(L.exerciseHistory('kurzhantelbankdrücken (flachbank)').length, 1);
  // Alte Latziehen-Werte liegen vor den Startwerten im Verlauf
  assert.strictEqual(L.exerciseHistory('latziehen').length, 2);
  assert.strictEqual(v1.version, 1, 'Eingabe darf nicht verändert werden');
});
test('Migration Version 2 → 3: Kurzhanteln pro Hantel, Kreuzheben 3 Sätze, echte Trainings unverändert', () => {
  // Datenstand wie auf dem iPhone vor dem Update nachbauen
  const old = L.freshDb(true);
  old.version = 2;
  const plan = old.plans[0];
  const OLD = { 'Bankdrücken mit Kurzhanteln': 35, 'Butterfly mit Kurzhanteln': 25, 'Schulterdrücken': 15 };
  for (const e of plan.exercises) { if (OLD[e.name]) e.guide = OLD[e.name]; if (e.name === 'Kreuzheben') e.sets = 2; }
  for (const ex of old.sessions[0].exercises) {
    if (OLD[ex.name]) { ex.guide = OLD[ex.name]; ex.sets.forEach(x => { x.w = OLD[ex.name]; }); }
    if (ex.name === 'Kreuzheben') ex.targetSets = 2;
  }
  L.setDb(old);
  // ein echtes, abgeschlossenes Training mit 35 kg bleibt, wie es ist
  const real = addTraining(old, today, { 'Bankdrücken mit Kurzhanteln': [[35, 12]] });
  // ein nur geöffnetes Training mit vorausgefüllten alten Gewichten
  const act = L.newSession(plan, today); act.createdAt = Date.now() + 5000;
  act.exercises.forEach(ex => { if (OLD[ex.name]) ex.sets.forEach(x => { x.w = OLD[ex.name]; }); });
  act.exercises.find(e => e.name === 'Kreuzheben').sets.forEach(x => { x.w = 42.5; });
  act.prefill = JSON.stringify(act.exercises.map(e => e.sets.map(x => x.w)));
  old.sessions.push(act);
  const d = L.migrate(old, 18); L.setDb(d);
  assert.ok(d.version >= 3);
  const p = d.plans[0];
  assert.deepStrictEqual(p.exercises.map(e => e.name === 'Kreuzheben' ? e.sets : e.guide).slice(1, 6), [3, 45, 17.5, 20, 12.5]); // Reihenfolge ab Version 9, Schulterdrücken ab Version 16 gestrichen
  const base = d.sessions.find(s => s.kind === 'baseline');
  assert.deepStrictEqual(exOf(base, 'Bankdrücken mit Kurzhanteln').sets.map(x => x.w), [17.5, 17.5, 17.5]);
  assert.deepStrictEqual(exOf(base, 'Schulterdrücken').sets.map(x => x.w), [7.5, 7.5, 7.5]);
  assert.deepStrictEqual(exOf(base, 'Kreuzheben').sets, [{ w: 42.5, r: 12 }, { w: 42.5, r: 10 }]);
  assert.deepStrictEqual(exOf(d.sessions.find(s => s.id === real.id), 'Bankdrücken mit Kurzhanteln').sets, [{ w: 35, r: 12 }]);
  const a2 = d.sessions.find(s => s.id === act.id);
  assert.deepStrictEqual(exOf(a2, 'Butterfly mit Kurzhanteln').sets.map(x => x.w), [12.5, 12.5]); // ab Version 9: 2 Sätze
  assert.deepStrictEqual(exOf(a2, 'Kreuzheben').sets.map(x => x.w), [42.5, 42.5, 42.5]);
  assert.ok(L.isUntouched(a2), 'umgestelltes, nur geöffnetes Training bleibt "unberührt"');
  // Neues Training startet mit 3 Sätzen Kreuzheben und kg pro Hantel
  const n0 = L.newSession(noAlt(p), today); n0.createdAt = Date.now() + 10000;
  const n = L.prefillWeights(n0);
  assert.deepStrictEqual(exOf(n, 'Kreuzheben').sets.length, 3);
  assert.deepStrictEqual(exOf(n, 'Bankdrücken mit Kurzhanteln').sets.map(x => x.w), [35, 35, 35], 'echtes Training (35) ist das letzte Mal');
  assert.deepStrictEqual(exOf(L.migrate(d, 18).sessions.find(s => s.kind === 'baseline'), 'Schulterdrücken').sets.map(x => x.w), [7.5, 7.5, 7.5], 'nicht doppelt halbiert');
});
test('Migration Version 3 → 4: Hackenschmidt wird Squats, Verlauf läuft weiter, Trainings unverändert', () => {
  // Stand vor dem Update nachbauen: Plan und Trainings mit „Hackenschmidt“
  const old = L.freshDb(true); old.version = 3; L.setDb(old);
  const plan = old.plans[0];
  plan.exercises[0].name = 'Hackenschmidt';
  const rn = s => { const ex = s.exercises[0]; ex.name = 'Hackenschmidt'; ex.key = 'hackenschmidt'; };
  rn(old.sessions[0]);
  const real = addTraining(old, today, { 'Hackenschmidt': [[12.5, 12], [12.5, 11], [12.5, 9]] });
  const act = L.newSession(plan, today); act.createdAt = Date.now() + 9000; rn(act); old.sessions.push(act);
  const d = L.migrate(old); L.setDb(d);
  assert.ok(d.version >= 4);
  assert.strictEqual(d.plans[0].exercises[0].name, 'Squats');
  assert.deepStrictEqual(d.renames, { hackenschmidt: 'squats' });
  // gespeicherte Trainings behalten den alten Namen …
  assert.strictEqual(exOf(d.sessions.find(s => s.id === real.id), 'Hackenschmidt').sets[0].w, 12.5);
  assert.strictEqual(d.sessions.find(s => s.kind === 'baseline').exercises[0].name, 'Hackenschmidt');
  // … das offene, noch leere Training wird zu Squats
  assert.strictEqual(d.sessions.find(s => s.id === act.id).exercises[0].name, 'Squats');
  // Verlauf läuft unter Squats weiter
  assert.strictEqual(L.exerciseHistory('squats').length, 2);
  const n0 = L.newSession(noAlt(d.plans[0]), today); n0.createdAt = Date.now() + 20000;
  const n = L.prefillWeights(n0);
  assert.deepStrictEqual(exOf(n, 'Squats').sets.filter(x => !x.warm).map(x => x.w), [12.5, 12.5, 12.5], 'kg vom letzten Hackenschmidt-Training');
  const prev = L.previousEntry('squats', n);
  assert.strictEqual(prev.ex.name, 'Hackenschmidt');
  exOf(n, 'Squats').sets = sets([[12.5, 12], [12.5, 12], [12.5, 9]]); n.status = 'done'; d.sessions.push(n);
  const a = L.analyzeExercise(n, exOf(n, 'Squats'));
  assert.strictEqual(a.status, 'up'); assert.ok(a.text.includes('12,5 kg × 12 statt 12,5 kg × 11'), a.text);
  assert.strictEqual(L.latestProgress('squats').status, 'up');
  assert.ok(L.planProgress(d.plans[0]).points.length >= 2);
  assert.strictEqual(L.migrate(d).plans[0].exercises[0].name, 'Squats', 'wiederholbar');
});
test('Umbenennen mit weiterlaufendem Verlauf, auch hin und zurück', () => {
  const db = L.freshDb(true); L.setDb(db);
  addTraining(db, today, { 'Latziehen': [[45, 12]] });
  L.renameExercise('Latziehen', 'Latzug');
  assert.strictEqual(L.exerciseHistory('latzug').length, 2);
  assert.strictEqual(L.canon('latziehen'), 'latzug');
  L.renameExercise('Latzug', 'Latziehen');            // zurück: keine Endlosschleife
  assert.strictEqual(L.canon('latzug'), 'latziehen');
  assert.strictEqual(L.exerciseHistory('latziehen').length, 2);
});
test('Migration Version 4 → 5: Crunches am Kabelzug in Supersatz B, auch im offenen Training', () => {
  const old = L.freshDb(true); L.setDb(old);
  const plan = old.plans[0];
  plan.exercises = plan.exercises.filter(e => e.name !== 'Crunches am Kabelzug');
  old.sessions[0].exercises = old.sessions[0].exercises.filter(e => e.name !== 'Crunches am Kabelzug');
  old.version = 4;
  const act = L.prefillWeights(L.newSession(plan, today)); old.sessions.push(act);
  const real = addTraining(old, today, { 'Latziehen': [[45, 12]] });
  const d = L.migrate(old, 17); L.setDb(d);
  assert.strictEqual(d.version, 17);
  const p = d.plans[0];
  assert.strictEqual(p.exercises.filter(e => e.name === 'Crunches am Kabelzug').length, 1);
  assert.strictEqual(p.exercises.find(e => e.name === 'Crunches am Kabelzug').group, 'A', 'ab Version 15 in Supersatz A');
  { const c = p.exercises.find(e => e.name === 'Crunches am Kabelzug'); assert.strictEqual(c.sets, 2); assert.strictEqual(c.guide, null); }
  const a2 = d.sessions.find(s => s.id === act.id);
  assert.ok(a2.exercises.some(e => e.name === 'Crunches am Kabelzug'));
  assert.ok(L.isUntouched(a2), 'offenes, unberührtes Training bleibt unberührt');
  assert.strictEqual(d.sessions.find(s => s.id === real.id).exercises.length, 14, 'abgeschlossenes Training unverändert');
  assert.strictEqual(L.migrate(d, 17).plans[0].exercises.filter(e => e.name === 'Crunches am Kabelzug').length, 1, 'nicht doppelt');
  // Supersatz B hat jetzt 3 Übungen
  assert.deepStrictEqual(L.blocks(p.exercises).at(-1).items.map(i => i.ex.name), ['Hammercurls', 'Trizeps am Turm 2', 'Vorgebeugtes Seitheben', 'Seitliche Crunches am Kabel']);
});
test('Migration Version 5 → 6: „Rudern aufrecht“ wird „Rudern sitzend“, Verlauf läuft weiter, Rücken statt Schultern', () => {
  const old = L.freshDb(true); L.setDb(old);
  const plan = old.plans[0];
  const rx = plan.exercises.find(e => e.name === 'Rudern sitzend'); rx.name = 'Rudern aufrecht';
  const set = s => { const ex = s.exercises.find(e => e.name === 'Rudern sitzend' || e.name === 'Rudern aufrecht'); ex.name = 'Rudern aufrecht'; ex.key = 'rudern aufrecht'; return ex; };
  set(old.sessions[0]);
  const real = addTraining(old, today, {});
  Object.assign(set(real), { skipped: false, sets: sets([[22.5, 12], [22.5, 12], [22.5, 11]]) });
  old.version = 5; old.renames = { hackenschmidt: 'squats' };
  const d = L.migrate(old); L.setDb(d);
  assert.strictEqual(d.version, L.DATA_VERSION);
  assert.ok(d.plans[0].exercises.some(e => e.name === 'Rudern sitzend'));
  assert.deepStrictEqual(d.renames, { hackenschmidt: 'squats', 'rudern aufrecht': 'rudern sitzend' });
  assert.strictEqual(d.sessions.find(s => s.id === real.id).exercises.find(e => e.key === 'rudern aufrecht').sets[0].w, 22.5, 'Training unverändert');
  assert.strictEqual(L.exerciseHistory('rudern sitzend').length, 2);
  const n0 = L.newSession(d.plans[0], today); n0.createdAt = Date.now() + 30000;
  assert.deepStrictEqual(exOf(L.prefillWeights(n0), 'Rudern sitzend').sets.map(x => x.w), [22.5, 22.5, 22.5]);
  const load = L.planMuscleLoad(d.plans[0]).load;
  assert.strictEqual(L.muscleLevel(load.upperback), 3, 'oberer Rücken jetzt stark');
});
test('Migration Version 6 → 7: vorgebeugtes Seitheben nach Seitheben in Supersatz A', () => {
  const old = L.freshDb(true); L.setDb(old);
  const drop = list => list.filter(e => e.name !== 'Vorgebeugtes Seitheben');
  old.plans[0].exercises = drop(old.plans[0].exercises);
  old.sessions[0].exercises = drop(old.sessions[0].exercises);
  old.version = 6;
  const act = L.prefillWeights(L.newSession(old.plans[0], today)); old.sessions.push(act);
  const real = addTraining(old, today, { 'Seitheben': [[5, 13]] });
  const d = L.migrate(old, 18); L.setDb(d);
  const p = d.plans[0];
  assert.deepStrictEqual(L.blocks(p.exercises)[7].items.map(i => i.ex.name).slice(0, 3), ['Hammercurls', 'Trizeps am Turm 2', 'Vorgebeugtes Seitheben'], 'ab Version 15 in Supersatz B');
  const v = p.exercises.find(e => e.name === 'Vorgebeugtes Seitheben');
  assert.ok(v.perDumbbell && v.sets === 2 && v.guide === null && v.group === 'B');
  assert.strictEqual(new Set(p.exercises.map(e => e.id)).size, p.exercises.length, 'IDs eindeutig');
  const a2 = d.sessions.find(s => s.id === act.id);
  assert.ok(a2.exercises.some(e => e.name === 'Vorgebeugtes Seitheben' && e.group === 'B'));
  assert.ok(L.isUntouched(a2));
  assert.ok(!d.sessions.find(s => s.id === real.id).exercises.some(e => e.name === 'Vorgebeugtes Seitheben'), 'abgeschlossenes Training unverändert');
  assert.strictEqual(L.exerciseHistory('vorgebeugtes seitheben').length, 0, 'eigener, neuer Verlauf');
  assert.strictEqual(L.muscleLevel(L.planMuscleLoad(p).load.reardelts), 3, 'hintere Schulter jetzt stark');
});
test('Migration Version 7 → 8: Schulterdrücken mit 2 Sätzen, Startwerte und Trainings unverändert', () => {
  const old = L.freshDb(true); L.setDb(old);
  old.plans[0].exercises.find(e => e.name === 'Schulterdrücken').sets = 3;
  old.version = 7;
  const act = L.prefillWeights(L.newSession(old.plans[0], today)); old.sessions.push(act);
  assert.strictEqual(exOf(act, 'Schulterdrücken').sets.length, 3);
  const d = L.migrate(old); L.setDb(d);
  assert.ok(!d.plans[0].exercises.some(e => e.name === 'Schulterdrücken'), 'ab Version 16 gestrichen');
  const a2 = d.sessions.find(s => s.id === act.id);
  assert.ok(!a2.exercises.some(e => e.name === 'Schulterdrücken'), 'aus dem nur geöffneten Training entfernt');
  assert.ok(L.isUntouched(a2));
  assert.strictEqual(exOf(d.sessions.find(s => s.kind === 'baseline'), 'Schulterdrücken').sets.length, 3, 'Startwerte unverändert');
});
test('Migration Version 8 → 9: Drücken/Ziehen abwechselnd, Butterfly 2 Sätze, auch im offenen Training', () => {
  const old = L.freshDb(true); L.setDb(old);
  const plan = old.plans[0];
  const ORDER8 = ['Squats', 'Kreuzheben', 'Bankdrücken mit Kurzhanteln', 'Latziehen', 'Butterfly mit Kurzhanteln', 'Rudern sitzend', 'Schulterdrücken'];
  const by = n => plan.exercises.find(e => e.name === n);
  plan.exercises = ORDER8.map(by).concat(plan.exercises.filter(e => !ORDER8.includes(e.name)));
  by('Butterfly mit Kurzhanteln').sets = 3;
  // Squats liegt im alten Training noch unter „Hackenschmidt“ (Umbenennung aus Version 4)
  old.renames = { hackenschmidt: 'squats' };
  old.version = 8;
  const act = L.prefillWeights(L.newSession(plan, today));
  act.exercises[0].key = 'hackenschmidt'; act.exercises[0].name = 'Hackenschmidt';
  act.prefill = JSON.stringify(act.exercises.map(e => e.sets.map(x => x.w)));
  old.sessions.push(act);
  const d = L.migrate(old, 18); L.setDb(d);
  const want = ['Squats', 'Kreuzheben', 'Latziehen', 'Bankdrücken mit Kurzhanteln', 'Rudern sitzend', 'Butterfly mit Kurzhanteln'];
  assert.deepStrictEqual(d.plans[0].exercises.slice(0, 6).map(e => e.name), want);
  assert.deepStrictEqual(d.plans[0].exercises.slice(6).map(e => e.group).join(''), 'AAAABBBB');
  assert.strictEqual(d.plans[0].exercises[5].sets, 2);
  const a2 = d.sessions.find(s => s.id === act.id);
  assert.deepStrictEqual(a2.exercises.slice(0, 6).map(e => e.name), ['Hackenschmidt'].concat(want.slice(1)));
  assert.strictEqual(exOf(a2, 'Butterfly mit Kurzhanteln').sets.length, 2);
  assert.ok(L.isUntouched(a2));
});
test('Migration Version 9 → 10: Pausenzeiten und Ton-Einstellung', () => {
  const old = L.freshDb(true); old.version = 9; delete old.settings;
  old.plans[0].exercises.forEach(e => { delete e.rest; });
  old.plans.push({ id: 'x', name: 'Eigener', exercises: [{ id: 'a', name: 'Beinpresse', sets: 3, guide: null, perDumbbell: false, group: 'A' }, { id: 'b', name: 'Wadenheben', sets: 3, guide: null, perDumbbell: false, group: 'A' }] });
  const d = L.migrate(old);
  assert.strictEqual(d.version, L.DATA_VERSION);
  assert.deepStrictEqual(d.settings, { sound: true, weeklyGoal: 3, maxTestEvery: 28 });
  assert.strictEqual(d.plans[0].exercises[0].rest, 120);
  assert.deepStrictEqual(d.plans[1].exercises.map(e => e.rest), [120, 120], 'Supersatz: längste Pause gilt für alle');
});
test('Migration Version 14 → 15: Supersätze neu aufgeteilt, seitliche Crunches mit 20 kg, auch im offenen Training', () => {
  const old = L.freshDb(true); const p = old.plans[0];
  const by = n => p.exercises.find(e => e.name === n);
  p.exercises = p.exercises.filter(e => e.name !== 'Seitliche Crunches am Kabel');
  by('Crunches am Kabelzug').group = 'B'; by('Vorgebeugtes Seitheben').group = 'A';
  const ord = ['Squats', 'Kreuzheben', 'Latziehen', 'Bankdrücken mit Kurzhanteln', 'Rudern sitzend', 'Butterfly mit Kurzhanteln', 'Schulterdrücken',
    'Bizepscurls', 'Trizeps am Turm 1', 'Seitheben', 'Vorgebeugtes Seitheben', 'Hammercurls', 'Trizeps am Turm 2', 'Crunches am Kabelzug'];
  p.exercises = ord.map(by); old.version = 14; L.setDb(old);
  const act = L.prefillWeights(L.newSession(p, today)); old.sessions.push(act);
  const real = addTraining(old, today, { 'Crunches am Kabelzug': [[20, 15]] });
  const d = L.migrate(old, 17); L.setDb(d);
  assert.strictEqual(d.version, 17);
  const groups = d.plans[0].exercises.slice(6).map(e => e.name + e.group);
  assert.deepStrictEqual(groups, ['BizepscurlsA', 'Trizeps am Turm 1A', 'SeithebenA', 'Crunches am KabelzugA', 'HammercurlsB', 'Trizeps am Turm 2B', 'Vorgebeugtes SeithebenB', 'Seitliche Crunches am KabelB']);
  const sc = d.plans[0].exercises.find(e => e.name === 'Seitliche Crunches am Kabel');
  assert.ok(sc.guide === 20 && sc.sets === 2 && sc.repMin === 12 && sc.repMax === 15 && sc.rest === 60);
  const a2 = d.sessions.find(s => s.id === act.id);
  assert.deepStrictEqual(a2.exercises.slice(6).map(e => e.name + e.group), groups, 'offenes Training ebenso');
  assert.ok(L.isUntouched(a2));
  assert.strictEqual(d.sessions.find(s => s.id === real.id).exercises.find(e => e.name === 'Crunches am Kabelzug').group, 'B', 'abgeschlossenes Training unverändert');
  assert.strictEqual(L.migrate(d, 17).plans[0].exercises.filter(e => e.name === 'Seitliche Crunches am Kabel').length, 1, 'nicht doppelt');
  assert.deepStrictEqual(L.musclesOf('Seitliche Crunches am Kabel'), { obliques: 1, abs: 0.5 });
  assert.strictEqual(L.muscleLevel(L.planMuscleLoad(d.plans[0]).load.obliques), 2, 'seitlicher Bauch jetzt „mittel“');
});
test('Migration Version 15 → 16: Schulterdrücken gestrichen, Verlauf und begonnene Trainings bleiben', () => {
  const old = L.freshDb(true); old.version = 15; L.setDb(old);
  const real = addTraining(old, today, { 'Schulterdrücken': [[7.5, 12], [7.5, 11]] });
  const open = L.prefillWeights(L.newSession(old.plans[0], today)); open.createdAt = Date.now() + 5000; old.sessions.push(open);
  const d = L.migrate(old, 18); L.setDb(d);
  assert.ok(d.version >= 16);
  assert.ok(!d.plans[0].exercises.some(e => e.name === 'Schulterdrücken'), 'nicht mehr im Plan');
  assert.deepStrictEqual(d.plans[0].exercises.map(e => e.group || '-').join(''), '------AAAABBBB', 'Supersätze unverändert');
  assert.deepStrictEqual(exOf(d.sessions.find(s => s.id === real.id), 'Schulterdrücken').sets, [{ w: 7.5, r: 12 }, { w: 7.5, r: 11 }], 'abgeschlossenes Training unverändert');
  assert.ok(L.exerciseHistory('schulterdrücken').length >= 1, 'Verlauf bleibt abrufbar');
  assert.ok(!d.sessions.find(s => s.id === open.id).exercises.some(e => e.name === 'Schulterdrücken'), 'aus offenem, leerem Training entfernt');
  // offenes Training, in dem Schulterdrücken schon eingetragen ist: bleibt drin
  const o2 = L.freshDb(true); o2.version = 15; L.setDb(o2);
  const busy = L.newSession(o2.plans[0], today); exOf(busy, 'Schulterdrücken').sets[0] = { w: 7.5, r: 12 }; o2.sessions.push(busy);
  assert.ok(L.migrate(o2).sessions.find(s => s.id === busy.id).exercises.some(e => e.name === 'Schulterdrücken'), 'begonnene Übung bleibt');
});
test('Wechselpaar Squats/Kreuzheben: fällige Übung, Tausch, Plan-Kennzahlen, Migration', () => {
  const db = L.migrate(Object.assign(L.freshDb(true), { version: 15 }), 18); L.setDb(db); // Stand mit einfachem Wechselpaar
  const p = db.plans[0], by = n => p.exercises.find(e => e.name === n);
  assert.ok(by('Squats').alt && by('Squats').alt === by('Kreuzheben').alt, 'Squats und Kreuzheben im Wechsel');
  const names = s => s.exercises.map(e => e.name);
  const done = (vals, plan = p) => { const s = L.newSession(plan, today); s.createdAt = Date.now() + (t0++); s.status = 'done';
    s.exercises.forEach(ex => { if (vals[ex.name]) ex.sets = sets(vals[ex.name]); else ex.skipped = true; }); db.sessions.push(s); return s; };
  let n = L.newSession(p, today);
  assert.ok(names(n).includes('Squats') && !names(n).includes('Kreuzheben'), 'nie gemacht: erste im Plan');
  assert.strictEqual(n.exercises.length, 13);
  done({ Squats: [[12.5, 10]] });
  assert.ok(names(L.newSession(p, today)).includes('Kreuzheben') && !names(L.newSession(p, today)).includes('Squats'), 'danach Kreuzheben');
  done({ Kreuzheben: [[45, 10]] });
  assert.ok(names(L.newSession(p, today)).includes('Squats'), 'dann wieder Squats');
  done({ Squats: [[12.5, 10]], Kreuzheben: [[45, 10]] }, noAlt(p));
  assert.ok(names(L.newSession(p, today)).includes('Squats'), 'beide zuletzt gemacht: erste im Plan');
  // übersprungen zählt nicht als gemacht
  done({ Kreuzheben: [[45, 10]] }); // Squats übersprungen im Training davor? -> hier: Squats fällig, aber Kreuzheben gemacht
  assert.ok(names(L.newSession(p, today)).includes('Squats'));
  // Tausch im Training: mit kg vom letzten Mal, solange nichts eingetragen ist
  const s = L.prefillWeights(L.newSession(p, today)); s.createdAt = Date.now() + (t0++); db.sessions.push(s);
  const i = s.exercises.findIndex(e => e.name === 'Squats');
  const sw = L.switchAlt(s, i, p)[0];
  assert.strictEqual(sw.name, 'Kreuzheben'); assert.strictEqual(s.exercises[i].name, 'Kreuzheben');
  assert.deepStrictEqual(sw.sets.map(x => x.w), [45, 45, 45]);
  assert.ok(L.isUntouched(s), 'Tausch zählt nicht als Eintrag');
  assert.strictEqual(L.switchAlt(s, i, p)[0].name, 'Squats', 'und wieder zurück');
  s.exercises[i].sets[0].r = 10;
  assert.strictEqual(L.switchAlt(s, i, p), null, 'nach Eintrag kein Tausch');
  // Plan-Kennzahlen: Wechselpaar zählt halb, Dauer für ein typisches Training
  const full = noAlt(p);
  assert.ok(L.estimateMinutes(p) < L.estimateMinutes(full));
  assert.ok(L.planMuscleLoad(p).load.lowerback < L.planMuscleLoad(full).load.lowerback || L.planMuscleLoad(p).load.glutes < L.planMuscleLoad(full).load.glutes);
  // Verbinden und Lösen im Plan-Editor
  L.setAlt(p, by('Squats'), null);
  assert.ok(!by('Squats').alt && !by('Kreuzheben').alt, 'Lösen entfernt das Paar ganz');
  L.setAlt(p, by('Latziehen'), by('Rudern sitzend'));
  assert.ok(by('Latziehen').alt && by('Latziehen').alt === by('Rudern sitzend').alt);
  // Migration 16 → 17
  const old = L.freshDb(true); old.version = 16; L.setDb(old);
  old.plans[0].exercises = old.plans[0].exercises.filter(e => e.name !== 'Schulterdrücken');
  const open = L.newSession(old.plans[0], today); old.sessions.push(open);
  const d = L.migrate(old, 18);
  const dp = d.plans[0];
  assert.strictEqual(dp.exercises.find(e => e.name === 'Squats').alt, 'sk');
  assert.strictEqual(dp.exercises.find(e => e.name === 'Kreuzheben').alt, 'sk');
  assert.ok(names(d.sessions.find(x => x.id === open.id)).includes('Kreuzheben'), 'offenes Training bleibt, wie es ist');
  assert.strictEqual(L.migrate(d, 18).plans[0].exercises.filter(e => e.alt).length, 2, 'wiederholbar');
});
test('Migration Version 17 → 18: Crunches auf dem Boden (A) und Seitbeugen mit Kurzhantel (B), eigener Verlauf', () => {
  const old = L.freshDb(true); old.version = 15; L.setDb(old);
  const m17 = L.migrate(old, 17); L.setDb(m17);
  const real = addTraining(m17, today, { 'Crunches am Kabelzug': [[25, 15]], 'Seitliche Crunches am Kabel': [[20, 15]] });
  const open = L.prefillWeights(L.newSession(m17.plans[0], today)); open.createdAt = Date.now() + 5000; m17.sessions.push(open);
  const d = L.migrate(m17, 18); L.setDb(d);
  assert.strictEqual(d.version, 18);
  const p = d.plans[0], by = n => p.exercises.find(e => e.name === n);
  const cr = by('Crunches auf dem Boden'), sb = by('Seitbeugen mit Kurzhantel');
  assert.ok(cr && cr.group === 'A' && cr.sets === 2 && cr.guide === null && !cr.perDumbbell && cr.repMin === 12 && cr.repMax === 15);
  assert.ok(sb && sb.group === 'B' && sb.sets === 2 && sb.guide === null && !sb.perDumbbell);
  assert.ok(!by('Crunches am Kabelzug') && !by('Seitliche Crunches am Kabel'));
  assert.deepStrictEqual(p.exercises.slice(6).map(e => e.name + e.group), ['BizepscurlsA', 'Trizeps am Turm 1A', 'SeithebenA', 'Crunches auf dem BodenA',
    'HammercurlsB', 'Trizeps am Turm 2B', 'Vorgebeugtes SeithebenB', 'Seitbeugen mit KurzhantelB']);
  assert.deepStrictEqual(exOf(d.sessions.find(s => s.id === real.id), 'Crunches am Kabelzug').sets, [{ w: 25, r: 15 }], 'abgeschlossenes Training unverändert');
  assert.strictEqual(L.exerciseHistory('crunches auf dem boden').length, 0, 'neuer Verlauf');
  assert.ok(L.exerciseHistory('crunches am kabelzug').length >= 1, 'alter Verlauf bleibt abrufbar');
  const o2 = d.sessions.find(s => s.id === open.id);
  assert.ok(exOf(o2, 'Crunches auf dem Boden') && exOf(o2, 'Seitbeugen mit Kurzhantel'), 'offenes, leeres Training übernimmt die neuen Übungen');
  assert.ok(L.isUntouched(o2));
  assert.deepStrictEqual(L.musclesOf('Seitbeugen mit Kurzhantel'), { obliques: 1, abs: 0.5 });
  assert.strictEqual(L.musclesOf('Crunches auf dem Boden').abs, 1);
  assert.deepStrictEqual(L.migrate(d, 18).plans[0].exercises.map(e => e.name), p.exercises.map(e => e.name), 'wiederholbar');
});
test('Trainingstage: Squats + Supersatz A, Kreuzheben + Supersatz B; Butterfly am Turm; Tausch des ganzen Tages; Migration', () => {
  const db = L.migrate(Object.assign(L.freshDb(true), { version: 15 }), 19); L.setDb(db); // Stand mit Supersatz A/B je Tag
  const p = db.plans[0], by = n => p.exercises.find(e => e.name === n);
  const bf = by('Butterfly am Turm');
  assert.ok(bf && !bf.perDumbbell && bf.guide === null && bf.sets === 2 && bf.repMin === 12 && bf.repMax === 15, 'Butterfly am Turm statt Kurzhanteln');
  assert.ok(!by('Butterfly mit Kurzhanteln'));
  const names = s => s.exercises.map(e => e.name);
  const A = ['Bizepscurls', 'Trizeps am Turm 1', 'Seitheben', 'Crunches auf dem Boden'], B = ['Hammercurls', 'Trizeps am Turm 2', 'Vorgebeugtes Seitheben', 'Seitbeugen mit Kurzhantel'];
  const common = ['Latziehen', 'Bankdrücken mit Kurzhanteln', 'Rudern sitzend', 'Butterfly am Turm'];
  const done = s => { s.createdAt = Date.now() + (t0++); s.status = 'done'; s.exercises.forEach(ex => { ex.sets = ex.sets.map(() => ({ w: 10, r: 10 })); }); db.sessions.push(s); return s; };
  const s1 = L.newSession(p, today);
  assert.deepStrictEqual(names(s1), ['Squats', ...common, ...A], 'Squat-Tag');
  assert.ok(s1.exercises.filter(e => e.group).every(e => e.group === 'A'));
  done(s1);
  const s2 = L.newSession(p, today);
  assert.deepStrictEqual(names(s2), ['Kreuzheben', ...common, ...B], 'Kreuzheben-Tag');
  done(s2);
  assert.deepStrictEqual(names(L.newSession(p, today)), names(s1), 'wieder Squat-Tag');
  // ganzen Tag tauschen – von der Squats-Karte oder vom Supersatz aus
  const s3 = L.prefillWeights(L.newSession(p, today)); s3.createdAt = Date.now() + (t0++); db.sessions.push(s3);
  const sw = L.switchAlt(s3, 0, p);
  assert.deepStrictEqual(sw.map(e => e.name), ['Kreuzheben', ...B]);
  assert.deepStrictEqual(names(s3), names(s2));
  assert.ok(L.isUntouched(s3), 'Tausch zählt nicht als Eintrag');
  const iB = s3.exercises.findIndex(e => e.name === 'Hammercurls');
  L.switchAlt(s3, iB, p);
  assert.deepStrictEqual(names(s3), names(s1), 'vom Supersatz zurück auf den Squat-Tag');
  s3.exercises.find(e => e.name === 'Seitheben').sets[0].r = 12;
  assert.strictEqual(L.switchAlt(s3, 0, p), null, 'nach Eintrag im Tag kein Tausch mehr');
  // Kennzahlen: typisches Training, Muskeln halb gewichtet
  assert.ok(L.estimateMinutes(p) < L.estimateMinutes(noAlt(p)));
  assert.strictEqual(L.altShare(p, by('Seitheben')), 0.5);
  assert.strictEqual(L.altShare(p, by('Latziehen')), 1);
  // Lösen im Plan-Editor löst den ganzen Tag-Wechsel
  const p2 = JSON.parse(JSON.stringify(p)); const by2 = n => p2.exercises.find(e => e.name === n);
  L.setAlt(p2, by2('Bizepscurls'), null);
  assert.ok(p2.exercises.every(e => !e.alt && !e.altVar), 'alle Wechsel aufgelöst');
  // Migration 18 → 19
  const old = L.freshDb(true); old.version = 15; L.setDb(old);
  const m18 = L.migrate(old, 18); L.setDb(m18);
  const real = addTraining(m18, today, { 'Butterfly mit Kurzhanteln': [[12.5, 12]] });
  const open = L.prefillWeights(L.newSession(m18.plans[0], today)); open.createdAt = Date.now() + 5000; m18.sessions.push(open);
  const d = L.migrate(m18, 19); L.setDb(d);
  assert.strictEqual(d.version, 19);
  const dp = d.plans[0];
  assert.deepStrictEqual(dp.exercises.map(e => e.altVar || '-').join(','), 'tag1,tag2,-,-,-,-,tag1,tag1,tag1,tag1,tag2,tag2,tag2,tag2');
  assert.ok(dp.exercises.find(e => e.name === 'Butterfly am Turm'));
  assert.deepStrictEqual(exOf(d.sessions.find(s => s.id === real.id), 'Butterfly mit Kurzhanteln').sets, [{ w: 12.5, r: 12 }], 'abgeschlossenes Training unverändert');
  const o2 = d.sessions.find(s => s.id === open.id);
  assert.ok(exOf(o2, 'Butterfly am Turm') && exOf(o2, 'Hammercurls'), 'offenes Training: Butterfly getauscht, Supersätze bleiben');
  assert.deepStrictEqual(L.migrate(d, 19).plans[0].exercises.map(e => e.name + e.altVar), dp.exercises.map(e => e.name + e.altVar), 'wiederholbar');
});
test('Ein Supersatz je Tag: Arme und Bauch wechseln, Seitheben und vorgebeugtes Seitheben immer; Migration 19 → 20', () => {
  const db = L.freshDb(); L.setDb(db);
  const p = db.plans[0], names = s => s.exercises.map(e => e.name);
  const common = ['Latziehen', 'Bankdrücken mit Kurzhanteln', 'Rudern sitzend', 'Schrägbankdrücken mit Kurzhanteln'];
  const done = s => { s.createdAt = Date.now() + (t0++); s.status = 'done'; s.exercises.forEach(ex => { ex.sets = ex.sets.map(() => ({ w: 10, r: 10 })); }); db.sessions.push(s); return s; };
  const s1 = L.newSession(p, today);
  assert.deepStrictEqual(names(s1), ['Squats', ...common, 'Bizepscurls', 'Trizeps am Turm 1', 'Seitheben', 'Vorgebeugtes Seitheben', 'Crunches auf dem Boden']);
  assert.deepStrictEqual(L.blocks(s1.exercises).map(b => b.items.length), [1, 1, 1, 1, 1, 5], 'ein Supersatz mit 5 Übungen');
  done(s1);
  const s2 = L.newSession(p, today);
  assert.deepStrictEqual(names(s2), ['Kreuzheben', ...common, 'Hammercurls', 'Trizeps am Turm 2', 'Seitheben', 'Vorgebeugtes Seitheben', 'Seitbeugen mit Kurzhantel']);
  // Tausch vom Supersatz aus: Seitheben bleiben, Werte darin bleiben erhalten
  const s3 = L.prefillWeights(L.newSession(p, today)); s3.createdAt = Date.now() + (t0++); db.sessions.push(s3);
  assert.deepStrictEqual(names(s3), names(s2), 'nach Squat-Tag: Kreuzheben-Tag');
  L.switchAlt(s3, s3.exercises.findIndex(e => e.name === 'Hammercurls'), p);
  assert.deepStrictEqual(names(s3), names(s1));
  assert.ok(L.isUntouched(s3));
  // Kennzahlen: Schultern in jedem Training
  const load = L.planMuscleLoad(p).load;
  assert.strictEqual(L.altShare(p, p.exercises.find(e => e.name === 'Seitheben')), 1);
  assert.strictEqual(L.muscleLevel(load.reardelts), 3, 'hintere Schulter stark');
  // Migration 19 → 20
  const old = L.freshDb(true); old.version = 15; L.setDb(old);
  const m19 = L.migrate(old, 19); L.setDb(m19);
  const open = L.newSession(m19.plans[0], today); m19.sessions.push(open);
  const d = L.migrate(m19, 20);
  assert.strictEqual(d.version, 20);
  const g = d.plans[0].exercises.filter(e => e.group);
  assert.deepStrictEqual(g.map(e => e.name + ':' + (e.altVar || '-') + ':' + e.group), ['Bizepscurls:tag1:A', 'Hammercurls:tag2:A', 'Trizeps am Turm 1:tag1:A', 'Trizeps am Turm 2:tag2:A',
    'Seitheben:-:A', 'Vorgebeugtes Seitheben:-:A', 'Crunches auf dem Boden:tag1:A', 'Seitbeugen mit Kurzhantel:tag2:A']);
  assert.ok(!g.find(e => e.name === 'Seitheben').alt, 'Seitheben ohne Wechsel');
  assert.strictEqual(new Set(g.map(e => e.rest)).size, 1);
  assert.deepStrictEqual(names(d.sessions.find(s => s.id === open.id)), names(open), 'offenes Training unverändert');
  assert.deepStrictEqual(L.migrate(d, 20).plans[0].exercises.map(e => e.name + e.altVar), d.plans[0].exercises.map(e => e.name + e.altVar), 'wiederholbar');
});
test('Schrägbankdrücken mit Kurzhanteln statt Butterfly; Migration 20 → 21', () => {
  const fresh = L.freshDb(); L.setDb(fresh);
  const inc = fresh.plans[0].exercises.find(e => e.name === 'Schrägbankdrücken mit Kurzhanteln');
  assert.ok(inc && inc.perDumbbell && inc.guide === null && inc.sets === 3 && inc.repMin === 8 && inc.repMax === 12 && !inc.group && !inc.alt);
  assert.deepStrictEqual(L.maxExercises(fresh.plans[0]).map(e => e.name), ['Squats', 'Kreuzheben', 'Latziehen', 'Bankdrücken mit Kurzhanteln', 'Rudern sitzend'], 'Maximalkraft-Test ohne Schrägbankdrücken');
  assert.ok(!fresh.plans[0].exercises.some(e => /butterfly/i.test(e.name)) && !fresh.sessions[0].exercises.some(e => /butterfly/i.test(e.name)), 'kein Butterfly mehr');
  assert.strictEqual(inc.rest, 90, '90 s Pause wie Bankdrücken');
  const old = L.freshDb(true); old.version = 15; L.setDb(old);
  const m20 = L.migrate(old, 20); L.setDb(m20);
  const p20 = m20.plans[0], bfIdx = p20.exercises.findIndex(e => e.name === 'Butterfly am Turm');
  const open = L.newSession(p20, today); m20.sessions.push(open);
  const d = L.migrate(m20, 21);
  assert.strictEqual(d.version, 21);
  assert.strictEqual(d.plans[0].exercises[bfIdx].name, 'Schrägbankdrücken mit Kurzhanteln', 'an gleicher Stelle');
  assert.ok(d.plans[0].exercises[bfIdx].perDumbbell);
  const o = d.sessions.find(s => s.id === open.id);
  assert.ok(o.exercises.some(e => e.name === 'Schrägbankdrücken mit Kurzhanteln') && !o.exercises.some(e => e.name === 'Butterfly am Turm'), 'offenes Training ohne Einträge: getauscht');
  assert.deepStrictEqual(L.migrate(d, 21).plans[0].exercises.map(e => e.name), d.plans[0].exercises.map(e => e.name), 'wiederholbar');
});
test('Migration ist wiederholbar (keine doppelten Startwerte)', () => {
  const d = L.migrate(L.migrate(v1));
  assert.strictEqual(d.sessions.filter(s => s.kind === 'baseline').length, 1);
});
test('Export → Import ergibt denselben Datenstand', () => {
  const db = L.freshDb(true); L.setDb(db); addTraining(db, today, { 'Latziehen': [[45, 12]] });
  const file = JSON.stringify({ app: 'trainingsapp', version: 2, data: db });
  const back = L.migrate(JSON.parse(file).data);
  assert.deepStrictEqual(back, db);
});
test('Supersätze: zusammenhängend halten, neu benennen, Einzelgruppen auflösen', () => {
  const p = { exercises: [{ name: 'a', group: 'B' }, { name: 'b', group: null }, { name: 'c', group: 'B' }, { name: 'd', group: 'X' }, { name: 'e', group: 'Q' }, { name: 'f', group: 'Q' }] };
  L.normalizeGroups(p);
  assert.deepStrictEqual(p.exercises.map(e => e.name + (e.group || '')), ['aA', 'cA', 'b', 'd', 'eB', 'fB']);
});

test('Aufwärmsatz mit 50 % bei den ersten drei Übungen; Schrägbankdrücken mit 3 Sätzen; Migration 21 → 22', () => {
  const db = L.freshDb(); L.setDb(db);
  const p = db.plans[0];
  const s1 = L.prefillWeights(L.newSession(p, today));
  const sq = s1.exercises[0], lat = s1.exercises[1], bd = s1.exercises[2], ru = s1.exercises[3];
  assert.strictEqual(sq.name, 'Squats');
  assert.ok(sq.sets[0].warm && sq.sets[0].auto && sq.sets.length === 4 && sq.sets.filter(x => !x.warm).length === 3, 'Squats: 1 Aufwärmsatz + 3 Arbeitssätze');
  assert.deepStrictEqual(lat.sets.map(x => x.w), [22.5, 45, 45, 45], 'Latziehen: 50 % von 45 kg');
  assert.deepStrictEqual(bd.sets.map(x => x.w), [9, 17.5, 17.5, 17.5], 'Kurzhanteln: auf 1 kg gerundet');
  assert.ok(!ru.sets.some(x => x.warm), 'ab der vierten Übung ohne Aufwärmsatz');
  assert.ok(L.isUntouched(s1));
  // Arbeitsgewicht geändert → Aufwärmsatz zieht mit; von Hand geändert → bleibt
  lat.sets.slice(1).forEach(x => { x.w = 50; }); assert.ok(L.syncWarm(lat)); assert.strictEqual(lat.sets[0].w, 25);
  delete lat.sets[0].auto; lat.sets[0].w = 20; lat.sets[1].w = 60; assert.ok(!L.syncWarm(lat)); assert.strictEqual(lat.sets[0].w, 20);
  // Aufwärmsatz zählt nicht als Arbeitssatz
  s1.exercises.forEach(ex => ex.sets.forEach(x => { x.r = 10; })); s1.status = 'done'; s1.createdAt = Date.now() + 1; db.sessions.push(s1);
  const h = L.exerciseHistory('latziehen'); assert.strictEqual(h[h.length - 1].sets.length, 3);
  const s2n = L.newSession(p, today); s2n.createdAt = Date.now() + 10; const s2 = L.prefillWeights(s2n);
  assert.deepStrictEqual(s2.exercises[1].sets.map(x => x.w), [30, 60, 50, 50], 'Gewichte vom letzten Mal, ohne den Aufwärmsatz');
  assert.strictEqual(s2.exercises[0].name, 'Kreuzheben'); assert.ok(s2.exercises[0].sets[0].warm, 'auch Kreuzheben');
  assert.ok(L.estimateMinutes(p) > 0);
  // Migration
  const old = L.freshDb(true); old.version = 15; L.setDb(old);
  const m21 = L.migrate(old, 21); L.setDb(m21);
  const open = L.newSession(m21.plans[0], today); m21.sessions.push(open);
  const d = L.migrate(m21);
  assert.strictEqual(d.version, 22);
  assert.deepStrictEqual(d.plans[0].exercises.filter(e => e.warmup).map(e => e.name), ['Squats', 'Kreuzheben', 'Latziehen', 'Bankdrücken mit Kurzhanteln']);
  assert.strictEqual(d.plans[0].exercises.find(e => e.name === 'Schrägbankdrücken mit Kurzhanteln').sets, 3);
  assert.ok(!d.sessions.find(s => s.id === open.id).exercises.some(e => e.sets.some(x => x.warm)), 'offenes Training unverändert');
  assert.deepStrictEqual(JSON.stringify(L.migrate(d).plans), JSON.stringify(d.plans), 'wiederholbar');
});
test('Squat- und Kreuzheben-Tag: gemeinsame Übungen übernehmen die Werte vom direkt letzten Training', () => {
  const db = L.freshDb(); L.setDb(db); const p = db.plans[0]; let t = Date.now();
  const train = (kg) => { const s0 = L.newSession(p, today); s0.createdAt = ++t; const s = L.prefillWeights(s0); db.sessions.push(s);
    const before = Object.fromEntries(s.exercises.map(e => [e.name, e.sets.filter(x => !x.warm).map(x => x.w)]));
    s.exercises.forEach(e => e.sets.forEach(x => { if (!x.warm) x.w = kg[e.name] ?? x.w ?? 5; x.r = 10; })); s.status = 'done'; return before; };
  train({ 'Latziehen': 50, 'Seitheben': 6, 'Squats': 60, 'Bizepscurls': 13 });          // Squat-Tag
  const b2 = train({ 'Latziehen': 52.5, 'Seitheben': 7, 'Kreuzheben': 80 });              // Kreuzheben-Tag
  assert.deepStrictEqual(b2['Latziehen'], [50, 50, 50], 'Latziehen vom Squat-Tag');
  assert.deepStrictEqual(b2['Seitheben'], [6, 6], 'Seitheben vom Squat-Tag');
  const b3 = train({});                                                                     // wieder Squat-Tag
  assert.deepStrictEqual(b3['Latziehen'], [52.5, 52.5, 52.5], 'Latziehen vom Kreuzheben-Tag');
  assert.deepStrictEqual(b3['Seitheben'], [7, 7]);
  assert.deepStrictEqual(b3['Squats'], [60, 60, 60], 'Squats vom letzten Squat-Tag');
  assert.deepStrictEqual(b3['Bizepscurls'], [13, 13], 'Bizeps vom letzten Squat-Tag');
});
test('Supersatz: Pause startet nach der Runde, auch wenn eine Übung ohne Gewicht gemacht wird', () => {
  const db = L.freshDb(); L.setDb(db);
  const s = L.prefillWeights(L.newSession(db.plans[0], today));
  const idx = s.exercises.map((e, i) => e.group ? i : -1).filter(i => i >= 0);
  assert.ok(s.exercises.some(e => e.group && e.sets[0].w == null), 'Übung ohne Gewicht im Supersatz');
  idx.forEach((i, k) => { s.exercises[i].sets[0].r = 12; if (k < idx.length - 1) assert.strictEqual(L.restAfter(s, i, 0), null, 'mitten in der Runde keine Pause'); });
  assert.strictEqual(L.restAfter(s, idx[idx.length - 1], 0), 60, 'nach der Runde 60 s');
});
test('Coach bewertet nur Grundübungen', () => {
  const db = L.freshDb(); L.setDb(db);
  const r = L.coachReport(db.plans[0]);
  assert.deepStrictEqual(r.exercises.map(e => e.name), ['Squats', 'Kreuzheben', 'Latziehen', 'Bankdrücken mit Kurzhanteln', 'Rudern sitzend', 'Schrägbankdrücken mit Kurzhanteln']);
  assert.ok(r.others.some(e => e.name === 'Seitheben') && r.others.every(e => !e.main));
  assert.ok(!L.isMainExercise('Rudern aufrecht') && L.isMainExercise('Rudern sitzend') && !L.isMainExercise('Bizepscurls'));
});
console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
process.exit(failed ? 1 : 0);
