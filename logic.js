/* Trainingsapp – reine Logik (ohne DOM). Läuft im Browser (window.Logic) und in Node (require). */
(function (root) {
'use strict';

/* ---------------- Hilfsfunktionen ---------------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const normKey = name => String(name).trim().toLowerCase().replace(/\s+/g, ' ');
const round2 = n => Math.round(n * 100) / 100;
const round1 = n => Math.round(n * 10) / 10;
const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => isoOf(new Date());
const dayNum = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const addDaysISO = (iso, days) => { const [y, m, d] = iso.split('-').map(Number); return isoOf(new Date(y, m - 1, d + days)); };

function parseNum(str) {
  if (str == null) return null;
  const s = String(str).trim().replace(',', '.');
  if (s === '') return null;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  return round2(parseFloat(s));
}
function parseInt0(str) {
  const s = String(str ?? '').trim();
  if (s === '') return null;
  if (!/^\d+$/.test(s)) return NaN;
  return parseInt(s, 10);
}
const fmtNum = n => (n == null || Number.isNaN(n)) ? '' : String(round2(n)).replace('.', ',');
const fmtSet = s => `${fmtNum(s.w)} kg × ${s.r}`;
const fmtPct = p => `${p > 0 ? '+' : p < 0 ? '−' : '±'}${fmtNum(round1(Math.abs(p)))} %`;
function fmtDate(iso, style = 'short') {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (style === 'long') return new Date(y, m - 1, d).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
  if (style === 'tiny') return `${pad(d)}.${pad(m)}.`;
  return `${pad(d)}.${pad(m)}.${String(y).slice(2)}`;
}
/** "45 kg × 12 / 12 / 10" – aufeinanderfolgende Sätze mit gleichem Gewicht werden zusammengefasst. */
function fmtSets(sets) {
  const out = [];
  for (const s of sets) {
    const last = out[out.length - 1];
    if (last && last.w === s.w) last.r.push(s.r); else out.push({ w: s.w, r: [s.r] });
  }
  return out.map(g => `${fmtNum(g.w)} kg × ${g.r.join(' / ')}`).join(' · ');
}
const WORDS = ['null', 'eine', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'];
const repWord = n => n === 1 ? 'eine Wiederholung' : `${n <= 12 ? WORDS[n] : n} Wiederholungen`;
const e1rm = s => s.w * (1 + s.r / 30);

/* ---------------- Standardplan & Startwerte ---------------- */
const START_PLAN_ID = 'plan-ganzkoerper-v2';
// [Name, Gewicht (bei Kurzhanteln pro Hantel), Wiederholungen je Satz (Startwerte), Supersatz, pro Hantel, Sätze im Plan, feste ID]
const START_VALUES = [
  ['Squats', 10, [12, 12, 8], null, false, 0, 'gk-1'],
  ['Kreuzheben', 42.5, [12, 10], null, false, 3, 'gk-2'],
  ['Latziehen', 45, [12, 12, 10], null, false, 0, 'gk-4'],
  ['Bankdrücken mit Kurzhanteln', 17.5, [12, 12, 8], null, true, 0, 'gk-3'],
  ['Rudern sitzend', 20, [12, 12, 12], null, false, 0, 'gk-6'], // Rudern im Sitzen an der Maschine
  ['Butterfly mit Kurzhanteln', 12.5, [12, 11, 9], null, true, 2, 'gk-5'],
  ['Schulterdrücken', 7.5, [12, 12, 10], null, true, 2, 'gk-7'],
  ['Bizepscurls', 12, [13, 13], 'A', true, 0, 'gk-8'],
  ['Trizeps am Turm 1', 18, [13, 13], 'A', false, 0, 'gk-9'],
  ['Seitheben', 5, [13, 13], 'A', true, 0, 'gk-10'],
  ['Crunches am Kabelzug', null, [], 'A', false, 2, 'gk-13'], // noch ohne Startwerte
  ['Hammercurls', 12.5, [13, 12], 'B', true, 0, 'gk-11'],
  ['Trizeps am Turm 2', 18, [13, 10], 'B', false, 0, 'gk-12'],
  ['Vorgebeugtes Seitheben', null, [], 'B', true, 2, 'gk-14'], // hintere Schulter, noch ohne Startwerte
  ['Seitliche Crunches am Kabel', 20, [], 'B', false, 2, 'gk-15'], // seitlicher Bauch, Orientierung 20 kg
];
function mkPlanEx(name, sets, guide, opts = {}) {
  return { id: opts.id || uid(), name, sets, guide: guide ?? null, perDumbbell: !!opts.perDumbbell, group: opts.group || null,
    rest: opts.rest ?? defaultRest(name), repMin: opts.repMin ?? defaultReps(name)[0], repMax: opts.repMax ?? defaultReps(name)[1] };
}
/* ---------------- Wiederholungsvorgabe ---------------- */
/** Vorgaben des Standardplans: schwere Grundübungen 6–10 (saubere Technik, mehr Kraft), sonst wie besprochen. */
const DEFAULT_REPS = {
  'squats': [6, 10], 'kreuzheben': [6, 10], 'latziehen': [8, 12], 'bankdrücken mit kurzhanteln': [8, 12], 'rudern sitzend': [8, 12],
  'butterfly mit kurzhanteln': [10, 15], 'schulterdrücken': [10, 15],
};
/** Vorgabe für eine Übung: Standardplan, sonst Grundübungen 8–12 und Isolationsübungen 12–15. */
function defaultReps(name) {
  const n = normKey(name);
  if (DEFAULT_REPS[n]) return DEFAULT_REPS[n];
  return isMainExercise(n) ? [8, 12] : [12, 15];
}
/** Grundübung (mehrgelenkig, schwer) – im Gegensatz zu Isolationsübungen wie Curls oder Seitheben. */
const MAIN_RE = /squat|kniebeuge|hackenschmidt|kreuzheben|deadlift|beinpresse|bankdrücken|bench|brustpresse|latziehen|latzug|klimmz|rudern(?! aufrecht)|row|schulterdrücken|overhead|military|dips|ausfallschritt|lunge/;
const isMainExercise = name => MAIN_RE.test(normKey(name));
const repRange = ex => [ex.repMin ?? defaultReps(ex.name)[0], ex.repMax ?? defaultReps(ex.name)[1]];
/**
 * Doppelte Progression: Alle Arbeitssätze am oberen Ende → nächstes Mal mehr Gewicht.
 * Bester Satz unter dem unteren Ende → Gewicht vermutlich zu schwer.
 */
function progression(sets, range) {
  const work = sets.filter(isWorkSet);
  if (!work.length) return null;
  const [lo, hi] = range, topW = Math.max(...work.map(x => x.w)), atTop = work.filter(x => x.w === topW);
  if (atTop.every(x => x.r >= hi)) return { type: 'up', w: topW };
  if (Math.max(...work.map(x => x.r)) < lo) return { type: 'down', w: topW };
  return null;
}
/** Vorschlag für heute: höheres Gewicht, wenn beim letzten Mal die Vorgabe ganz erreicht wurde. */
function suggestIncrease(ex, session) {
  const prev = previousEntry(ex.key, session);
  if (!prev) return null;
  const p = progression(prev.ex.sets, repRange(ex));
  if (!p || p.type !== 'up') return null;
  const step = ex.perDumbbell ? 1 : 2.5;
  return { from: p.w, to: round2(p.w + step), date: prev.session.date };
}

/* ---------------- Pausen ---------------- */
/** Empfohlene Pause nach einem Satz in Sekunden: schwere Grundübungen länger, Isolationsübungen kürzer. */
function defaultRest(name) {
  const n = normKey(name);
  if (/squat|kniebeuge|hackenschmidt|kreuzheben|deadlift|beinpresse/.test(n)) return 120;
  if (/latziehen|latzug|klimmz|pull.?up|bankdrücken|bench|brustpresse|rudern(?! aufrecht)|row/.test(n)) return 90;
  return 60;
}
const restOf = ex => ex.rest ?? defaultRest(ex.name);
/** Gleicht die Pause innerhalb jedes Supersatzes an (die längste gilt für alle). */
function unifyGroupRest(exs) {
  const by = {};
  exs.forEach(e => { if (e.group) by[e.group] = Math.max(by[e.group] || 0, restOf(e)); });
  exs.forEach(e => { if (e.group) e.rest = by[e.group]; });
}
/**
 * Pause, die nach dem Eintragen von Satz j der Übung i startet – oder null, wenn keine Pause fällig ist:
 * Im Supersatz geht es ohne Pause zur nächsten Übung; die Pause kommt erst, wenn die ganze Runde eingetragen ist.
 */
function restAfter(session, i, j) {
  const ex = session.exercises[i];
  if (!ex || !ex.sets[j] || !isDoneSet(ex.sets[j])) return null;
  if (ex.sets[j].warm) return Math.min(60, restOf(ex)); // nach dem Aufwärmsatz reicht eine kurze Pause
  if (!ex.group) return restOf(ex);
  const members = session.exercises.filter(e => e.group === ex.group && !e.skipped);
  if (!members.filter(e => e.sets[j]).every(e => isDoneSet(e.sets[j]))) return null;
  return Math.max(...members.map(restOf));
}
function defaultPlan() {
  return {
    id: START_PLAN_ID, name: 'Ganzkörperplan',
    exercises: (() => {
      const exs = START_VALUES.map(([name, w, reps, group, pd, sets, id], i) => mkPlanEx(name, sets || reps.length, w, { id: id || `gk-${i + 1}`, group, perDumbbell: pd }));
      unifyGroupRest(exs);
      return exs;
    })(),
  };
}
function snapshotEx(pe) {
  const warm = !!pe.warmup && !pe.group;
  return { slotId: pe.id, name: pe.name, key: normKey(pe.name), group: pe.group || null, perDumbbell: !!pe.perDumbbell,
    guide: pe.guide ?? null, rest: pe.rest ?? defaultRest(pe.name), repMin: repRange(pe)[0], repMax: repRange(pe)[1], targetSets: pe.sets, alt: pe.alt || null, altVar: pe.altVar || null, skipped: false,
    sets: [...(warm ? [{ w: null, r: null, warm: true, auto: true }] : []), ...Array.from({ length: pe.sets }, () => ({ w: null, r: null }))] };
}
/* ---------------- Aufwärmsatz ---------------- */
const WARM_PCT = 0.5;
/** Gewicht des Aufwärmsatzes: 50 % des Arbeitsgewichts, auf die übliche Steigerung gerundet. */
const warmWeight = (w, perDumbbell) => { if (w == null) return null; const step = perDumbbell ? 1 : 2.5; return Math.max(step, Math.round(w * WARM_PCT / step) * step); };
/** Automatischen Aufwärmsatz an das erste Arbeitsgewicht anpassen (solange er nicht von Hand geändert oder schon gemacht wurde). */
function syncWarm(ex) {
  const first = ex.sets.find(x => !x.warm), wu = ex.sets.find(x => x.warm && x.auto && x.r == null);
  if (!wu) return false;
  const w = warmWeight(first ? first.w : null, ex.perDumbbell);
  if (w === wu.w) return false;
  wu.w = w; return true;
}
/** Neues Training. Von Übungen im Wechsel (gleiches „alt“) kommt nur die dran, die an der Reihe ist. */
function newSession(plan, date, d = db) {
  const due = dueAltIds(plan, d);
  return { id: uid(), planId: plan.id, planName: plan.name, date: date || todayISO(), createdAt: Date.now(),
    finishedAt: null, status: 'active', exercises: plan.exercises.filter(e => !e.alt || due.has(e.id)).map(snapshotEx) };
}
/* ---------------- Übungen im Wechsel ---------------- */
/*
 * Übungen mit gleichem „alt“ wechseln sich ab. Innerhalb einer Wechselgruppe bilden Übungen mit gleichem
 * „altVar“ eine Variante, die nur zusammen vorkommt (z. B. Squat-Tag: Squats + Supersatz A,
 * Kreuzheben-Tag: Kreuzheben + Supersatz B). Ohne „altVar“ ist jede Übung ihre eigene Variante.
 */
const varOf = e => e.altVar || e.id;
/** Wechselgruppen eines Plans: { alt: [[Übungen einer Variante], …] } in Planreihenfolge – nur mit mindestens 2 Varianten. */
function altVariants(plan) {
  const g = {};
  for (const e of plan.exercises) if (e.alt) {
    const vs = g[e.alt] = g[e.alt] || [];
    const v = vs.find(x => varOf(x[0]) === varOf(e));
    if (v) v.push(e); else vs.push([e]);
  }
  for (const k of Object.keys(g)) if (g[k].length < 2) delete g[k];
  return g;
}
/** Wie altVariants, aber flach: { alt: [alle Übungen der Gruppe] }. */
function altGroups(plan) {
  const out = {};
  for (const [k, vs] of Object.entries(altVariants(plan))) out[k] = vs.flat();
  return out;
}
/** Anteil, mit dem eine Übung in ein durchschnittliches Training eingeht (zwei Varianten: ½). */
function altShare(plan, e) { const g = e.alt && altVariants(plan)[e.alt]; return g ? 1 / g.length : 1; }
/**
 * Welche Variante jeder Wechselgruppe ist dran? Die, die am längsten nicht gemacht wurde
 * (nie gemacht zählt als am längsten); bei Gleichstand die erste im Plan.
 */
function dueAltIds(plan, d = db) {
  const ids = new Set(), groups = altVariants(plan);
  for (const e of plan.exercises) if (!e.alt || !groups[e.alt]) ids.add(e.id);
  const sessions = d ? d.sessions.filter(x => x.status === 'done' && x.kind !== 'baseline').sort(sessionOrder) : [];
  const lastDone = m => {
    const k = normKey(m.name);
    for (let i = sessions.length - 1; i >= 0; i--)
      if (sessions[i].exercises.some(x => sameKeyIn(d, x.key, k) && !x.skipped && x.sets.some(isWorkSet))) return i;
    return -1;
  };
  for (const vs of Object.values(groups)) {
    const last = vs.map(v => Math.max(...v.map(lastDone)));
    let best = 0;
    last.forEach((v, i) => { if (v < last[best]) best = i; });
    vs[best].forEach(e => ids.add(e.id));
  }
  return ids;
}
const planExOf = (plan, ex) => plan.exercises.find(e => e.id === ex.slotId) || plan.exercises.find(e => normKey(e.name) === ex.key);
/** Die nächste Variante (Liste von Planübungen) zur Übung eines Trainings – für „heute lieber …“. */
function altNext(plan, ex) {
  const pe = plan && ex.alt && planExOf(plan, ex), vs = pe && altVariants(plan)[pe.alt];
  if (!vs) return null;
  const i = vs.findIndex(v => v.includes(pe));
  return vs[(i + 1) % vs.length];
}
/** Erste Übung der nächsten Variante (bei einfachen Wechselpaaren: der Partner). */
function altPartner(plan, ex) { const v = altNext(plan, ex); return v ? v[0] : null; }
/**
 * Im Training die ganze Variante gegen die nächste tauschen (z. B. Squat-Tag → Kreuzheben-Tag).
 * Nur solange in den betroffenen Übungen nichts eingetragen ist. Gibt die neuen Übungen zurück oder null.
 */
function switchAlt(session, i, plan) {
  const ex = session.exercises[i], next = ex && altNext(plan, ex);
  if (!next) return null;
  const alt = planExOf(plan, ex).alt;
  const inGroup = x => { const pe = planExOf(plan, x); return !!(x.alt && pe && pe.alt === alt); };
  const cur = session.exercises.filter(inGroup);
  if (cur.some(x => x.sets.some(y => y.r != null))) return null;
  const wasUntouched = session.prefill && isUntouched(session);
  const tmp = { ...session, exercises: next.map(snapshotEx) };
  prefillWeights(tmp);
  const fresh = new Map(next.map((pe, k) => [pe.id, tmp.exercises[k]]));
  const keep = session.exercises.filter(x => !inGroup(x));
  const out = [];
  for (const pe of plan.exercises) {
    if (fresh.has(pe.id)) { out.push(fresh.get(pe.id)); continue; }
    const k = keep.findIndex(x => x.slotId === pe.id || x.key === normKey(pe.name));
    if (k >= 0) out.push(keep.splice(k, 1)[0]);
  }
  session.exercises = out.concat(keep); // Übungen, die es im Plan nicht (mehr) gibt, bleiben hinten
  if (wasUntouched) session.prefill = weightSignature(session);
  return tmp.exercises;
}
/** Zwei Übungen eines Plans zum Wechselpaar verbinden (other = null: Wechsel auflösen). */
function setAlt(plan, e, other) {
  const old = e.alt;
  if (old && e.altVar) { plan.exercises.filter(x => x.alt === old).forEach(x => { x.alt = null; x.altVar = null; }); } // Tage auflösen
  e.alt = null; e.altVar = null;
  if (old) { const rest = plan.exercises.filter(x => x.alt === old); if (rest.length < 2) rest.forEach(x => { x.alt = null; x.altVar = null; }); }
  if (!other || other === e) return;
  other.alt = other.alt || ('w' + uid().slice(0, 6));
  e.alt = other.alt;
  e.group = null; other.group = null; // einfache Wechselpaare stehen nicht im Supersatz
}
function baselineSession(plan, date) {
  const s = { ...newSession(plan, date, null), exercises: plan.exercises.map(snapshotEx) };
  s.id = 'startwerte-' + uid(); s.kind = 'baseline'; s.status = 'done'; s.finishedAt = s.createdAt;
  s.exercises.forEach((ex, i) => { const [, w, reps] = START_VALUES[i]; ex.sets = reps.map(r => ({ w, r })); });
  return s;
}
/** keepDropped: Plan im Stand vor dem Streichen von Übungen (nur für Tests der Migration). */
function freshDb(keepDropped) {
  const plan = defaultPlan();
  const d = { version: DATA_VERSION, plans: [plan], sessions: [baselineSession(plan)], activePlanId: plan.id, lastExport: null, settings: { sound: true, weeklyGoal: 3, maxTestEvery: 28 }, notes: {}, maxTests: [], profile: {}, weights: [] };
  // Gestrichene Übungen (siehe Migration) gar nicht erst anlegen
  if (!keepDropped) {
    for (const k of DROPPED) { dropFromStartPlan(d, k); d.sessions[0].exercises = d.sessions[0].exercises.filter(e => e.key !== k); }
    altInStartPlan(d, ['squats', 'kreuzheben']);
    for (const [o, n, pd] of REPLACED.concat([['butterfly mit kurzhanteln', INCLINE, true]])) { replaceInStartPlan(d, o, n, !!pd); const b = d.sessions[0].exercises.find(x => x.key === o); if (b) Object.assign(b, { name: n, key: normKey(n), guide: null, perDumbbell: !!pd, sets: b.sets.map(() => ({ w: null, r: null })) }); }
    daysInStartPlan(d);
    shoulderEveryDay(d);
    warmupInStartPlan(d);
  }
  return d;
}
const DROPPED = ['schulterdrücken'];
const INCLINE = 'Schrägbankdrücken mit Kurzhanteln';
/** Übungen, die im Standardplan mit einem Aufwärmsatz (50 %) beginnen – die ersten drei jedes Trainings. */
const WARMUP_KEYS = ['squats', 'kreuzheben', 'latziehen', 'bankdrücken mit kurzhanteln'];
/** Version 22: Aufwärmsatz bei den ersten drei Übungen, Schrägbankdrücken mit 3 Sätzen. Offene Trainings bleiben. */
function warmupInStartPlan(d) {
  const plan = d.plans.find(p => p.id === START_PLAN_ID);
  if (!plan) return;
  for (const e of plan.exercises) {
    const k = normKey(e.name);
    if (WARMUP_KEYS.some(w => sameKeyIn(d, k, w)) && !e.group) e.warmup = true;
    if (sameKeyIn(d, k, normKey(INCLINE)) && e.sets === 2) e.sets = 3;
  }
}

/* ---------------- Migration ---------------- */
/**
 * Fügt eine Übung in den Standardplan ein – direkt nach der Übung „afterKey“ und in deren Supersatz –
 * und ebenso in ein gerade offenes Training. Abgeschlossene Trainings bleiben unverändert.
 */
function addToStartPlan(d, pe, afterKey) {
  const plan = d.plans.find(p => p.id === START_PLAN_ID);
  if (!plan || plan.exercises.some(e => normKey(e.name) === normKey(pe.name))) return;
  if (plan.exercises.some(e => e.id === pe.id)) pe.id = uid();
  const i = plan.exercises.findIndex(e => normKey(e.name) === afterKey);
  pe.group = i >= 0 ? plan.exercises[i].group : null;
  plan.exercises.splice(i >= 0 ? i + 1 : plan.exercises.length, 0, pe);
  for (const s of d.sessions) {
    if (s.status !== 'active' || s.planId !== START_PLAN_ID || s.exercises.some(e => e.key === normKey(pe.name))) continue;
    const wasUntouched = s.prefill && isUntouched(s);
    const j = s.exercises.findIndex(e => sameKeyIn(d, e.key, afterKey));
    s.exercises.splice(j >= 0 ? j + 1 : s.exercises.length, 0, snapshotEx(pe));
    if (wasUntouched) s.prefill = weightSignature(s);
  }
}
/**
 * Streicht eine Übung aus dem Standardplan. Abgeschlossene Trainings (und damit der Verlauf) bleiben unverändert;
 * aus einem offenen Training fliegt sie nur, solange dort noch nichts für sie eingetragen ist.
 */
function dropFromStartPlan(d, key) {
  const plan = d.plans.find(p => p.id === START_PLAN_ID);
  if (!plan) return;
  const i = plan.exercises.findIndex(e => sameKeyIn(d, normKey(e.name), key));
  if (i < 0) return;
  plan.exercises.splice(i, 1);
  normalizeGroups(plan); unifyGroupRest(plan.exercises);
  for (const s of d.sessions) {
    if (s.status !== 'active' || s.planId !== START_PLAN_ID) continue;
    const j = s.exercises.findIndex(e => sameKeyIn(d, e.key, key));
    if (j < 0 || s.exercises[j].sets.some(isValidSet)) continue;
    const wasUntouched = s.prefill && isUntouched(s);
    s.exercises.splice(j, 1);
    if (wasUntouched) s.prefill = weightSignature(s);
  }
}
/** Übungen des Standardplans zum Wechselpaar machen. Ein schon geöffnetes Training bleibt, wie es ist. */
function altInStartPlan(d, keys) {
  const plan = d.plans.find(p => p.id === START_PLAN_ID);
  if (!plan) return;
  const members = keys.map(k => plan.exercises.find(e => sameKeyIn(d, normKey(e.name), k)));
  if (members.some(m => !m || m.group || m.alt)) return; // Plan wurde umgebaut – nicht anfassen
  members.forEach(m => { m.alt = 'sk'; });
}
/** Ersetzte Übungen des Standardplans: [alter Schlüssel, neuer Name]. Andere Übung = eigener, neuer Verlauf. */
const REPLACED = [['crunches am kabelzug', 'Crunches auf dem Boden'], ['seitliche crunches am kabel', 'Seitbeugen mit Kurzhantel']];
/**
 * Ersetzt eine Übung im Standardplan durch eine andere (Platz, Supersatz, Sätze und Pause bleiben).
 * Abgeschlossene Trainings bleiben unverändert; ein offenes Training übernimmt sie, solange dort für die Übung nichts eingetragen ist.
 */
function replaceInStartPlan(d, oldKey, newName, perDumbbell = false) {
  const plan = d.plans.find(p => p.id === START_PLAN_ID);
  if (!plan || plan.exercises.some(e => normKey(e.name) === normKey(newName))) return;
  const e = plan.exercises.find(x => sameKeyIn(d, normKey(x.name), oldKey));
  if (!e) return;
  e.name = newName; e.guide = null; e.perDumbbell = perDumbbell;
  if (!e.group) e.rest = defaultRest(newName);
  [e.repMin, e.repMax] = defaultReps(newName);
  for (const s of d.sessions) {
    if (s.status !== 'active' || s.planId !== START_PLAN_ID) continue;
    const j = s.exercises.findIndex(x => sameKeyIn(d, x.key, oldKey));
    if (j < 0 || s.exercises[j].sets.some(x => x.r != null)) continue;
    const wasUntouched = s.prefill && isUntouched(s);
    s.exercises[j] = snapshotEx(e);
    if (wasUntouched) s.prefill = weightSignature(s);
  }
}
/** Squat-Tag (Squats + Supersatz A) und Kreuzheben-Tag (Kreuzheben + Supersatz B) im Standardplan. Offene Trainings bleiben. */
function daysInStartPlan(d) {
  const plan = d.plans.find(p => p.id === START_PLAN_ID);
  if (!plan) return;
  const sq = plan.exercises.find(e => sameKeyIn(d, normKey(e.name), 'squats')), dl = plan.exercises.find(e => sameKeyIn(d, normKey(e.name), 'kreuzheben'));
  const groups = [...new Set(plan.exercises.map(e => e.group).filter(Boolean))];
  if (!sq || !dl || !sq.alt || sq.alt !== dl.alt || groups.length !== 2) return; // umgebaut – nicht anfassen
  if (plan.exercises.some(e => e.group && e.alt)) return;
  sq.altVar = 'tag1'; dl.altVar = 'tag2';
  plan.exercises.forEach(e => { if (e.group) { e.alt = sq.alt; e.altVar = e.group === groups[0] ? 'tag1' : 'tag2'; } });
}
/** Supersätze der beiden Tage zu einem zusammenlegen; die Seitheben-Übungen kommen an beiden Tagen dran. */
const SS_DAYS = [['bizepscurls', 'tag1'], ['hammercurls', 'tag2'], ['trizeps am turm 1', 'tag1'], ['trizeps am turm 2', 'tag2'],
  ['seitheben', null], ['vorgebeugtes seitheben', null], ['crunches auf dem boden', 'tag1'], ['seitbeugen mit kurzhantel', 'tag2']];
function shoulderEveryDay(d) {
  const plan = d.plans.find(p => p.id === START_PLAN_ID);
  if (!plan) return;
  const members = SS_DAYS.map(([k]) => plan.exercises.find(e => sameKeyIn(d, normKey(e.name), k)));
  if (members.some(m => !m || !m.group)) return; // umgebaut – nicht anfassen
  const sq = plan.exercises.find(e => e.altVar === 'tag1' && !e.group);
  if (!sq || members.some((m, i) => SS_DAYS[i][1] && m.altVar !== SS_DAYS[i][1])) return; // Trainingstage fehlen
  const at = Math.min(...members.map(m => plan.exercises.indexOf(m)));
  const before = plan.exercises.filter((e, i) => i < at && !members.includes(e)), after = plan.exercises.filter((e, i) => i > at && !members.includes(e));
  members.forEach((m, i) => { m.group = 'A'; m.alt = SS_DAYS[i][1] ? sq.alt : null; m.altVar = SS_DAYS[i][1]; });
  plan.exercises = before.concat(members, after);
  normalizeGroups(plan); unifyGroupRest(plan.exercises);
}
/** Schlüsselvergleich während der Migration (d ist dort noch nicht als db gesetzt). */
function sameKeyIn(d, a, b) {
  const r = d.renames || {}, c = k => { const seen = new Set(); while (r[k] && !seen.has(k)) { seen.add(k); k = r[k]; } return k; };
  return c(a) === c(b);
}
/**
 * Benennt eine Übung im Standardplan um, ohne gespeicherte Trainings zu verändern:
 * Die Zuordnung alt → neu steht in d.renames, damit der Verlauf weiterläuft.
 * Ein offenes Training übernimmt den neuen Namen, solange für die Übung noch nichts eingetragen ist.
 */
function renameInStartPlan(d, oldName, newName) {
  const o = normKey(oldName), n = normKey(newName);
  d.renames = d.renames || {};
  const plan = d.plans.find(p => p.id === START_PLAN_ID);
  const e = plan && plan.exercises.find(x => normKey(x.name) === o);
  if (!e) return;
  e.name = newName;
  delete d.renames[n];
  d.renames[o] = n;
  for (const s of d.sessions) {
    if (s.status !== 'active' || s.planId !== START_PLAN_ID) continue;
    for (const ex of s.exercises)
      if (ex.key === o && !ex.skipped && ex.sets.every(x => x.r == null)) { ex.name = newName; ex.key = n; }
  }
}
const validDb = d => !!d && Array.isArray(d.plans) && Array.isArray(d.sessions);
const DATA_VERSION = 22;
/** Bringt Daten beliebiger älterer Version auf die aktuelle Version. Selbst eingetragene Trainings bleiben unverändert. */
/** upTo: nur bis zu dieser Version migrieren (für Tests einzelner Schritte). */
function migrate(input, upTo = DATA_VERSION) {
  if (!validDb(input)) throw new Error('Ungültiges Datenformat');
  const d = JSON.parse(JSON.stringify(input));
  if (!d.version || d.version < 2) {
    // Trainings: Varianten werden zu eigenständigen Übungen (Name = gewählte Variante)
    for (const s of d.sessions) {
      s.exercises = (s.exercises || []).map(ex => ({
        slotId: ex.slotId || uid(), name: ex.name || ex.variant || ex.label || 'Übung',
        key: ex.key || normKey(ex.name || ex.variant || ex.label || 'Übung'), group: ex.group || null,
        perDumbbell: !!ex.perDumbbell, guide: ex.guide ?? null, targetSets: ex.targetSets || (ex.sets || []).length,
        skipped: !!ex.skipped, sets: (ex.sets || []).map(x => ({ w: x.w ?? null, r: x.r ?? null })),
      }));
    }
    // Pläne: alter Standardplan wird ersetzt, eigene Pläne ohne Einheiten/Varianten übernommen
    const plans = [];
    for (const p of d.plans) {
      if (p.id === 'plan-ganzkoerper') continue;
      const exercises = [];
      for (const e of p.exercises || []) {
        const names = (e.variants && e.variants.length > 1) ? e.variants : [e.name];
        for (const n of names) exercises.push(mkPlanEx(n, e.sets || 3, e.guide ?? null, { perDumbbell: e.perDumbbell }));
      }
      plans.push({ id: p.id, name: p.name, exercises });
    }
    const plan = defaultPlan();
    plans.unshift(plan);
    d.plans = plans;
    if (!d.sessions.some(s => s.kind === 'baseline' && s.planId === plan.id)) d.sessions.push(baselineSession(plan));
    d.activePlanId = plan.id;
    d.version = 2;
  }
  if (d.version < 3 && 3 <= upTo) {
    // Version 3: Kurzhantelgewichte des Standardplans pro Hantel statt beide Hanteln zusammen,
    // Kreuzheben mit 3 statt 2 Sätzen. Betrifft Plan, Startwerte und vorausgefüllte, noch leere Sätze.
    const HALF = { 'bankdrücken mit kurzhanteln': [35, 17.5], 'butterfly mit kurzhanteln': [25, 12.5], 'schulterdrücken': [15, 7.5] };
    const fix = (key, w) => (HALF[key] && w === HALF[key][0]) ? HALF[key][1] : w;
    const plan = d.plans.find(p => p.id === START_PLAN_ID);
    if (plan) for (const e of plan.exercises) {
      const k = normKey(e.name);
      e.guide = fix(k, e.guide);
      if (k === 'kreuzheben' && e.sets === 2) e.sets = 3;
    }
    for (const s of d.sessions) {
      if (s.planId !== START_PLAN_ID) continue;
      if (s.kind === 'baseline') {
        for (const ex of s.exercises) { ex.guide = fix(ex.key, ex.guide); ex.sets.forEach(x => { x.w = fix(ex.key, x.w); }); }
      } else if (s.status === 'active') {
        const wasUntouched = s.prefill && isUntouched(s);
        for (const ex of s.exercises) {
          ex.guide = fix(ex.key, ex.guide);
          ex.sets.forEach(x => { if (x.r == null) x.w = fix(ex.key, x.w); });
          if (ex.key === 'kreuzheben' && ex.sets.length === 2) {
            ex.sets.push({ w: ex.sets[1].w, r: null }); ex.targetSets = 3;
          }
        }
        if (wasUntouched) s.prefill = weightSignature(s);
      }
    }
    d.version = 3;
  }
  if (d.version < 4 && 4 <= upTo) {
    // Version 4: Hackenschmidt wird im Standardplan durch Squats ersetzt; der Verlauf läuft weiter.
    renameInStartPlan(d, 'Hackenschmidt', 'Squats');
    d.version = 4;
  }
  if (d.version < 5 && 5 <= upTo) {
    // Version 5: Crunches am Kabelzug als letzte Übung in Supersatz B (2 Sätze, ohne Startgewicht).
    const NAME = 'Crunches am Kabelzug', KEY = normKey(NAME);
    const plan = d.plans.find(p => p.id === START_PLAN_ID);
    if (plan && !plan.exercises.some(e => normKey(e.name) === KEY)) {
      const pe = mkPlanEx(NAME, 2, null, { id: 'gk-13', group: plan.exercises.some(e => e.group === 'B') ? 'B' : null });
      const lastB = plan.exercises.map(e => e.group).lastIndexOf('B');
      plan.exercises.splice(lastB >= 0 ? lastB + 1 : plan.exercises.length, 0, pe);
      // auch in ein gerade offenes Training übernehmen (an derselben Stelle)
      for (const s of d.sessions) {
        if (s.status !== 'active' || s.planId !== START_PLAN_ID || s.exercises.some(e => e.key === KEY)) continue;
        const wasUntouched = s.prefill && isUntouched(s);
        const i = s.exercises.map(e => e.group).lastIndexOf('B');
        s.exercises.splice(i >= 0 ? i + 1 : s.exercises.length, 0, snapshotEx(pe));
        if (wasUntouched) s.prefill = weightSignature(s);
      }
    }
    d.version = 5;
  }
  if (d.version < 6 && 6 <= upTo) {
    // Version 6: „Rudern aufrecht“ ist Rudern im Sitzen an der Maschine – eindeutiger Name, Verlauf läuft weiter.
    renameInStartPlan(d, 'Rudern aufrecht', 'Rudern sitzend');
    d.version = 6;
  }
  if (d.version < 7 && 7 <= upTo) {
    // Version 7: vorgebeugtes Seitheben (hintere Schulter) direkt nach dem Seitheben, im selben Supersatz.
    addToStartPlan(d, mkPlanEx('Vorgebeugtes Seitheben', 2, null, { id: 'gk-14', perDumbbell: true }), 'seitheben');
    d.version = 7;
  }
  if (d.version < 8 && 8 <= upTo) {
    // Version 8: Schulterdrücken mit 2 statt 3 Sätzen (vordere Schulter entlasten).
    const plan = d.plans.find(p => p.id === START_PLAN_ID);
    const e = plan && plan.exercises.find(x => normKey(x.name) === 'schulterdrücken');
    if (e && e.sets === 3) {
      e.sets = 2;
      for (const s of d.sessions) {
        if (s.status !== 'active' || s.planId !== START_PLAN_ID) continue;
        const ex = s.exercises.find(x => x.key === 'schulterdrücken');
        if (!ex || ex.sets.length !== 3 || ex.sets[2].r != null) continue;
        const wasUntouched = s.prefill && isUntouched(s);
        ex.sets.pop(); ex.targetSets = 2;
        if (wasUntouched) s.prefill = weightSignature(s);
      }
    }
    d.version = 8;
  }
  if (d.version < 9 && 9 <= upTo) {
    // Version 9: Drücken und Ziehen abwechseln; Butterfly mit 2 statt 3 Sätzen.
    const ORDER = ['squats', 'kreuzheben', 'latziehen', 'bankdrücken mit kurzhanteln', 'rudern sitzend', 'butterfly mit kurzhanteln', 'schulterdrücken'];
    const reorder = (list, keyOf) => {
      const pos = x => ORDER.findIndex(k => sameKeyIn(d, keyOf(x), k));
      const head = list.filter(x => pos(x) >= 0).sort((a, b) => pos(a) - pos(b));
      return head.concat(list.filter(x => pos(x) < 0));
    };
    const plan = d.plans.find(p => p.id === START_PLAN_ID);
    if (plan) {
      plan.exercises = reorder(plan.exercises, e => normKey(e.name));
      const bf = plan.exercises.find(e => normKey(e.name) === 'butterfly mit kurzhanteln');
      if (bf && bf.sets === 3) bf.sets = 2;
      for (const s of d.sessions) {
        if (s.status !== 'active' || s.planId !== START_PLAN_ID) continue;
        const wasUntouched = s.prefill && isUntouched(s);
        s.exercises = reorder(s.exercises, e => e.key);
        const ex = s.exercises.find(x => x.key === 'butterfly mit kurzhanteln');
        if (bf && bf.sets === 2 && ex && ex.sets.length === 3 && ex.sets[2].r == null) { ex.sets.pop(); ex.targetSets = 2; }
        if (wasUntouched) s.prefill = weightSignature(s);
      }
    }
    d.version = 9;
  }
  if (d.version < 10 && 10 <= upTo) {
    // Version 10: Pausenzeiten je Übung (für den Pausen-Timer), im Supersatz einheitlich; Ton an.
    for (const p of d.plans) {
      p.exercises.forEach(e => { if (e.rest == null) e.rest = defaultRest(e.name); });
      unifyGroupRest(p.exercises);
    }
    d.settings = Object.assign({ sound: true }, d.settings);
    d.version = 10;
  }
  if (d.version < 11 && 11 <= upTo) {
    // Version 11: Wochenziel und Notizen je Übung
    d.settings = Object.assign({ sound: true, weeklyGoal: 3 }, d.settings);
    d.notes = d.notes || {};
    d.version = 11;
  }
  if (d.version < 12 && 12 <= upTo) {
    // Version 12: Maximalkrafttests (5RM) und Test-Rhythmus in Tagen
    d.maxTests = d.maxTests || [];
    d.settings = Object.assign({ maxTestEvery: 28 }, d.settings);
    d.version = 12;
  }
  if (d.version < 13 && 13 <= upTo) {
    // Version 13: Profil (Größe, Alter, Erfahrung, Körpertyp) und Gewichtsverlauf
    d.profile = d.profile || {};
    d.weights = d.weights || [];
    d.version = 13;
  }
  if (d.version < 14 && 14 <= upTo) {
    // Version 14: Wiederholungsvorgabe je Übung (repMin/repMax)
    for (const p of d.plans) for (const e of p.exercises) {
      if (e.repMin == null || e.repMax == null) { const [lo, hi] = defaultReps(e.name); e.repMin = e.repMin ?? lo; e.repMax = e.repMax ?? hi; }
    }
    d.version = 14;
  }
  if (d.version < 15 && 15 <= upTo) {
    // Version 15: Supersätze neu – A: Bizepscurls, Trizeps 1, Seitheben, Crunches · B: Hammercurls, Trizeps 2, vorgebeugtes Seitheben, seitliche Crunches (neu)
    addToStartPlan(d, mkPlanEx('Seitliche Crunches am Kabel', 2, 20, { id: 'gk-15' }), 'crunches am kabelzug');
    const A = ['bizepscurls', 'trizeps am turm 1', 'seitheben', 'crunches am kabelzug'];
    const B = ['hammercurls', 'trizeps am turm 2', 'vorgebeugtes seitheben', 'seitliche crunches am kabel'];
    const regroup = (list, keyOf) => {
      const pos = (x, arr) => arr.findIndex(k => sameKeyIn(d, keyOf(x), k));
      const inA = list.filter(x => pos(x, A) >= 0).sort((a, b) => pos(a, A) - pos(b, A));
      const inB = list.filter(x => pos(x, B) >= 0).sort((a, b) => pos(a, B) - pos(b, B));
      if (inA.length < 2 || inB.length < 2) return list; // Plan wurde stark umgebaut – nicht anfassen
      inA.forEach(x => { x.group = 'A'; }); inB.forEach(x => { x.group = 'B'; });
      const rest = list.filter(x => !inA.includes(x) && !inB.includes(x));
      return rest.concat(inA, inB);
    };
    const plan = d.plans.find(p => p.id === START_PLAN_ID);
    if (plan) {
      plan.exercises = regroup(plan.exercises, e => normKey(e.name));
      normalizeGroups(plan); unifyGroupRest(plan.exercises);
      for (const s of d.sessions) {
        if (s.status !== 'active' || s.planId !== START_PLAN_ID) continue;
        const wasUntouched = s.prefill && isUntouched(s);
        s.exercises = regroup(s.exercises, e => e.key);
        if (wasUntouched) s.prefill = weightSignature(s);
      }
    }
    d.version = 15;
  }
  if (d.version < 16 && 16 <= upTo) {
    // Version 16: Schulterdrücken gestrichen (linke Schulter schonen) – vordere Schulter über Bankdrücken, seitliche/hintere über Seitheben
    dropFromStartPlan(d, 'schulterdrücken');
    d.version = 16;
  }
  if (d.version < 17 && 17 <= upTo) {
    // Version 17: Squats und Kreuzheben im Wechsel (unteren Rücken entlasten)
    altInStartPlan(d, ['squats', 'kreuzheben']);
    d.version = 17;
  }
  if (d.version < 18 && 18 <= upTo) {
    // Version 18: Bauch neu – Supersatz A: Crunches auf dem Boden (mit Scheibe), Supersatz B: Seitbeugen mit Kurzhantel
    for (const [o, n] of REPLACED) replaceInStartPlan(d, o, n);
    d.version = 18;
  }
  if (d.version < 19 && 19 <= upTo) {
    // Version 19: Supersatz A am Squat-Tag, Supersatz B am Kreuzheben-Tag; Butterfly am Turm statt mit Kurzhanteln (Schulter)
    daysInStartPlan(d);
    replaceInStartPlan(d, 'butterfly mit kurzhanteln', 'Butterfly am Turm');
    d.version = 19;
  }
  if (d.version < 20 && 20 <= upTo) {
    // Version 20: ein Supersatz – Arme und Bauch wechseln mit dem Tag, Seitheben und vorgebeugtes Seitheben in jedem Training
    shoulderEveryDay(d);
    d.version = 20;
  }
  if (d.version < 21 && 21 <= upTo) {
    // Version 21: Butterfly gestrichen, dafür Schrägbankdrücken mit Kurzhanteln
    replaceInStartPlan(d, 'butterfly am turm', INCLINE, true);
    d.version = 21;
  }
  if (d.version < 22 && 22 <= upTo) {
    // Version 22: Aufwärmsatz (50 %) bei den ersten drei Übungen, Schrägbankdrücken mit 3 Sätzen
    warmupInStartPlan(d);
    d.version = 22;
  }
  if (!d.plans.some(p => p.id === d.activePlanId)) d.activePlanId = d.plans[0] ? d.plans[0].id : null;
  return d;
}

/* ---------------- Datenzugriff ---------------- */
let db = null;
const setDb = d => { db = d; };
const getDb = () => db;
/**
 * Umbenennungen (alter Schlüssel → neuer Schlüssel): Gespeicherte Trainings behalten ihren Namen,
 * beim Auswerten zählen alte und neue Namen als dieselbe Übung, damit der Verlauf weiterläuft.
 */
function canon(key) {
  const r = (db && db.renames) || {}, seen = new Set();
  let k = key;
  while (r[k] && !seen.has(k)) { seen.add(k); k = r[k]; }
  return k;
}
const sameEx = (a, b) => canon(a) === canon(b);
/** Verlauf einer Übung unter neuem Namen weiterführen. */
function renameExercise(oldName, newName) {
  const o = normKey(oldName), n = normKey(newName);
  if (!o || !n || o === n) return;
  const before = canon(o);
  db.renames = db.renames || {};
  delete db.renames[n]; // der neue Name ist (wieder) der aktuelle
  db.renames[o] = n;
  // Notiz zieht mit um
  if (db.notes && db.notes[before] && !db.notes[n]) { db.notes[n] = db.notes[before]; delete db.notes[before]; }
}
const sessionOrder = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt - b.createdAt);
const doneSessions = () => db.sessions.filter(s => s.status === 'done').sort(sessionOrder);
const isValidSet = s => s.w != null && s.r != null && s.r > 0 && !Number.isNaN(s.w);
/** Satz gemacht (Wiederholungen eingetragen) – auch ohne Gewicht, z. B. Crunches ohne Scheibe. Startet die Pause. */
const isDoneSet = s => s.r != null && s.r > 0;
/** Arbeitssatz: vollständig eingetragen und kein Aufwärmsatz. Nur Arbeitssätze zählen für Vergleich, Rekorde und Prognose. */
const isWorkSet = s => isValidSet(s) && !s.warm;
const validSets = ex => (!ex || ex.skipped) ? [] : ex.sets.filter(isWorkSet);
const bestE1 = sets => Math.max(...sets.map(e1rm));
const bestSetByE1 = sets => sets.reduce((a, b) => e1rm(b) > e1rm(a) ? b : a);

/** Alle abgeschlossenen Einträge einer Übung (über alle Pläne), chronologisch, nur mit gültigen Sätzen. */
function exerciseHistory(key) {
  const out = [];
  for (const s of doneSessions())
    for (const ex of s.exercises)
      if (sameEx(ex.key, key)) { const sets = validSets(ex); if (sets.length) out.push({ session: s, ex, sets }); }
  return out;
}
function previousEntry(key, session) {
  const h = exerciseHistory(key).filter(e => e.session.id !== session.id && sessionOrder(e.session, session) < 0);
  return h[h.length - 1] || null;
}

/**
 * Füllt beim Start eines Trainings die Gewichte (nicht die Wiederholungen) mit den Werten
 * vom letzten Training dieser Übung vor. Gibt es noch keins, wird das Orientierungsgewicht genommen.
 */
function prefillWeights(session) {
  for (const ex of session.exercises) {
    const prev = previousEntry(ex.key, session);
    const ws = prev ? prev.ex.sets.filter(isWorkSet).map(x => x.w) : [];
    let j = 0;
    ex.sets.forEach(set => {
      if (set.warm) return;
      const k = j++;
      if (set.w != null || set.r != null) return;
      const w = ws.length ? ws[Math.min(k, ws.length - 1)] : ex.guide;
      if (w != null) set.w = w;
    });
    syncWarm(ex);
  }
  session.prefill = weightSignature(session);
  return session;
}
const weightSignature = session => JSON.stringify(session.exercises.map(e => e.sets.map(x => x.w)));
/** Ein Training gilt als unberührt, solange nichts außer den vorausgefüllten Gewichten drinsteht. */
const isUntouched = s => s.status === 'active' && s.exercises.every(e => !e.skipped && e.sets.every(x => x.r == null)) &&
  (s.prefill ? weightSignature(s) === s.prefill : s.exercises.every(e => e.sets.every(x => x.w == null)));

/* ---------------- Bewertung ---------------- */
const rankSets = sets => [...sets].sort((a, b) => b.w - a.w || b.r - a.r);
function cmpPair(a, b) {
  const dw = round2(a.w - b.w), dr = a.r - b.r;
  if (dw === 0 && dr === 0) return 'same';
  if (dw >= 0 && dr >= 0) return 'up';
  if (dw <= 0 && dr <= 0) return 'down';
  return 'mixed';
}
/**
 * Satz für Satz nach Rang (bester mit bestem). Der erste unterschiedliche Satz entscheidet.
 * Gegensätzliche Entwicklung (mehr kg, weniger Wdh. oder umgekehrt) entscheidet das geschätzte 1RM;
 * unter 1 % Veränderung gilt als Stagnation. Es werden nur Sätze verglichen, die in beiden Trainings existieren.
 */
function compareSets(cur, prev) {
  const A = rankSets(cur), B = rankSets(prev), n = Math.min(A.length, B.length);
  const pairs = []; let status = 'same', decisive = -1, viaE1rm = false, e1 = null;
  for (let i = 0; i < n; i++) {
    const result = cmpPair(A[i], B[i]);
    pairs.push({ cur: A[i], prev: B[i], result });
    if (decisive < 0 && result !== 'same') { status = result; decisive = i; }
  }
  if (status === 'mixed') {
    const p = pairs[decisive], c = e1rm(p.cur), q = e1rm(p.prev), pct = (c / q - 1) * 100;
    viaE1rm = true; e1 = { cur: c, prev: q, pct };
    status = Math.abs(pct) < 1 ? 'same' : pct > 0 ? 'up' : 'down';
  }
  return { status, pairs, decisive, n, viaE1rm, e1, curCount: A.length, prevCount: B.length };
}
function diffText(a, b) {
  const dw = round2(a.w - b.w), dr = a.r - b.r;
  const kg = x => `${fmtNum(Math.abs(x))} kg`, mw = x => x > 0 ? 'mehr' : 'weniger';
  if (dw === 0 && dr === 0) return 'gleiches Gewicht, gleiche Wiederholungen';
  if (dw === 0) return `${repWord(Math.abs(dr))} ${mw(dr)} bei gleichem Gewicht`;
  if (dr === 0) return `${kg(dw)} ${mw(dw)} bei gleichen Wiederholungen`;
  if ((dw > 0) === (dr > 0)) return `${kg(dw)} und ${repWord(Math.abs(dr))} ${mw(dw)}`;
  return `${kg(dw)} ${mw(dw)}, aber ${repWord(Math.abs(dr))} ${mw(dr)}`;
}
const ORD = ['beste', 'zweitbeste', 'drittbeste', 'viertbeste', 'fünftbeste', 'sechstbeste'];
function explain(c) {
  const parts = [];
  if (c.decisive < 0) {
    parts.push(`${fmtSet(c.pairs[0].cur)} wie beim letzten Mal` + (c.n > 1 ? ` – alle ${c.n} verglichenen Sätze gleich` : ''));
  } else {
    const p = c.pairs[c.decisive];
    if (c.decisive > 0) parts.push(c.decisive === 1 ? `Bester Satz gleich (${fmtSet(c.pairs[0].cur)})` : `Die ${c.decisive} besten Sätze sind gleich`);
    const prefix = c.decisive > 0 ? `${ORD[c.decisive] ? ORD[c.decisive].charAt(0).toUpperCase() + ORD[c.decisive].slice(1) + 'r' : (c.decisive + 1) + '.-bester'} Satz: ` : '';
    parts.push(`${prefix}${fmtSet(p.cur)} statt ${fmtSet(p.prev)} – ${diffText(p.cur, p.prev)}`);
    if (c.viaE1rm) {
      parts.push(`Geschätztes Maximalgewicht ${fmtNum(round1(c.e1.cur))} statt ${fmtNum(round1(c.e1.prev))} kg (${fmtPct(c.e1.pct)}` +
        `${Math.abs(c.e1.pct) < 1 ? ', unter 1 % = Stagnation' : ''}) – über geschätztes Maximalgewicht bewertet`);
    }
  }
  if (c.curCount !== c.prevCount)
    parts.push(`Heute ${c.curCount}, zuletzt ${c.prevCount} Sätze – ${c.n === 1 ? 'verglichen wurde der beste Satz' : `verglichen wurden die ${c.n} besten`}; fehlende Sätze zählen nicht als schwächer`);
  return parts.join('. ') + '.';
}
/** Trend über mindestens drei Trainings (bis einschließlich der angegebenen Einheit). */
function trendFor(key, session) {
  const h = exerciseHistory(key).filter(e => e.session.id === session.id || sessionOrder(e.session, session) < 0);
  if (h.length < 3) return null;
  let dir = null, streak = 0;
  for (let i = h.length - 1; i > 0; i--) {
    const st = compareSets(h[i].sets, h[i - 1].sets).status;
    if (dir === null) { dir = st; streak = 1; } else if (st === dir) streak++; else break;
  }
  if (streak >= 2) {
    const word = { up: 'steigend', down: 'fallend', same: 'gleichbleibend' }[dir];
    return { dir, sessions: streak + 1, text: `seit ${streak + 1} Trainings ${word}` };
  }
  return { dir: 'mixed', sessions: h.length, text: 'kein einheitlicher Trend über die letzten 3 Trainings' };
}
function analyzeExercise(session, ex) {
  if (ex.skipped) return { status: 'skipped', text: 'Übersprungen – zählt nicht als schwächer.' };
  const cur = validSets(ex);
  if (!cur.length) return { status: 'none', text: 'Keine Werte eingetragen.' };
  const prev = previousEntry(ex.key, session);
  if (!prev) return { status: 'none', cur, text: session.kind === 'baseline' ? 'Startwerte – nach dem ersten Training gibt es einen Vergleich.' : 'Noch kein früheres Training zum Vergleichen.' };
  const c = compareSets(cur, prev.sets);
  return { ...c, cur, prev, text: explain(c), trend: session.status === 'done' ? trendFor(ex.key, session) : null };
}
/** Bewertung einer Übung im Fortschritt: letztes Training mit dieser Übung gegenüber dem vorherigen. */
function latestProgress(key) {
  const all = doneSessions().filter(s => s.exercises.some(e => sameEx(e.key, key)));
  if (!all.length) return { status: 'none', text: 'Noch keine Werte.' };
  const s = all[all.length - 1];
  const a = analyzeExercise(s, s.exercises.find(e => sameEx(e.key, key)));
  a.session = s;
  if (a.status === 'skipped') a.text = `Zuletzt übersprungen (${fmtDate(s.date)}) – zählt nicht als schwächer.`;
  return a;
}

/* ---------------- Kraftentwicklung des Plans ---------------- */
/** Durchschnittliche Veränderung des geschätzten 1RM aller Planübungen gegenüber den Startwerten (bzw. dem ersten Wert). */
function planProgress(plan) {
  const keys = new Set(plan.exercises.map(e => canon(normKey(e.name))));
  const all = doneSessions();
  const base = all.find(s => s.kind === 'baseline' && s.planId === plan.id);
  const ref = {}, cur = {}, points = [];
  for (const s of all) {
    if (base && sessionOrder(s, base) < 0) continue;
    let touched = false;
    for (const ex of s.exercises) {
      const k = canon(ex.key);
      if (!keys.has(k)) continue;
      const vs = validSets(ex);
      if (!vs.length) continue;
      const v = bestE1(vs);
      if (ref[k] == null) ref[k] = v;
      cur[k] = v; touched = true;
    }
    if (touched) {
      const ks = Object.keys(cur);
      points.push({ d: s.date, y: ks.reduce((a, k) => a + (cur[k] / ref[k] - 1) * 100, 0) / ks.length, baseline: s.kind === 'baseline' });
    }
  }
  return { points, ref, cur };
}

/* ---------------- Profil ---------------- */
const EXPERIENCE = [['lt6', 'unter 6 Monate', 0.01], ['6to12', '6–12 Monate', 0.01], ['1to3', '1–3 Jahre', 0.005], ['gt3', 'über 3 Jahre', 0.0025]];
const BODY_TYPES = [
  ['slim', 'eher schlank', 'nimmt schwer zu, lange Gliedmaßen'],
  ['athletic', 'athletisch', 'baut leicht Muskeln auf'],
  ['stocky', 'eher kräftig', 'nimmt leicht zu, breiter Körperbau'],
];
/** Höchstes realistisches Plus pro Woche für die Prognose – abhängig von der Trainingserfahrung (ohne Angabe: 1 %). */
function weeklyCap() {
  const e = db && db.profile && db.profile.experience;
  const hit = EXPERIENCE.find(([id]) => id === e);
  return hit ? hit[2] : MAX_WEEKLY;
}
/** Alter heute: Angabe plus seitdem vergangene volle Jahre. */
function currentAge(p, refISO = todayISO()) {
  if (!p || !p.age) return null;
  if (!p.ageSetAt) return p.age;
  return p.age + Math.floor((dayNum(refISO) - dayNum(p.ageSetAt)) / 365.25);
}
const latestWeight = () => { const w = ((db && db.weights) || []).slice().sort((a, b) => a.date < b.date ? -1 : 1); return w[w.length - 1] || null; };
/** Gewicht für ein Datum eintragen (gleicher Tag wird ersetzt). */
function logWeight(date, kg) {
  db.weights = (db.weights || []).filter(x => x.date !== date);
  if (kg != null && !Number.isNaN(kg)) db.weights.push({ date, kg });
  db.weights.sort((a, b) => a.date < b.date ? -1 : 1);
}
const bmi = (cm, kg) => cm && kg ? round1(kg / ((cm / 100) ** 2)) : null;
/** Gewichtstrend der letzten ~5 Wochen in kg pro Woche (ab 2 Einträgen mit mind. 7 Tagen Abstand). */
function weightTrend(refISO = todayISO()) {
  const w = ((db && db.weights) || []).filter(x => dayNum(refISO) - dayNum(x.date) <= 35).sort((a, b) => a.date < b.date ? -1 : 1);
  if (w.length < 2) return null;
  const span = dayNum(w[w.length - 1].date) - dayNum(w[0].date);
  if (span < 7) return null;
  const perWeek = round1((w[w.length - 1].kg - w[0].kg) / span * 7 * 10) / 10;
  return { perWeek, dir: perWeek <= -0.1 ? 'down' : perWeek >= 0.1 ? 'up' : 'flat', from: w[0], to: w[w.length - 1] };
}
/** Hinweise des Coachs aus dem Profil. */
function profileHints() {
  const p = (db && db.profile) || {}, out = [], wt = weightTrend(), lw = latestWeight();
  const exp = EXPERIENCE.find(([id]) => id === p.experience);
  if (exp) out.push({ kind: 'exp', text: exp[0] === 'lt6' || exp[0] === '6to12'
    ? `Trainingserfahrung ${exp[1]}: Jetzt geht es am schnellsten – bis etwa +1 % pro Woche sind realistisch.`
    : `Trainingserfahrung ${exp[1]}: Fortschritt kommt langsamer – etwa +${String(exp[2] * 100).replace('.', ',')} % pro Woche sind schon gut.` });
  if (wt && wt.dir === 'down') out.push({ kind: 'weight', text: `Dein Gewicht sinkt (${String(wt.perWeek).replace('.', ',')} kg/Woche). In dieser Phase ist Kraft halten schon ein Erfolg – Stagnation ist normal.` });
  if (wt && wt.dir === 'up') out.push({ kind: 'weight', text: `Dein Gewicht steigt (+${String(wt.perWeek).replace('.', ',')} kg/Woche). Gute Phase für Kraftzuwächse – achte auf genug Eiweiß.` });
  if (p.bodyType === 'slim') out.push({ kind: 'body', text: 'Eher schlank: Ausreichend essen ist für Muskelaufbau oft der Schlüssel – ein leichter Kalorienüberschuss hilft.' });
  if (p.bodyType === 'stocky') out.push({ kind: 'body', text: 'Eher kräftig: Gute Voraussetzungen für Kraft – Ernährung im Blick behalten, wenn du Fett verlieren willst.' });
  const b = bmi(p.height, lw && lw.kg);
  return { hints: out, bmi: b, weight: lw, trend: wt, age: currentAge(p), empty: !p.height && !p.age && !lw && !p.experience && !p.bodyType };
}

/* ---------------- Prognose ---------------- */
const MAX_WEEKLY = 0.01;   // höchstens +1 % pro Woche zu Beginn …
const TAU_WEEKS = 12;      // … und mit der Zeit abflachend (Zeitkonstante 12 Wochen)
/** Wirksame Wochen bis „days“: wächst anfangs fast linear und flacht dann ab. */
const effWeeks = days => TAU_WEEKS * (1 - Math.exp(-days / 7 / TAU_WEEKS));
/**
 * Prognose: lineare Regression über das geschätzte 1RM der letzten bis zu 8 Trainings (x = Datum).
 * Die Steigung wird auf +1 % pro Woche gedeckelt und flacht über die Zeit ab; kein Anstieg = keine sinkende Prognose.
 */
function forecastFor(key, days, perDumbbell) {
  const h = exerciseHistory(key).slice(-8);
  if (h.length < 3) return { status: 'few', n: h.length, text: 'Für eine Prognose brauche ich mindestens 3 Trainings.' };
  const pts = h.map(e => ({ x: dayNum(e.session.date), y: bestE1(e.sets), d: e.session.date }));
  const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
  if (sxx === 0) return { status: 'few', n: h.length, text: 'Für eine Prognose brauche ich Trainings an mindestens zwei verschiedenen Tagen.' };
  const slope = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx; // kg 1RM pro Tag
  const last = h[h.length - 1], ref = bestSetByE1(last.sets), e0 = e1rm(ref);
  const cap = e0 * weeklyCap() / 7;
  const used = slope <= 0 ? 0 : Math.min(slope, cap);
  const eF = e0 + used * 7 * effWeeks(days);
  const step = perDumbbell ? 1 : 2.5;
  let w = ref.w;
  if (used > 0) w = Math.max(ref.w, Math.round((eF / (1 + ref.r / 30)) / step) * step);
  const status = used > 0 ? 'up' : 'flat';
  const weeklyPct = slope * 7 / e0 * 100;
  return { status, n: h.length, slope, used, cap: weeklyCap(), capped: slope > cap, weeklyPct, usedWeeklyPct: used * 7 / e0 * 100,
    e0, eF, at: d => e0 + used * 7 * effWeeks(d), pct: (eF / e0 - 1) * 100, w, r: ref.r, today: ref, lastDate: last.session.date, points: pts };
}
function forecastText(name, f, days) {
  if (f.status === 'few') return f.text;
  const when = days <= 31 ? 'in 1 Monat' : `in ${Math.round(days / 30.4)} Monaten`;
  if (f.status === 'flat') return `${name}: aktuell kein Anstieg – ${when} voraussichtlich weiter ca. ${fmtSet(f.today)}`;
  return `${name}: ${when} ca. ${fmtNum(f.w)} kg × ${f.r} (heute ${fmtSet(f.today)})`;
}
function planForecast(plan, days) {
  const prog = planProgress(plan);
  const per = plan.exercises.map(e => ({ e, key: canon(normKey(e.name)), f: forecastFor(normKey(e.name), days, e.perDumbbell) }));
  const withF = per.filter(x => x.f.status !== 'few');
  const pct = withF.length ? withF.reduce((a, x) => a + x.f.pct, 0) / withF.length : null;
  // Endwert der gestrichelten Linie: Veränderung gegenüber Startwerten nach Ablauf des Zeitraums
  const ks = Object.keys(prog.cur);
  let endY = null;
  if (ks.length) {
    endY = ks.reduce((a, k) => {
      const x = per.find(p => p.key === k);
      const factor = x && x.f.status !== 'few' ? 1 + x.f.pct / 100 : 1;
      return a + (prog.cur[k] * factor / prog.ref[k] - 1) * 100;
    }, 0) / ks.length;
  }
  // Verlauf der Prognose (gleiche Abflachung für alle Übungen): Wert nach t Tagen
  const y0 = prog.points.length ? prog.points[prog.points.length - 1].y : 0;
  const at = t => endY == null ? null : y0 + (endY - y0) * (days ? effWeeks(t) / effWeeks(days) : 0);
  return { per, pct, count: withF.length, prog, endY, at };
}

/* ---------------- Rekorde, Statistik, Kurztexte ---------------- */
/**
 * Persönliche Rekorde einer Übung in diesem Training gegenüber allen früheren Einträgen:
 * höchstes Gewicht, meiste Wiederholungen bei einem schon bekannten Gewicht, sonst bestes geschätztes 1RM.
 */
function recordsFor(session, ex) {
  const cur = validSets(ex);
  if (!cur.length) return [];
  const before = exerciseHistory(ex.key).filter(e => e.session.id !== session.id && sessionOrder(e.session, session) < 0);
  if (!before.length) return [];
  const old = before.flatMap(e => e.sets), out = [];
  const maxW = Math.max(...cur.map(x => x.w)), oldMaxW = Math.max(...old.map(x => x.w));
  if (maxW > oldMaxW) {
    const r = Math.max(...cur.filter(x => x.w === maxW).map(x => x.r));
    out.push({ type: 'weight', text: `Höchstes Gewicht: ${fmtNum(maxW)} kg × ${r} (vorher ${fmtNum(oldMaxW)} kg)` });
  }
  for (const w of [...new Set(cur.map(x => x.w))].sort((a, b) => b - a)) {
    const oldAt = old.filter(x => x.w === w);
    if (!oldAt.length) continue;
    const r = Math.max(...cur.filter(x => x.w === w).map(x => x.r)), pr = Math.max(...oldAt.map(x => x.r));
    if (r > pr) { out.push({ type: 'reps', text: `Meiste Wdh. bei ${fmtNum(w)} kg: ${r} (vorher ${pr})` }); break; }
  }
  const e = bestE1(cur), oe = Math.max(...old.map(e1rm));
  if (!out.length && e > oe + 1e-9) out.push({ type: '1rm', text: `Bestes geschätztes Maximalgewicht: ${fmtNum(round1(e))} kg` });
  return out;
}
/** Kennzahlen eines Trainings: Arbeitssätze, bewegtes Gewicht (Kurzhanteln × 2) und Dauer in Minuten. */
function sessionStats(s, now = Date.now()) {
  let sets = 0, volume = 0;
  for (const ex of s.exercises) for (const x of validSets(ex)) { sets++; volume += x.w * x.r * (ex.perDumbbell ? 2 : 1); }
  const end = s.finishedAt || now;
  const minutes = s.startedAt && end >= s.startedAt && end - s.startedAt < 5 * 3600e3 ? (end - s.startedAt) / 60000 : null;
  return { sets, volume: Math.round(volume), minutes };
}
/** Sehr kurze Beschreibung der Veränderung für kompakte Listen, z. B. „+2 Wdh. bei 45 kg“. */
function shortDelta(a) {
  if (a.status === 'skipped') return 'zuletzt übersprungen';
  if (!a.prev) return a.cur ? (a.session && a.session.kind === 'baseline' ? 'Startwerte' : 'erstes Training') : 'noch keine Werte';
  if (a.decisive < 0) return `gleich · ${fmtSet(a.pairs[0].cur)}`;
  const p = a.pairs[a.decisive], dw = round2(p.cur.w - p.prev.w), dr = p.cur.r - p.prev.r;
  const sg = x => (x > 0 ? '+' : '−') + fmtNum(Math.abs(x));
  if (a.viaE1rm) return `1RM ${fmtPct(a.e1.pct)} · ${fmtSet(p.cur)}`;
  if (dw === 0) return `${sg(dr)} Wdh. bei ${fmtNum(p.cur.w)} kg`;
  if (dr === 0) return `${sg(dw)} kg bei ${p.cur.r} Wdh.`;
  return `${sg(dw)} kg, ${sg(dr)} Wdh.`;
}
/** Abgeschlossene Trainings in der Kalenderwoche (Mo–So) des Datums. Die Startwerte zählen mit – sie stammen aus einem echten Training. */
function weekCount(refISO = todayISO()) {
  const [y, m, d] = refISO.split('-').map(Number);
  const mon = addDaysISO(refISO, -((new Date(y, m - 1, d).getDay() + 6) % 7)), sun = addDaysISO(mon, 6);
  return db.sessions.filter(s => s.status === 'done' && s.date >= mon && s.date <= sun).length;
}
/** Notiz je Übung (z. B. Maschineneinstellung) – hängt am Namen, folgt Umbenennungen. */
const noteFor = key => ((db && db.notes) || {})[canon(key)] || '';
function setNote(key, text) {
  db.notes = db.notes || {};
  const t = String(text || '').trim();
  if (t) db.notes[canon(key)] = t; else delete db.notes[canon(key)];
}

/* ---------------- Check-in nach dem Training (Gefühl & Pump) ---------------- */
/** Muskeln, die in diesem Training deutlich gearbeitet haben (Haupt- oder deutlich beteiligt). */
function musclesInSession(session) {
  const set = new Set();
  for (const ex of session.exercises) {
    if (!validSets(ex).length) continue;
    const m = musclesOf(ex.name) || {};
    for (const [id, f] of Object.entries(m)) if (f >= 0.5) set.add(id);
  }
  return [...set];
}
/** Check-ins der letzten n abgeschlossenen Trainings (nur beantwortete). */
function recentCheckins(n = 8) {
  return doneSessions().filter(s => s.kind !== 'baseline' && s.checkin && !s.checkin.skipped).slice(-n);
}
/**
 * Pump-Auswertung: wie oft wurde ein Muskel als „Pump“ genannt (bezogen auf Trainings, in denen er trainiert wurde)?
 * low – im Plan stark trainiert, aber in höchstens 20 % der Check-ins Pump (ab 4 Check-ins)
 */
function pumpStats(plan, n = 8) {
  const ci = recentCheckins(n).filter(s => (s.checkin.pump || []).length);
  const count = {}, trained = {};
  for (const s of ci) {
    for (const m of s.checkin.pump) count[m] = (count[m] || 0) + 1;
    for (const m of musclesInSession(s)) trained[m] = (trained[m] || 0) + 1;
  }
  const total = ci.length;
  const rate = id => total ? (count[id] || 0) / total : 0;
  const top = Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 4);
  const load = plan ? planMuscleLoad(plan).load : {};
  const low = total >= 4 ? MUSCLES.map(([id]) => id).filter(id => muscleLevel(load[id]) === 3 && rate(id) <= 0.2) : [];
  return { total, count, trained, rate, top, low };
}
/** Gesamtgefühl: mindestens 2 der letzten 3 Check-ins „schlecht“. */
function checkinTrend() {
  const f = recentCheckins(3).map(s => s.checkin.feel).filter(Boolean);
  return { bad: f.filter(x => x === 'bad').length >= 2, feels: f };
}
/** Tipps, wenn ein Muskel trotz viel Training kaum Pump bekommt. */
const PUMP_TIPS = {
  upperback: 'Beim Rudern die Schulterblätter bewusst zusammenziehen und kurz halten.',
  lats: 'Beim Latziehen die Ellbogen Richtung Hüfte ziehen, nicht mit den Armen „reißen“.',
  chest: 'Beim Drücken die Schulterblätter nach hinten-unten ziehen, langsam ablassen.',
  shoulders: 'Seitheben mit leichterem Gewicht, ohne Schwung, kurz oben halten.',
  reardelts: 'Vorgebeugtes Seitheben leichter, Arme weit nach außen statt nach hinten.',
  glutes: 'Bei Squats tiefer gehen und oben das Gesäß bewusst anspannen.',
  quads: 'Squats langsamer ablassen (3 Sekunden), Knie bewusst nach vorne lassen.',
  hamstrings: 'Beim Kreuzheben die Hüfte weit nach hinten schieben, Dehnung spüren.',
  biceps: 'Curls ohne Schwung, unten ganz strecken, oben kurz anspannen.',
  triceps: 'Am Turm unten die Arme ganz durchstrecken und kurz halten.',
  abs: 'Crunches langsam, Wirbel für Wirbel einrollen, ausatmen.',
};
const pumpTip = id => PUMP_TIPS[id] || 'Etwas leichter und langsamer arbeiten, den Muskel bewusst anspannen.';
const muscleName = id => (MUSCLES.find(([m]) => m === id) || [id, id])[1];

/* ---- Check-in: Zwicken, Schlaf, Uhrzeit, Essen ---- */
/** Gelenke/Bereiche für „Hat etwas gezwickt?“ und welche Übungen sie besonders belasten. */
const PAIN_AREAS = [
  ['shoulder', 'Schulter', /bankdrücken|bench|brustpresse|schulterdrücken|overhead|military|arnold|butterfly|fly|seitheben|dips|latziehen|klimmz/],
  ['elbow', 'Ellbogen', /trizeps|push.?down|french|skull|curl|hammer|latziehen|klimmz|dips/],
  ['wrist', 'Handgelenk', /curl|hammer|bankdrücken|bench|schulterdrücken|front/],
  ['neck', 'Nacken', /kreuzheben|deadlift|schulterdrücken|seitheben|shrug|rudern aufrecht/],
  ['lowback', 'unterer Rücken', /kreuzheben|deadlift|squat|kniebeuge|rudern|row|hyperextension/],
  ['hip', 'Hüfte', /squat|kniebeuge|kreuzheben|deadlift|ausfallschritt|lunge|split|beinpresse/],
  ['knee', 'Knie', /squat|kniebeuge|hackenschmidt|beinpresse|ausfallschritt|lunge|split|beinstrecker/],
];
const painName = id => (PAIN_AREAS.find(([a]) => a === id) || [id, id])[1];
/** Übungen eines Plans, die einen Bereich besonders belasten. */
function painExercises(plan, area) {
  const hit = PAIN_AREAS.find(([a]) => a === area);
  return hit ? plan.exercises.filter(e => hit[2].test(normKey(e.name))) : [];
}
/** Zwicken der letzten 6 Check-ins: je Bereich Anzahl und letztes Datum; „repeat“ ab 2× in den letzten 4. */
function painReport(plan) {
  const ci = recentCheckins(6), last4 = new Set(recentCheckins(4).map(s => s.id)), out = {};
  for (const s of ci) for (const a of (s.checkin.pain || [])) {
    const o = out[a] || (out[a] = { area: a, name: painName(a), n: 0, n4: 0, last: s.date });
    o.n++; if (last4.has(s.id)) o.n4++; o.last = s.date;
  }
  return Object.values(out).map(o => ({ ...o, repeat: o.n4 >= 2, exercises: plan ? painExercises(plan, o.area).map(e => e.name) : [] }))
    .sort((a, b) => (b.last > a.last) - (b.last < a.last) || b.n - a.n);
}
/** Uhrzeit aus der Startzeit: morgens bis 11 Uhr, mittags bis 16 Uhr, sonst abends. */
function timeOfDay(ts) {
  if (!ts) return null;
  const h = new Date(ts).getHours();
  return h < 11 ? 'morning' : h < 16 ? 'noon' : 'evening';
}
/** Leistung eines Trainings: Mittel der Ampeln aller verglichenen Übungen (stärker +1, gleich 0, schwächer −1). */
function sessionScore(s) {
  const st = s.exercises.map(ex => analyzeExercise(s, ex).status).filter(x => ['up', 'same', 'down'].includes(x));
  if (!st.length) return null;
  return st.reduce((a, x) => a + (x === 'up' ? 1 : x === 'down' ? -1 : 0), 0) / st.length;
}
/**
 * Muster: vergleicht die Leistung nach Schlaf, Uhrzeit und Essen.
 * Eine Aussage gibt es erst, wenn jede verglichene Gruppe mind. 2 Trainings hat und der Unterschied deutlich ist (≥ 0,3).
 */
const CONTEXT = {
  sleep: { good: 'gutem Schlaf', ok: 'mittlerem Schlaf', bad: 'schlechtem Schlaf' },
  time: { morning: 'morgens', noon: 'mittags', evening: 'abends' },
  ate: { yes: 'mit Essen vorher', no: 'ohne Essen vorher' },
};
function contextPatterns(n = 20) {
  const ci = recentCheckins(n).map(s => ({ s, sc: sessionScore(s) })).filter(x => x.sc != null);
  const out = [];
  for (const dim of ['sleep', 'time', 'ate']) {
    const groups = {};
    for (const { s, sc } of ci) {
      let v = s.checkin[dim]; if (dim === 'ate' && v != null) v = v ? 'yes' : 'no';
      if (!v) continue; (groups[v] = groups[v] || []).push(sc);
    }
    const avg = Object.entries(groups).filter(([, a]) => a.length >= 2).map(([k, a]) => [k, a.reduce((x, y) => x + y, 0) / a.length, a.length]);
    if (avg.length < 2) continue;
    avg.sort((a, b) => b[1] - a[1]);
    const [best, worst] = [avg[0], avg[avg.length - 1]];
    if (best[1] - worst[1] >= 0.3) out.push({ dim, best: best[0], worst: worst[0], diff: best[1] - worst[1], n: avg.reduce((a, x) => a + x[2], 0) });
  }
  return { checkins: ci.length, patterns: out };
}
function patternText(p) {
  const L = CONTEXT[p.dim];
  if (p.dim === 'sleep') return `Nach ${L[p.best]} trainierst du deutlich besser als nach ${L[p.worst]}.`;
  if (p.dim === 'time') return `${L[p.best].charAt(0).toUpperCase() + L[p.best].slice(1)} bist du im Schnitt stärker als ${L[p.worst]}.`;
  return p.best === 'yes' ? 'Mit Essen vorher schneidest du besser ab als ohne.' : 'Ohne Essen vorher schneidest du sogar besser ab als mit.';
}

/* ---------------- Maximalkraft (5RM-Test) ---------------- */
/** Grundübungen, die sich für einen 5RM-Test eignen (Kategorie: 0 Kniebeuge, 1 Drücken, 2 Kreuzheben, 3 Latziehen, 4 Schulterdrücken, 5 Rudern). */
const MAX_CATEGORIES = [
  [/squat|kniebeuge|hackenschmidt|beinpresse/, 0], [/bankdrücken|bench|brustpresse|dips/, 1], [/kreuzheben|deadlift/, 2],
  [/latziehen|latzug|klimmz/, 3], [/schulterdrücken|overhead|military|schulterpresse|arnold/, 4], [/rudern|row/, 5],
];
const maxCategory = name => { const n = normKey(name); const hit = MAX_CATEGORIES.find(([re]) => re.test(n)); return hit ? hit[1] : -1; };
const MAX_REPS = 5;
/** Pause nach der letzten Versuchsreihe einer Übung: vor Kreuzheben direkt nach Kniebeugen länger erholen. */
const maxRestBefore = (prevName, nextName) => maxCategory(prevName) === 0 && maxCategory(nextName) === 2 ? 300 : 180;
const roundStep = (w, step, dir = 0) => (dir < 0 ? Math.floor(w / step) : dir > 0 ? Math.ceil(w / step) : Math.round(w / step)) * step;
/** Aktuelle Schätzung des Maximalgewichts (1RM): jüngster Wert aus Training oder Test. */
function currentE1(key) {
  const h = exerciseHistory(key);
  const fromTraining = h.length ? { e1: bestE1(h[h.length - 1].sets), date: h[h.length - 1].session.date } : null;
  const t = maxTestHistory(key);
  const fromTest = t.length ? { e1: t[t.length - 1].result.e1, date: t[t.length - 1].date } : null;
  if (fromTraining && fromTest) return fromTest.date >= fromTraining.date ? fromTest : fromTraining;
  return fromTraining || fromTest;
}
/** Testplan einer Übung: erwartetes 5RM, Startgewicht und Aufwärmsätze (50 % × 8, 70 % × 5, 85 % × 2). */
function maxTestPlan(key, perDumbbell) {
  const step = perDumbbell ? 1 : 2.5, cur = currentE1(key);
  if (!cur) return { step, expected: null, start: null, warmups: [] };
  const expected = cur.e1 / (1 + MAX_REPS / 30);           // Epley rückwärts: 5RM ≈ 86 % des 1RM
  const start = Math.max(step, roundStep(expected * 0.95, step, -1));
  const warmups = [];
  for (const [f, r] of [[0.5, 8], [0.7, 5], [0.85, 2]]) {
    const w = Math.max(step, roundStep(start * f, step));
    if (!warmups.length || w > warmups[warmups.length - 1].w) warmups.push({ w, r });
  }
  return { step, expected, start, warmups: warmups.filter(x => x.w < start) };
}
/**
 * Auswertung der Versuche: Ergebnis (schwerster Versuch mit mind. 5 Wdh.), geschätztes 1RM und Vorschlag für den nächsten Versuch.
 * Nach einem Versuch mit weniger als 5 Wdh. oder nach 5 Versuchen ist der Test für die Übung beendet.
 */
function maxTestState(ex) {
  const step = ex.perDumbbell ? 1 : 2.5;
  const att = (ex.attempts || []).filter(a => isValidSet(a));
  const ok = att.filter(a => a.r >= MAX_REPS);
  const best5 = ok.length ? ok.reduce((a, b) => b.w > a.w ? b : a) : null;
  const e1 = att.length ? Math.max(...att.filter(a => a.r <= 12).map(e1rm).concat([0])) : 0;
  const result = att.length ? { w5: best5 ? best5.w : null, e1: round1(e1) || null } : null;
  const last = att[att.length - 1];
  let done = false, next = null, msg = '';
  if (!last) msg = 'Starte mit dem vorgeschlagenen Gewicht.';
  else if (last.r < MAX_REPS) { done = true; msg = best5 ? `Fertig: ${fmtNum(best5.w)} kg × 5 war dein bester sauberer Versuch.` : `Fertig: ${fmtSet(last)} – daraus geschätzt.`; }
  else if (att.length >= 5) { done = true; msg = 'Fertig: Nach 5 Versuchen ist Schluss – mehr ermüdet nur.'; }
  else {
    // Bei deutlich mehr als 5 Wdh. direkt auf das geschätzte 5RM springen, sonst ca. +5 %
    const target = last.r >= 8 ? e1rm(last) / (1 + MAX_REPS / 30) : last.w * 1.05;
    next = Math.max(last.w + step, roundStep(target, step, -1));
    msg = last.r >= 8 ? `${last.r} Wiederholungen – da geht deutlich mehr. Nächster Versuch: ${fmtNum(next)} kg.` : `Sauber geschafft! Nächster Versuch: ${fmtNum(next)} kg.`;
  }
  return { result, done, next, msg, attempts: att.length };
}
/** Test in der Reihenfolge des Trainingsplans – vertraut und vergleichbar mit den Trainingswerten. */
/** Übungen für den Test: je Kategorie nur die erste im Plan (z. B. Bankdrücken, nicht zusätzlich Schrägbankdrücken). */
function maxExercises(plan) {
  const seen = new Set();
  return plan.exercises.filter(e => { const c = maxCategory(e.name); if (c < 0 || seen.has(c)) return false; seen.add(c); return true; });
}
function newMaxTest(plan, date) {
  const exs = maxExercises(plan);
  return { id: uid(), planId: plan.id, date: date || todayISO(), createdAt: Date.now(), status: 'active',
    exercises: exs.map(e => ({ name: e.name, key: normKey(e.name), perDumbbell: !!e.perDumbbell, attempts: [], warmDone: [], skipped: false })) };
}
/** Abgeschlossene Testergebnisse einer Übung, chronologisch. */
function maxTestHistory(key) {
  const out = [];
  for (const t of ((db && db.maxTests) || []).filter(t => t.status === 'done').sort(sessionOrder))
    for (const ex of t.exercises) if (!ex.skipped && sameEx(ex.key, key)) {
      const st = maxTestState(ex);
      if (st.result && st.result.e1) out.push({ date: t.date, testId: t.id, result: st.result, name: ex.name });
    }
  return out;
}
/** Fälligkeit des nächsten Tests (Standard alle 28 Tage). */
function maxTestDue(refISO = todayISO()) {
  const every = (db.settings && db.settings.maxTestEvery) || 28;
  const done = ((db && db.maxTests) || []).filter(t => t.status === 'done').sort(sessionOrder);
  if (!done.length) return { last: null, days: null, due: true, inDays: 0, every };
  const last = done[done.length - 1].date, days = dayNum(refISO) - dayNum(last);
  return { last, days, due: days >= every, inDays: Math.max(0, every - days), every };
}

/* ---------------- Coach ---------------- */
/** Alternativen je Übung (Stichwort im Namen → Vorschläge mit kurzem Grund). Erste passende Regel gilt. */
const ALTERNATIVES = [
  // [Muster, [[Alternative, Grund, Kurzhantel?], …]] – spezielle Muster zuerst
  [/vorgebeugt|reverse|face ?pull|hintere schulter/, [['Reverse Butterfly an der Maschine', 'stabil, leicht zu steigern', false], ['Face Pulls am Kabel', 'hintere Schulter plus oberer Rücken', false]]],
  [/beinbeuger|leg ?curl/, [['Rumänisches Kreuzheben', 'Oberschenkel hinten in der Dehnung', false], ['Beinbeuger sitzend', 'anderer Winkel, mehr Dehnung', false]]],
  [/beinstrecker|leg ?extension/, [['Bulgarische Split Squats', 'freie Übung für die Oberschenkel', true], ['Beinpresse', 'mehr Gesamtlast', false]]],
  [/beinpresse/, [['Squats', 'freie Grundübung', false], ['Hackenschmidt', 'geführt, viel Last auf die Oberschenkel', false]]],
  [/squat|kniebeuge|hackenschmidt/, [['Beinpresse', 'gleiche Muskeln, entlastet den unteren Rücken', false], ['Bulgarische Split Squats', 'einbeinig, gleicht Seitenunterschiede aus', true], ['Goblet Squats', 'aufrechter Oberkörper, gut für saubere Technik', true]]],
  [/kreuzheben|deadlift/, [['Rumänisches Kreuzheben', 'mehr Fokus auf Oberschenkel hinten', false], ['Hip Thrust', 'starkes Gesäß, schont den Rücken', false], ['Trap-Bar-Kreuzheben', 'aufrechter, rückenfreundlicher', false]]],
  [/latziehen|latzug|klimmz/, [['Latziehen eng (neutraler Griff)', 'anderer Winkel, oft mehr Gewicht möglich', false], ['Klimmzüge (assistiert)', 'freie Bewegung, viel Rumpfarbeit', false], ['Überzüge am Kabel', 'isoliert den breiten Rücken', false]]],
  [/bankdrücken|bench|brustpresse/, [['Schrägbankdrücken mit Kurzhanteln', 'betont die obere Brust', true], ['Brustpresse an der Maschine', 'sicher bis ans Limit', false], ['Langhantel-Bankdrücken', 'mehr Gewicht, feinere Steigerung', false]]],
  [/rudern|row/, [['Einarmiges Kurzhantelrudern', 'mehr Bewegungsweg, jede Seite einzeln', true], ['Brustgestütztes Rudern', 'kein Schwung, sauberer Reiz', false], ['Kabelrudern mit breitem Griff', 'mehr oberer Rücken und hintere Schulter', false]]],
  [/butterfly|fly|fliegende|cross/, [['Kabel-Crossover', 'gleichmäßige Spannung über den ganzen Weg', false], ['Butterfly-Maschine', 'stabil, leicht zu steigern', false], ['Fliegende auf der Schrägbank', 'betont die obere Brust', true]]],
  [/schulterdrücken|overhead|military/, [['Arnold Press', 'mehr Bewegungsweg, auch seitliche Schulter', true], ['Schulterpresse an der Maschine', 'sicher bis ans Limit', false], ['Landmine Press', 'schonender Winkel für die Schulter', false]]],
  [/seitheben|lateral/, [['Kabel-Seitheben', 'Spannung auch unten in der Bewegung', false], ['Seitheben an der Maschine', 'kein Schwung möglich', false], ['Seitheben liegend auf der Schrägbank', 'betont den oberen Teil der Bewegung', true]]],
  [/hammer/, [['Hammercurls am Kabel mit Seil', 'gleichmäßige Spannung', false], ['Cross-Body-Curls', 'anderer Winkel für den Oberarmmuskel', true]]],
  [/trizeps|triceps|push.?down|french|skull/, [['Überkopf-Trizepsdrücken am Kabel', 'dehnt den langen Trizepskopf', false], ['French Press mit SZ-Stange', 'viel Gewicht möglich', false], ['Dips', 'Grundübung mit Körpergewicht', false]]],
  [/curl|bizeps/, [['Schrägbank-Curls', 'mehr Dehnung im Bizeps', true], ['Kabel-Curls', 'Spannung über den ganzen Weg', false], ['SZ-Curls an der Scott-Bank', 'kein Schwung, isoliert', false]]],
  [/seitlich|seitbeug|side ?bend|holzhack|woodchop|oblique/, [['Holzhacker am Kabel', 'Rotation, ganzer seitlicher Bauch', false], ['Seitbeugen mit Kurzhantel', 'einfach, gut zu steigern', true], ['Pallof Press', 'Anti-Rotation, schont den Rücken', false]]],
  [/crunch|bauch|beinheben/, [['Beinheben liegend', 'unterer Bauch, ohne Griffkraft', false], ['Ab-Roller', 'sehr intensiv für den ganzen Rumpf', false], ['Crunch-Maschine', 'leicht zu steigern', false]]],
];
function alternativesFor(name) {
  const n = normKey(name);
  const hit = ALTERNATIVES.find(([re]) => re.test(n));
  return hit ? hit[1].filter(([alt]) => normKey(alt) !== n).map(([alt, why, pd]) => ({ name: alt, why, perDumbbell: !!pd })) : [];
}
/** Tipps, bevor man eine Übung tauscht. */
/* ---- Gefühl je Übung (gut, okay, schlecht) ---- */
const FEELS = ['good', 'ok', 'bad'];
/** Bewertungen der letzten n Trainings einer Übung (neueste zuletzt; ohne Bewertung = null). */
function recentFeels(key, n = 3) { return exerciseHistory(key).slice(-n).map(e => e.ex.feel || null); }
/**
 * Auswertung des Gefühls:
 *  ready – zweimal in Folge „gut“: Zeit für mehr Gewicht (bzw. mehr Wiederholungen, wenn noch unter 10)
 *  bad   – mindestens 2 der letzten 3 Trainings „schlecht“
 */
function feelHint(key) {
  const h = exerciseHistory(key), f = h.slice(-3).map(e => e.ex.feel || null);
  if (f.filter(x => x === 'bad').length >= 2) return { type: 'bad', feels: f };
  const last2 = h.slice(-2);
  if (last2.length === 2 && last2.every(e => e.ex.feel === 'good')) {
    const minR = Math.min(...last2[1].sets.map(x => x.r));
    return { type: 'ready', feels: f, more: minR >= 10 ? 'weight' : 'reps' };
  }
  return null;
}
/** Tagesform: viele „schlecht“-Bewertungen in einem Training deuten eher auf Schlaf/Stress als auf die Übungen. */
function dayFeel(session) {
  const rated = session.exercises.filter(e => !e.skipped && e.feel);
  const bad = rated.filter(e => e.feel === 'bad').length;
  return { rated: rated.length, bad, tough: rated.length >= 3 && bad / rated.length >= 0.5 };
}
function coachTips(state, feel) {
  if (state === 'stagnant' && feel === 'good')
    return ['Fühlt sich gut an – der Reiz ist vermutlich zu sanft: eine Gewichtsstufe höher', 'Die letzten Wiederholungen bewusst bis kurz vor Muskelversagen ausreizen', 'Wenn es trotzdem hängt: eine Alternative unten ausprobieren'];
  if (state === 'stagnant' && feel === 'bad') state = 'down'; // fühlt sich schlecht an: zuerst Erholung
  return state === 'down'
    ? ['Erholung prüfen: Schlaf, Essen und genug Pause zwischen den Trainings', 'Eine leichtere Woche einlegen (ca. 10 % weniger Gewicht), dann wieder steigern', 'Pausen zwischen den Sätzen verlängern (2–3 Minuten bei Grundübungen)']
    : ['Gewicht eine Stufe runter und die Wiederholungen bis 15 hochziehen', 'Pause zwischen den Sätzen verlängern', 'Technik prüfen: langsam ablassen, voller Bewegungsweg'];
}
/**
 * Verlauf einer Übung einschätzen:
 *  up       – zuletzt verbessert
 *  ok       – normale Schwankung
 *  stagnant – seit mind. 4 Trainings (und 10 Tagen) keine Verbesserung
 *  down     – über mehrere Trainings schwächer (2 von 3 Vergleichen ohne Verbesserung, oder 2× in Folge > 5 % unter dem Bestwert)
 *  few      – zu wenig Daten (weniger als 4 Trainings)
 */
function exerciseState(key) {
  const h = exerciseHistory(key);
  if (h.length < 4) return { state: 'few', n: h.length };
  const e = h.map(x => bestE1(x.sets));
  // Letzte Verbesserung: besser als das Training davor oder > 1 % über dem bisherigen Bestwert
  let best = e[0], lastImp = 0;
  for (let i = 1; i < h.length; i++) {
    const up = compareSets(h[i].sets, h[i - 1].sets).status === 'up';
    if (up || e[i] > best * 1.01) lastImp = i;
    if (e[i] > best) best = e[i];
  }
  const last = h.length - 1, since = last - lastImp;
  const recent = h.slice(-4).map((x, k, a) => k ? compareSets(x.sets, a[k - 1].sets).status : null).slice(1);
  // Rückgang erst über mehrere Trainings: die letzten zwei liegen beide > 5 % unter dem Bestwert davor
  const ref = Math.max(...e.slice(-8, -2));
  const drop = (e[last] / ref - 1) * 100, drop2 = (e[last - 1] / ref - 1) * 100;
  const base = { n: h.length, lastDate: h[last].session.date, best: round1(Math.max(...e)), now: round1(e[last]), since,
    bestDate: h[e.indexOf(Math.max(...e))].session.date };
  if ((recent.filter(x => x === 'down').length >= 2 && !recent.includes('up')) || (drop <= -5 && drop2 <= -5)) return { ...base, state: 'down', drop: round1(drop) };
  const span = dayNum(h[last].session.date) - dayNum(h[lastImp].session.date);
  if (since >= 4 && span >= 10) return { ...base, state: 'stagnant', sinceDate: h[lastImp].session.date };
  if (since === 0) return { ...base, state: 'up' };
  return { ...base, state: 'ok' };
}
/** Geschätzte Trainingsdauer in Minuten (Arbeitszeit ca. 40 s pro Satz, Pausen laut Plan, Aufwärmsätze, 10 min Aufwärmen). */
function estimateMinutes(plan) {
  let sec = 600;
  const vs = altVariants(plan), first = new Set(Object.values(vs).flatMap(v => v[0].map(e => e.id)));
  const exs = plan.exercises.filter(e => !e.alt || !vs[e.alt] || first.has(e.id)); // ein typisches Training
  for (const b of blocks(exs)) {
    if (!b.group) { const e = b.items[0].ex; sec += e.sets * (40 + restOf(e)) + (e.warmup ? 40 + Math.min(60, restOf(e)) : 0); continue; }
    const rounds = Math.max(...b.items.map(i => i.ex.sets));
    sec += rounds * (b.items.length * 40 + Math.max(...b.items.map(i => restOf(i.ex))));
  }
  return Math.round(sec / 60);
}
/** Gesamtbewertung für den Coach. */
function coachReport(plan, refISO = todayISO()) {
  const all = plan.exercises.map(e => {
    const key = normKey(e.name), st = exerciseState(key), fh = feelHint(key);
    const f = recentFeels(key).filter(Boolean), nb = f.filter(x => x === 'bad').length, ng = f.filter(x => x === 'good').length;
    const feelTrend = nb > ng ? 'bad' : ng > nb ? 'good' : null;
    const issue = ['stagnant', 'down'].includes(st.state) || (!!fh && fh.type === 'bad');
    const hh = exerciseHistory(key), prog = hh.length ? progression(hh[hh.length - 1].sets, repRange(e)) : null;
    return { name: e.name, id: e.id, key, ...st, feel: fh, feelTrend, issue, prog, range: repRange(e), perDumbbell: !!e.perDumbbell,
      alternatives: issue ? alternativesFor(e.name) : [], tips: issue ? coachTips(['stagnant', 'down'].includes(st.state) ? st.state : 'down', feelTrend) : [], main: isMainExercise(e.name) };
  });
  // Bewertet werden nur die Grundübungen; Isolationsübungen bekommen nur Gewichtshinweise
  const exercises = all.some(x => x.main) ? all.filter(x => x.main) : all, others = all.filter(x => !exercises.includes(x));
  // Drücken/Ziehen nach Hauptmuskeln
  let push = 0, pull = 0;
  for (const e of plan.exercises) {
    const m = musclesOf(e.name) || {};
    if (m.chest === 1 || (m.shoulders === 1 && m.triceps)) push += e.sets * altShare(plan, e);
    else if (m.lats === 1 || m.upperback === 1 || m.reardelts === 1) pull += e.sets * altShare(plan, e);
  }
  push = Math.round(push); pull = Math.round(pull);
  const load = planMuscleLoad(plan).load;
  const weak = MUSCLES.filter(([id]) => muscleLevel(load[id]) <= 1).map(([, n]) => n);
  // Regelmäßigkeit: letzte 4 Kalenderwochen inkl. der aktuellen
  const weeks = [0, 1, 2, 3].map(k => weekCount(addDaysISO(refISO, -7 * k))).reverse();
  const goal = (db.settings && db.settings.weeklyGoal) || 3;
  const count = st => exercises.filter(x => x.state === st).length;
  return { exercises, others, push, pull, weak, minutes: estimateMinutes(plan), weeks, goal,
    counts: { up: count('up'), ok: count('ok'), stagnant: count('stagnant'), down: count('down'), few: count('few'),
      issues: exercises.filter(x => x.issue).length, feelBad: exercises.filter(x => x.feel && x.feel.type === 'bad').length,
      ready: exercises.filter(x => x.feel && x.feel.type === 'ready').length } };
}
/** Übung im Plan durch eine Alternative ersetzen (Sätze, Supersatz und Platz bleiben; neuer Name = neuer Verlauf). */
function swapExercise(plan, exId, newName) {
  const e = plan.exercises.find(x => x.id === exId);
  if (!e) return null;
  const old = e.name, alt = alternativesFor(old).find(a => a.name === newName);
  e.name = newName; e.guide = null; e.perDumbbell = alt ? alt.perDumbbell : false;
  if (!e.group) e.rest = defaultRest(newName);
  return old;
}

/* ---------------- Supersätze ---------------- */
/** Gruppiert aufeinanderfolgende Übungen derselben Supersatz-Gruppe zu Blöcken. */
function blocks(exs) {
  const out = [];
  exs.forEach((ex, idx) => {
    const last = out[out.length - 1];
    if (ex.group && last && last.group === ex.group) last.items.push({ ex, idx });
    else out.push({ group: ex.group || null, items: [{ ex, idx }] });
  });
  return out;
}
/** Hält Gruppen zusammenhängend, löst Gruppen mit < 2 Übungen auf und benennt sie der Reihe nach A, B, C … */
function normalizeGroups(plan) {
  const out = [], seen = new Set();
  for (const e of plan.exercises) {
    if (!e.group) { out.push(e); continue; }
    if (seen.has(e.group)) continue;
    seen.add(e.group);
    out.push(...plan.exercises.filter(x => x.group === e.group));
  }
  const counts = {};
  out.forEach(e => { if (e.group) counts[e.group] = (counts[e.group] || 0) + 1; });
  out.forEach(e => { if (e.group && counts[e.group] < 2) e.group = null; });
  const map = {}; let i = 0;
  out.forEach(e => { if (e.group && !(e.group in map)) map[e.group] = String.fromCharCode(65 + i++); });
  out.forEach(e => { if (e.group) e.group = map[e.group]; });
  plan.exercises = out;
  return plan;
}

/* ---------------- Trainierte Muskelbereiche ---------------- */
const MUSCLES = [
  ['chest', 'Brust'], ['shoulders', 'Schultern'], ['reardelts', 'hintere Schulter'], ['biceps', 'Bizeps'],
  ['triceps', 'Trizeps'], ['forearms', 'Unterarme'], ['abs', 'Bauch'], ['obliques', 'seitlicher Bauch'],
  ['traps', 'Nacken'], ['upperback', 'oberer Rücken'], ['lats', 'breiter Rücken'], ['lowerback', 'unterer Rücken'],
  ['glutes', 'Gesäß'], ['quads', 'Oberschenkel vorne'], ['adductors', 'Oberschenkel innen'],
  ['hamstrings', 'Oberschenkel hinten'], ['calves', 'Waden'],
];
/**
 * Muskelbeteiligung je Übung: 1 = Hauptmuskel, 0,5 = deutlich beteiligt, 0,25 = hilft mit.
 * Erkennung über Stichworte im Namen; die erste passende Regel gilt (Reihenfolge ist wichtig).
 */
const EXERCISE_MUSCLES = [
  [/seitlich|seitbeug|side ?bend|holzhack|woodchop|oblique|pallof/, { obliques: 1, abs: 0.5 }],
  [/crunch|bauch|sit.?up|plank|beinheben|ab.?roll/, { abs: 1, obliques: 0.25 }],
  [/kreuzheben|deadlift/, { hamstrings: 1, glutes: 1, lowerback: 1, quads: 0.5, traps: 0.5, upperback: 0.5, forearms: 0.5, lats: 0.25, abs: 0.25 }],
  [/squat|kniebeuge|hackenschmidt/, { quads: 1, glutes: 1, adductors: 0.5, lowerback: 0.5, hamstrings: 0.25, abs: 0.25, calves: 0.25 }],
  [/beinpresse|leg ?press/, { quads: 1, glutes: 0.5, adductors: 0.5, hamstrings: 0.25 }],
  [/ausfallschritt|lunge|split/, { quads: 1, glutes: 1, adductors: 0.25, hamstrings: 0.25 }],
  [/beinbeuger|leg ?curl/, { hamstrings: 1, calves: 0.25 }],
  [/beinstrecker|leg ?extension/, { quads: 1 }],
  [/hip ?thrust|glute|gesäß/, { glutes: 1, hamstrings: 0.5 }],
  [/adduktor/, { adductors: 1 }],
  [/wade|calf/, { calves: 1 }],
  [/vorgebeugt|reverse.?(fly|butterfly)|face ?pull|hintere schulter|rear.?delt/, { reardelts: 1, upperback: 0.5, traps: 0.25 }],
  [/bankdrücken|bench|brustpresse|liegestütz|push.?up|\bdips?\b/, { chest: 1, shoulders: 0.5, triceps: 0.5 }],
  [/butterfly|\bfly|flys|cross.?over/, { chest: 1, shoulders: 0.25 }],
  [/latziehen|latzug|lat.?zug|klimmz|pull.?up|chin.?up/, { lats: 1, biceps: 0.5, upperback: 0.5, reardelts: 0.25, forearms: 0.25 }],
  [/rudern aufrecht|aufrechtes rudern|upright/, { shoulders: 1, traps: 1, biceps: 0.25 }],
  [/rudern|row/, { upperback: 1, lats: 0.75, reardelts: 0.5, biceps: 0.5, lowerback: 0.25, forearms: 0.25 }],
  [/schulterdrücken|overhead|military|arnold|nackendrücken/, { shoulders: 1, triceps: 0.5, traps: 0.25 }],
  [/seitheben|lateral/, { shoulders: 1, traps: 0.25 }],
  [/frontheben|front.?raise/, { shoulders: 1 }],
  [/shrug|schulterheben/, { traps: 1, forearms: 0.25 }],
  [/hammer/, { biceps: 1, forearms: 0.5 }],
  [/trizeps|triceps|french|skull|push.?down|kickback/, { triceps: 1 }],
  [/curl|bizeps/, { biceps: 1, forearms: 0.25 }],
  [/unterarm|wrist|farmer|griff/, { forearms: 1 }],
  [/rückenstrecker|hyperextension|back.?extension/, { lowerback: 1, glutes: 0.5, hamstrings: 0.25 }],
];
function musclesOf(name) {
  const n = normKey(name);
  const hit = EXERCISE_MUSCLES.find(([re]) => re.test(n));
  return hit ? hit[1] : null;
}
/** Belastung je Muskel für einen Plan: Summe aus Satzanzahl × Beteiligung. */
function planMuscleLoad(plan) {
  const load = {}, unknown = [];
  for (const e of plan.exercises) {
    const m = musclesOf(e.name);
    if (!m) { unknown.push(e.name); continue; }
    for (const [id, f] of Object.entries(m)) load[id] = (load[id] || 0) + f * (e.sets || 0) * altShare(plan, e);
  }
  return { load, unknown };
}
/** 0 = nicht, 1 = leicht (< 2), 2 = mittel (ab 2), 3 = stark (ab 4 gewichteten Sätzen pro Training) */
const muscleLevel = v => !v ? 0 : v >= 4 ? 3 : v >= 2 ? 2 : 1;

const api = {
  uid, normKey, round2, round1, pad, todayISO, dayNum, addDaysISO, parseNum, parseInt0, fmtNum, fmtSet, fmtSets, fmtPct, fmtDate, repWord, e1rm,
  START_PLAN_ID, START_VALUES, DATA_VERSION, defaultRest, restOf, restAfter, unifyGroupRest, mkPlanEx, defaultPlan, snapshotEx, newSession, baselineSession, freshDb, validDb, migrate,
  setDb, getDb, canon, sameEx, renameExercise, sessionOrder, doneSessions, isValidSet, validSets, bestE1, bestSetByE1, exerciseHistory, previousEntry,
  rankSets, cmpPair, compareSets, diffText, explain, trendFor, analyzeExercise, latestProgress, planProgress,
  forecastFor, forecastText, planForecast, blocks, normalizeGroups, MAX_WEEKLY, TAU_WEEKS, effWeeks, isWorkSet, isDoneSet,
  recordsFor, sessionStats, shortDelta, weekCount, noteFor, setNote,
  ALTERNATIVES, alternativesFor, isMainExercise, exerciseState, coachReport, estimateMinutes, swapExercise, coachTips,
  FEELS, recentFeels, feelHint, dayFeel,
  musclesInSession, recentCheckins, pumpStats, checkinTrend, pumpTip, muscleName,
  DEFAULT_REPS, defaultReps, repRange, progression, suggestIncrease,
  EXPERIENCE, BODY_TYPES, weeklyCap, currentAge, latestWeight, logWeight, bmi, weightTrend, profileHints,
  PAIN_AREAS, painName, painExercises, painReport, timeOfDay, sessionScore, contextPatterns, patternText, CONTEXT,
  altGroups, altVariants, altShare, dueAltIds, altNext, altPartner, switchAlt, setAlt, maxCategory, maxExercises, warmWeight, syncWarm, maxRestBefore, MAX_REPS, currentE1, maxTestPlan, maxTestState, newMaxTest, maxTestHistory, maxTestDue, MUSCLES, musclesOf, planMuscleLoad, muscleLevel, prefillWeights, isUntouched,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.Logic = api;
})(typeof window !== 'undefined' ? window : globalThis);
