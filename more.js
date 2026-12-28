/* Shani, part 2: loaded right after the page is on screen. Shares everything with part 1. */
function drawRep(){
  const list = reps();
  $('repList').innerHTML = list.length ? list.map(r => `<div class="rep-row"><span>${esc(r.t)}</span><small>${repWhen(r)}</small><button data-id="${esc(r.id)}" aria-label="Delete">✕</button></div>`).join('') : '<p class="hint">Nothing yet.</p>';
}
function repFields(){
  const k = $('repKind').value;
  const days = n => Array.from({ length: n }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
  if (k === 'y') { $('repA').innerHTML = days(31); $('repB').innerHTML = MONTHS.map((m, i) => `<option value="${i}">${m}</option>`).join(''); $('repB').hidden = false; $('repA').hidden = false }
  else if (k === 'm') { $('repA').innerHTML = days(31); $('repB').hidden = true; $('repA').hidden = false }
  else { $('repA').innerHTML = WD.map((w, i) => `<option value="${i}">${w}</option>`).join(''); $('repB').hidden = true }
}
$('repKind').onchange = repFields;
$('openRep').onclick = () => { menu.classList.remove('open'); repFields(); drawRep(); $('repSheet').classList.add('open') };
$('repClose').onclick = () => $('repSheet').classList.remove('open');
$('repSheet').onclick = e => { if (e.target === $('repSheet')) $('repClose').onclick() };
$('repList').onclick = e => { const b = e.target.closest('button[data-id]'); if (!b) return; S.set('shani:rep', JSON.stringify(reps().filter(r => r.id !== b.dataset.id))); drawRep() };
$('repAdd').onclick = () => {
  const t = $('repText').value.trim(); if (!t) { toast('Type what should appear, e.g. Amit’s birthday'); return }
  const k = $('repKind').value, a = +$('repA').value;
  const r = { id: Date.now().toString(36), t, k };
  if (k === 'y') { r.d = a; r.mo = +$('repB').value } else if (k === 'm') r.d = a; else r.wd = a;
  S.set('shani:rep', JSON.stringify([...reps(), r])); $('repText').value = ''; drawRep();
  if (repDue(r, cur) && applyReps()) { classify(); save() }
  toast('Added: ' + repWhen(r));
};
const _pd = new Map();
function parseDay(text){ let v = _pd.get(text); if (!v) { if (_pd.size > 3000) _pd.clear(); v = parseDay0(text); _pd.set(text, v) } return v }
function parseDay0(text){
  const lines = text.split('\n'); let head = null;
  if (lines.length && HEAD.test(lines[0].trim())) head = lines.shift().trim().match(HEAD);
  const secs = []; let g = [];
  for (const l of lines) { const t = l.trim(); if (isRuleT(t) || isSecT(t)) { if (g.length) secs.push(g); g = []; continue } g.push(t) }
  if (g.length) secs.push(g);
  const filled = secs.map(s => s.filter(Boolean));
  let dmI = -1;
  const HABIT = /water|gym|yoga|exercise|steps|brush|oil|vipassana|spiritual|study|learning|give back|health|affirmation/i;
  if (simpleLayout()) { for (let i = filled.length - 1; i >= 0; i--) if (filled[i].length) { dmI = i; break } }
  else for (let i = filled.length - 1; i >= 0; i--) if (filled[i].filter(l => HABIT.test(l)).length >= 3) { dmI = i; break }
  return {
    score: head && /^[0-5]$/.test(head[3]) ? +head[3] : null,
    iam: head ? head[2].replace(/^I am\s*/i, '').trim() : '',
    dm: dmI >= 0 ? filled[dmI] : [],
    others: filled.filter((_, i) => i !== dmI).flat()
  };
}
function periodEndFor(d){ const n = Math.floor(dayDiff(d, ANCHOR) / 7); return addDays(ANCHOR, n * 7) }
function analyze(end){
  const days = [];
  for (let i = 6; i >= 0; i--) { const d = addDays(end, -i); const t = S.get('shani:d:' + key(d)); days.push({ d, p: t ? parseDay(t) : null }) }
  const written = days.filter(x => x.p);
  const scores = written.filter(x => x.p.score !== null).map(x => ({ d: x.d, s: x.p.score }));
  /* Average counts every day so far in the week: a day with no score (or not written) counts as 0/5 */
  const sofar = days.filter(x => x.d <= today());
  const avg = sofar.length ? sofar.reduce((a, x) => a + (x.p && x.p.score !== null ? x.p.score : 0), 0) / sofar.length : null;
  const hab = {};
  for (const x of written) {
    const st = dayHabits(x.d); if (!st) continue;   /* day where habits weren't ticked individually: not tracked */
    for (const [name, ok] of Object.entries(st)) {
      const h = hab[name] || (hab[name] = { name, n: 0, done: 0, seq: [] });
      h.n++; if (ok) h.done++; h.seq.push(ok);
    }
  }
  const order = habitCanon().map(c => c.name);
  const habits = Object.values(hab).map(h => ({ ...h, pct: h.done / h.n })).sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  const tasks = {}; let tDone = 0, tRe = 0, tNo = 0, dispatchDays = 0;
  for (const x of written) {
    if (x.p.others.some(l => /^(Dispatches|Bookings)\s*-\s*\S/i.test(stripMark(l)))) dispatchDays++;
    for (const l of x.p.others) {
      const m = markOf(l); if (!m) continue;
      const name = stripMark(l).replace(REM, '').trim(); if (!name) continue;
      const k = name.toLowerCase();
      const t = tasks[k] || (tasks[k] = { name, first: x.d, last: x.d, re: 0, no: 0, done: 0, lastMark: m });
      t.last = x.d; t.lastMark = m;
      if (m === '₹') { t.done++; tDone++ } else if (m === '#') { t.re++; tRe++ } else { t.no++; tNo++ }
    }
  }
  const avoided = Object.values(tasks).filter(t => t.lastMark !== '₹' && (t.re + t.no >= 2 || dayDiff(end, t.first) >= 5))
    .map(t => ({ ...t, age: dayDiff(end, t.first) + 1, slips: t.re + t.no }))
    .sort((a, b) => b.slips - a.slips || b.age - a.age).slice(0, 5);
  return { end, start: addDays(end, -6), days, written, scores, avg, habits, avoided, tDone, tRe, tNo, dispatchDays, iams: [...new Set(written.map(x => x.p.iam).filter(Boolean).map(w => w.length > 32 ? w.slice(0, 30) + '…' : w))] };
}
/* ===== Daily list habits: each line is matched to one of the template's habits by its main words.
   Numbers and anything in brackets are ignored ("Give back 6.5k" = Give back). ₹ = done, X (or anything else) = not done. ===== */
const STOPW = new Set(['and','or','with','on','the','than','of','to','a','an','for','in','best','more','my']);
const toks = t => stripMark(t).toLowerCase().replace(/\(.*?\)|\[.*?\]|\{.*?\}/g, ' ').replace(/z/g, 's').replace(/[^a-z0-9.\s]/g, ' ')
  .split(/\s+/).filter(w => w.length > 1 && !/^\d/.test(w) && !STOPW.has(w)).map(w => w.slice(0, 5));
let _canon = null, _canonSrc = '';
function habitCanon(){
  const src = tpl() + '\u0001' + tplSun(); if (_canon && _canonSrc === src) return _canon;
  const list = [];
  for (const t of [tpl(), tplSun()]) parseDay0(t).dm.forEach((l, i) => { const name = stripMark(l).replace(/\(.*?\)/g, '').replace(/\s{2,}/g, ' ').trim(); if (name && !list.some(c => c.name === name)) list.push({ name, i, tk: toks(l) }) });
  const df = {}; list.forEach(c => new Set(c.tk).forEach(w => df[w] = (df[w] || 0) + 1));
  list.forEach(c => c.w = Object.fromEntries(c.tk.map(w => [w, 1 / df[w]])));
  _canonSrc = src; return (_canon = list);
}
function canonOf(line, idx){
  const tk = toks(line); if (!tk.length) return null; let best = null, bs = 0;
  for (const c of habitCanon()) { let sc = 0; for (const w of tk) if (c.w[w]) sc += c.w[w]; if (!sc) continue; if (c.i === idx) sc += .3; if (sc > bs) { bs = sc; best = c } }
  return best ? best.name : null;
}
const _dh = new Map();
function dayHabits(d){                       /* {habit name: done?} for a day, or null when not tracked */
  const t = S.get('shani:d:' + key(d)); if (t === null) return null;
  const hit = _dh.get(t); if (hit !== undefined) return hit;
  const p = parseDay(t); let out = null;
  if (p.dm.some(l => markOf(l))) { out = {}; p.dm.forEach((l, i) => { const n = canonOf(l, i); if (n && !(n in out)) { out[n] = markOf(l) === '₹' } }) }
  if (_dh.size > 3000) _dh.clear(); _dh.set(t, out); return out;
}
function dmState(d, name){ const h = dayHabits(d); if (!h) return S.get('shani:d:' + key(d)) === null ? 'none' : 'untracked'; return !(name in h) ? 'skip' : h[name] ? 'y' : 'n' }
function streaks(name, end){
  const tk = key(today()); let cur = 0;
  for (let i = 0, d = end; i < 1500; i++, d = addDays(d, -1)) {
    const st = dmState(d, name);
    if (st === 'y') cur++; else if (st === 'skip' || (key(d) === tk && st !== 'untracked')) continue; else break;
  }
  const first = earliestDay(); let best = 0, run = 0;
  if (first) for (let d = first; key(d) <= key(end); d = addDays(d, 1)) { const st = dmState(d, name); if (st === 'y') { run++; best = Math.max(best, run) } else if (st !== 'skip' && key(d) !== tk) run = 0 }
  return { cur, best: Math.max(best, cur) };
}
function weekRows(end){
  const rows = []; let e = addDays(end, -((end.getDay() + 6) % 7) + 6); if (e > end) e = end;
  for (let w = 0; w < 8; w++) {
    const start = addDays(e, -((e.getDay() + 6) % 7)); let n = 0, y = 0;
    for (let d = start; key(d) <= key(e); d = addDays(d, 1)) { const h = dayHabits(d); if (h) for (const v of Object.values(h)) { n++; if (v) y++ } }
    rows.push({ start, pct: n ? y / n : null }); e = addDays(start, -1);
  }
  return rows;
}
function reviewHTML(r, prev){
  const P = v => Math.round(v * 100) + '%';
  const H = r.habits, tot = H.reduce((a, h) => a + h.n, 0), dn = H.reduce((a, h) => a + h.done, 0);
  const ptot = prev ? prev.habits.reduce((a, h) => a + h.n, 0) : 0, pdn = prev ? prev.habits.reduce((a, h) => a + h.done, 0) : 0;
  const strong = [...H].sort((a, b) => b.pct - a.pct || b.n - a.n)[0], weak = [...H].sort((a, b) => a.pct - b.pct || b.n - a.n)[0];
  const sum = [];
  if (tot) sum.push(`You did <b>${P(dn / tot)}</b> of your daily list (${dn} of ${tot} ticks)` + (ptot ? `, ${dn / tot >= pdn / ptot ? 'up' : 'down'} from ${P(pdn / ptot)} last week.` : '.'));
  else sum.push('No ticked daily-list days in this week yet.');
  if (strong && weak && strong !== weak) sum.push(`Best habit: <b>${esc(strong.name)}</b> (${strong.done} of ${strong.n} days). Weakest: <b>${esc(weak.name)}</b> (${weak.done} of ${weak.n} days).`);
  if (r.avg !== null) sum.push(`Average day score <b>${r.avg.toFixed(1)}/5</b>` + (prev && prev.avg !== null ? `, ${r.avg >= prev.avg ? 'up' : 'down'} from ${prev.avg.toFixed(1)}.` : '.'));
  sum.push(`You wrote Shani on ${r.written.length} of 7 days.`);
  const todo = [];
  const weakOnes = [...H].filter(h => h.pct < .6).sort((a, b) => a.pct - b.pct);
  weakOnes.slice(0, 2).forEach(h => todo.push(`Do <b>${esc(h.name)}</b> every day. It was done on only ${h.done} of ${h.n} days.`));
  if (r.avoided[0]) todo.push(`Finish or drop <b>${esc(r.avoided[0].name)}</b>. It has been open ${r.avoided[0].age} days and put off ${r.avoided[0].slips} times.`);
  if (r.written.length < 6) todo.push(`Open Shani every day: only ${r.written.length} of 7 days were written.`);
  if (!todo.length) todo.push('Great week. Keep the same rhythm and push one more habit to every single day.');
  const lab = p => p >= .8 ? 'Strong' : p >= .6 ? 'OK' : 'Needs work';
  const sorted = [...H].sort((a, b) => a.pct - b.pct);
  const dayInit = r.days.map(x => '<span>' + 'SMTWTFS'[x.d.getDay()] + '</span>').join('');
  const habRow = h => { const sk = streaks(h.name, r.end);
    const dots = r.days.map(x => { const st = dmState(x.d, h.name); return `<span class="${st === 'y' ? 'dy' : st === 'n' ? 'dn' : 'd0'}" title="${fmtD(x.d)}">${st === 'y' ? '✓' : st === 'n' ? '✕' : ''}</span>` }).join('');
    return `<div class="hb"><div class="hb-top"><b>${esc(h.name)}</b><span class="hb-lab">${lab(h.pct)}</span></div>
      <div class="hb-num">${h.done} of ${h.n} days · ${P(h.pct)}</div>
      <div class="hb-bar"><i style="width:${P(h.pct)}"></i></div>
      <div class="hb-days">${dots}</div><div class="hb-days hb-ini">${dayInit}</div>
      <div class="hb-num">${sk.cur ? `In a row now: <b>${sk.cur} day${sk.cur > 1 ? 's' : ''}</b>` : 'Not in a row right now'} · best ever ${sk.best} days</div></div>` };
  const weeks = weekRows(r.end).filter(w => w.pct !== null);
  return `
  <div class="rv-card rv-focus"><h3>In short</h3>${sum.map(x => `<p class="rv-p">${x}</p>`).join('')}</div>
  <div class="rv-card rv-focus"><h3>What to do in the next 7 days</h3><ol>${todo.slice(0, 3).map(f => `<li>${f}</li>`).join('')}</ol></div>
  <div class="rv-card"><h3>Daily list, habit by habit</h3><p class="rv-muted" style="margin:0 0 6px">Weakest first. ✓ = done (₹), ✕ = not done (X), empty = not on that day's list.</p>
    ${H.length ? sorted.map(habRow).join('') : '<p class="rv-muted">No ticked daily-list days in this period yet.</p>'}</div>
  <div class="rv-card"><h3>Week by week</h3><p class="rv-muted" style="margin:0 0 6px">How much of your daily list you did each week (last 8 weeks).</p>
    ${weeks.length ? weeks.map(w => `<div class="wk"><span>Week of ${fmtD(w.start)}</span><div class="hb-bar"><i style="width:${P(w.pct)}"></i></div><b>${P(w.pct)}</b></div>`).join('') : '<p class="rv-muted">Not enough ticked days yet.</p>'}</div>
  <div class="rv-card"><h3>Tasks that keep slipping</h3>${r.avoided.length ? r.avoided.map(t => `<div class="rv-row"><span>${esc(t.name)}</span><span>open ${t.age} days · put off ${t.slips}×</span></div>`).join('') : '<p class="rv-muted">Nothing slipping. Every marked task was closed.</p>'}
    <p class="rv-muted">Work and personal tasks this week: ${r.tDone} done ₹ · ${r.tRe} needs re-work # · ${r.tNo} not started X.</p></div>
  <button class="rv-back2" onclick="document.getElementById('rvClose').click()">← Back to Shani</button>`;
}
function earliestDay(){
  let min = null; for (const k of S.keys()) if (k.startsWith('shani:d:')) { const v = k.slice(8); if (!min || v < min) min = v }
  if (!min) return today(); const [y, m, d] = min.split('-').map(Number); return new Date(y, m - 1, d);
}
function openReview(end){
  const sel = $('rvPick'), t = today();
  const opts = [`<option value="now">As of today · ${fmtD(addDays(t, -6))} – ${fmtD(t)}</option>`];
  let e = periodEndFor(t); if (e > t) e = addDays(e, -7);
  const first = earliestDay();
  for (let n = 0; e >= first && n < 240; n++, e = addDays(e, -7)) opts.push(`<option value="${key(e)}">${fmtD(addDays(e, -6))} – ${fmtD(e)} ${e.getFullYear()}</option>`);
  sel.innerHTML = opts.join('');
  sel.value = end ? key(end) : 'now'; if (!sel.value) sel.value = 'now';
  $('rvGot').hidden = !revDue;
  showReview();
  $('reviewSheet').classList.add('open');
}
function showReview(){
  const v = $('rvPick').value;
  let end; if (v === 'now') end = today(); else { const [y, m, d] = v.split('-').map(Number); end = new Date(y, m - 1, d) }
  const r = analyze(end), prev = analyze(addDays(end, -7));
  $('rvBody').innerHTML = reviewHTML(r, prev) + (revDue ? '<button class="rv-back2 rv-got" onclick="document.getElementById(\'rvGot\').click()">Got it ✓</button>' : '');
  $('rvBody').scrollTop = 0;
}
$('rvPick').onchange = showReview;
$('openReview').onclick = () => { menu.classList.remove('open'); openReview() };
$('rvClose').onclick = () => $('reviewSheet').classList.remove('open');
/* Weekly review: opens by itself on the first open from Monday 6 AM, for the week that just ended (Mon–Sun).
   It keeps opening until you tap Got it (that week only; Got it on one device counts on all). Starts Monday 14 Dec 2026. */
let revDue = null;
function weekDue(){
  const n = new Date(), t = today(), mon = addDays(t, -((t.getDay() + 6) % 7));
  if (t.getDay() === 1 && n.getHours() < 6) return null;
  if (mon < new Date(2026, 11, 14)) return null;
  return S.get('shani:wk:' + key(mon)) ? null : mon;
}
function autoReview(){
  const mon = weekDue(); if (!mon || $('reviewSheet').classList.contains('open') || document.documentElement.classList.contains('locked')) return;
  revDue = mon; openReview(addDays(mon, -1));
}
$('rvGot').onclick = () => { if (revDue) S.set('shani:wk:' + key(revDue), '1'); revDue = null; $('rvGot').hidden = true; $('reviewSheet').classList.remove('open'); toast('Weekly review done ✓') };
setTimeout(autoReview, 300);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(autoReview, 300) });

/* Import old diary entries (Diaro / Journal), one page per date */
$('importFile').onclick = () => { menu.classList.remove('open'); $('importIn').click() };
$('importIn').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (data.format === 'shani-backup' && data.kv) {
      if (saveTimer) save(); let n = 0;
      for (const [k, v] of Object.entries(data.kv)) if (k.startsWith('shani:d:') && typeof v === 'string') { if (S.get(k) !== v) { S.set(k, v); n++ } }
      load(); toast(`Your history is in: ${n} days added`); return;
    }
    if (data.format !== 'shani-import' || !data.pages) throw 0;
    if (saveTimer) save();
    let added = 0, merged = 0, same = 0;
    for (const [d, text] of Object.entries(data.pages)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || typeof text !== 'string') continue;
      const k = 'shani:d:' + d, old = S.get(k);
      if (old === null) { S.set(k, text); added++ }
      else if (old.includes(text.split('\n').slice(1).join('\n').trim())) same++;
      else { S.set(k, old.replace(/\s+$/, '') + '\n————————————————\n' + text.split('\n').slice(1).join('\n')); merged++ }
    }
    load();
    toast(`${data.source || 'Import'}: ${added} days added${merged ? `, ${merged} merged` : ''}${same ? `, ${same} already here` : ''}`);
  } catch (err) { toast('That file could not be imported') }
};


/* One-time imports: Diaro history (Nov 2024 – Jan 2026) and Apple Journal (Nov 2025 onwards).
   Diaro only fills empty days. Journal fills empty days, replaces a page that is still the bare template,
   and otherwise is added below what is already there. */
const TPL_ONLY = /^(|[—–\-_=]{3,}.*|Dispatches\s*-?|Bookings\s*-?|Tender\s*-?|2 PM - Midnight \(Food\).*|1 Litre Water with Positive Affirmation|Gym or Equivalent|Spirituality|More than 3L Water|10K steps|Study and Learning Quants Maths|Give back 21K|Brush & Oiling|Prioritise best Efforts on Health)$/;
const isBareTemplate = t => t.split('\n').slice(1).every(l => TPL_ONLY.test(l.trim()));
let seeding = false;
async function seedOne(name, file, merge){
  if (S.get('shani:seed:' + name) === '1') return 0;
  const r = await fetch(file, { cache: 'no-store' }); if (!r.ok) throw 0;
  const data = await r.json(); let n = 0;
  for (const [d, text] of Object.entries(data.pages || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || typeof text !== 'string') continue;
    const k = 'shani:d:' + d, old = S.get(k);
    if (old === null) { S.set(k, text); n++; continue }
    if (!merge) continue;
    const body = text.split('\n').slice(1).join('\n').trim();
    if (!body || old.includes(body)) continue;
    if (isBareTemplate(old)) S.set(k, text);
    else S.set(k, old.replace(/\s+$/, '') + '\n————————————————\n' + body);
    n++;
  }
  S.set('shani:seed:' + name, '1');
  return n;
}
async function seedDiaro(){
  if (seeding) return; seeding = true;
  try {
    const a = await seedOne('diaro', 'diaro.json', false).catch(() => 0);
    const b = await seedOne('journal', 'journal.json', true).catch(() => 0);
    if (a || b) { toast(`History added: ${a ? a + ' Diaro' : ''}${a && b ? ' + ' : ''}${b ? b + ' Journal' : ''} days`); load() }
  } catch (e) {}
  seeding = false;
}

/* ===== Sync across devices (phone, laptop): private per-user store, local copy stays for instant opening ===== */
const LOCAL_ONLY = k => k === 'shani:v' || k === 'shani:u' || k === 'shani:lastFull' || k === 'shani:later' || k === 'shani:uid' || k === 'shani:dev' || k === 'shani:pushPub' || k === 'shani:pushOn' || k === 'shani:lastHidden' || k.startsWith('shani:rev:');
let stamps = {}; try { stamps = JSON.parse(S.get('shani:u') || '{}') } catch(e) {}
const saveStamps = () => S.raw('shani:u', JSON.stringify(stamps));
let syncDb = null, syncCol = null, syncReady = false;
const pendingKeys = new Set(); let pushTimer = null, pushing = false;
const docFor = k => k.startsWith('shani:d:') ? 'm_' + k.slice(8, 15) : 'settings';
function trackLocal(k){
  if (LOCAL_ONLY(k) || !k.startsWith('shani:')) return;
  stamps[k] = Date.now(); saveStamps();
  pendingKeys.add(k); schedulePush();
}
function schedulePush(){ clearTimeout(pushTimer); pushTimer = setTimeout(pushNow, 800) }
async function pushNow(){
  if (!syncReady || pushing || !pendingKeys.size) return;
  pushing = true;
  const keys = [...pendingKeys]; pendingKeys.clear();
  const byDoc = {};
  for (const k of keys) { const d = docFor(k); (byDoc[d] = byDoc[d] || { kv: {}, u: {} }); byDoc[d].kv[k] = S.get(k) ?? ''; byDoc[d].u[k] = stamps[k] || 1 }
  for (const [d, body] of Object.entries(byDoc)) {
    const ref = syncCol.doc(d);
    try { await ref.update(body) }
    catch (e) {
      if (e && e.code === 'invalid_argument') { try { const snap = await ref.get(); await ref.set(snap.exists ? mergeBody(snap.data(), body) : body) } catch (e2) { Object.keys(body.kv).forEach(k => pendingKeys.add(k)) } }
      else Object.keys(body.kv).forEach(k => pendingKeys.add(k));
    }
  }
  pushing = false;
  setSync(pendingKeys.size ? 'pending' : 'ok');
  if (pendingKeys.size) setTimeout(pushNow, 5000);
}
function mergeBody(a, b){ return { kv: { ...(a.kv || {}), ...b.kv }, u: { ...(a.u || {}), ...b.u } } }
function applyRemote(docs){
  let touchedCur = false;
  for (const snap of docs) {
    const data = snap.data(); if (!data || !data.kv) continue;
    for (const [k, v] of Object.entries(data.kv)) {
      if (typeof v !== 'string' || !k.startsWith('shani:') || LOCAL_ONLY(k)) continue;
      const ru = (data.u && +data.u[k]) || 1, lu = stamps[k] || 0;
      const local = S.get(k);
      if (local === v) { if (lu < ru) stamps[k] = ru; continue }
      if (ru > lu || local === null) {
        if (k === 'shani:d:' + key(cur) && document.activeElement === page) continue; /* don't overwrite while typing */
        S.raw(k, v); stamps[k] = ru;
        if (k === 'shani:d:' + key(cur) || k.startsWith('shani:tpl')) touchedCur = true;
      } else if (lu > ru) pendingKeys.add(k);
    }
  }
  saveStamps();
  if (touchedCur && !busy) load();
  if (pendingKeys.size) schedulePush();
}
function dayCount(){ return S.keys().filter(k => k.startsWith('shani:d:')).length }
function lastFullTxt(){ const t = +(S.get('shani:lastFull') || 0); if (!t) return ''; const d = new Date(t); return ` · daily sync ${key(d) === key(new Date()) ? 'today' : fmtD(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}` }
function setSync(state){ const el = $('syncState'); if (el) el.textContent = state === 'ok' ? `Synced across your devices ✓ · ${dayCount()} days saved${lastFullTxt()}` : state === 'pending' ? 'Syncing…' : state === 'off' ? 'Saved on this device only (sign in to sync)' : 'Connecting to sync…' }
/* Firebase: email sign-in + Firestore (users/{uid}/shani/{month docs}) */
const FB = { apiKey: "AIzaSyA4fMkBE2sPVZftGwA1IN4I47Q2YpnImxY", authDomain: "shani-cbc4b.firebaseapp.com", projectId: "shani-cbc4b", storageBucket: "shani-cbc4b.firebasestorage.app", messagingSenderId: "859313337276", appId: "1:859313337276:web:ba58269f292d178cfcb1b9" };
const FBV = 'https://www.gstatic.com/firebasejs/10.12.5/';
const loadJs = src => new Promise((ok, no) => { const t = document.createElement('script'); t.src = src; t.onload = ok; t.onerror = no; document.head.appendChild(t) });
let fbAuth = null, unsub = null;
const lg = $('loginSheet');
function wipeLocal(){ for (const k of S.keys()) if (k !== 'shani:dev') S.del(k); stamps = {}; pendingKeys.clear() }
function lock(msg){ document.querySelectorAll('.sheet.open').forEach(x => x.classList.remove('open')); document.documentElement.classList.add('locked'); $('loginHint').textContent = msg || ''; }
function unlock(){ document.documentElement.classList.remove('locked'); lg.classList.remove('open') }
function setAcct(u){ $('acctTxt').textContent = u ? 'Signed in as ' + u.email : 'Not signed in'; $('acctBtn').textContent = 'Sign out' }
function fbErr(e){ const c = (e && e.code) || ''; return c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found') ? 'Email or password is wrong' : c.includes('email-already') ? 'An account with this email exists. Tap Sign in' : c.includes('weak-password') ? 'Password needs at least 6 characters' : c.includes('invalid-email') ? 'That email looks wrong' : c.includes('network') ? 'No internet right now' : 'Couldn’t sign in, try again' }
async function lgDo(create){
  const em = $('lgEmail').value.trim(), pw = $('lgPass').value;
  if (!fbAuth) { toast('Still connecting, try again in a moment'); return }
  if (!em || !pw) { toast('Enter email and password'); return }
  if (create) return signUp(em, pw);
  try { await fbAuth.signInWithEmailAndPassword(em, pw); $('lgPass').value = ''; }
  catch (e) {
    if (e && e.code === 'auth/multi-factor-auth-required' && e.resolver) { mfaResolver = e.resolver; $('lgMfa').hidden = false; $('lgCode').value = ''; setTimeout(() => $('lgCode').focus(), 50); $('loginHint').textContent = ''; return }
    toast(fbErr(e));
  }
}
/* ===== Two-step sign-in with Google Authenticator (TOTP) ===== */
let mfaResolver = null, mfaSecret = null;
/* Authenticator codes talk to Google's sign-in service directly (the compat library has no TOTP helper) */
async function idtk(path, body){
  const r = await fetch('https://identitytoolkit.googleapis.com/v2/' + path + '?key=' + FB.apiKey, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const m = (j.error && j.error.message) || String(r.status); const e = new Error(m);
    e.code = /INVALID_MFA_PENDING|SESSION_EXPIRED|EXPIRED/.test(m) ? 'auth/code-expired' : /INVALID_CODE|INVALID_VERIFICATION|TOTP/.test(m) ? 'auth/invalid-verification-code' : /CREDENTIAL_TOO_OLD|TOKEN_EXPIRED|RECENT/.test(m) ? 'auth/requires-recent-login' : 'auth/' + m; throw e }
  return j;
}
const TOTPx = {
  async generateSecret(user){
    const j = await idtk('accounts/mfaEnrollment:start', { idToken: await user.getIdToken(true), totpEnrollmentInfo: {} });
    const t = j.totpSessionInfo || {}, key = t.sharedSecretKey;
    const link = `otpauth://totp/Shani:${encodeURIComponent(user.email || 'me')}?secret=${key}&issuer=Shani&algorithm=${t.hashingAlgorithm || 'SHA1'}&digits=${t.verificationCodeLength || 6}&period=${t.periodSec || 30}`;
    return { secretKey: key, sessionInfo: t.sessionInfo, link };
  },
  enrollAssertion: (secret, code) => ({ factorId: 'totp', _process: (auth, session, displayName) => idtk('accounts/mfaEnrollment:finalize', { idToken: session.credential, displayName: displayName || 'Google Authenticator', totpVerificationInfo: { sessionInfo: secret.sessionInfo, verificationCode: code } }) }),
  signInAssertion: (uid, code) => ({ factorId: 'totp', _process: (auth, session) => idtk('accounts/mfaSignIn:finalize', { mfaPendingCredential: session.credential, mfaEnrollmentId: uid, totpVerificationInfo: { verificationCode: code } }) })
};
const codeOk = c => /^\d{6}$/.test(c);
async function lgCodeGo(){
  const c = $('lgCode').value.replace(/\s/g, ''); if (!codeOk(c)) { toast('Enter the 6-digit code'); return }
  try {
    const hint = mfaResolver.hints.find(h => h.factorId === 'totp') || mfaResolver.hints[0];
    await mfaResolver.resolveSignIn(TOTPx.signInAssertion(hint.uid, c));
    mfaResolver = null; $('lgMfa').hidden = true; $('lgPass').value = '';
  } catch (e) { toast((e && e.code || '').includes('invalid-verification-code') ? 'Wrong code. Try the newest one' : (e && e.code || '').includes('expired') ? 'Took too long. Sign in again' : 'Couldn\u2019t verify, try again') }
}
$('lgCodeGo').onclick = lgCodeGo;
$('lgCode').addEventListener('keydown', e => { if (e.key === 'Enter') lgCodeGo() });
$('lgCode').addEventListener('input', () => { if (codeOk($('lgCode').value.trim())) lgCodeGo() });
$('lgCodeBack').onclick = () => { mfaResolver = null; $('lgMfa').hidden = true };
function mfaOn(){ const u = fbAuth && fbAuth.currentUser; return !!(u && u.multiFactor && u.multiFactor.enrolledFactors.some(f => f.factorId === 'totp')) }
function mfaLabel(){ $('mfaBtn').textContent = mfaOn() ? 'Two-step sign-in: On \u2713' : 'Turn on two-step sign-in (Google Authenticator)' }
function mfaShow(html, confirm){ $('mfaBody').innerHTML = html; $('mfaGo').hidden = !confirm; $('mfaSheet').classList.add('open') }
const reLogin = e => (e && e.code || '').includes('requires-recent-login');
$('mfaBtn').onclick = async () => {
  menu.classList.remove('open');
  const u = fbAuth && fbAuth.currentUser; if (!u) { toast('Sign in first'); return }
  if (mfaOn()) { mfaShow(`<p class="mfa-step"><b>On.</b> Signing in on a new device asks for the 6-digit code from Google Authenticator.</p><button id="mfaOff" style="width:100%;margin-top:6px">Turn off two-step sign-in</button>`, false);
    $('mfaOff').onclick = async () => { try { const f = u.multiFactor.enrolledFactors.find(x => x.factorId === 'totp'); await u.multiFactor.unenroll(f); toast('Two-step sign-in is off'); $('mfaSheet').classList.remove('open'); mfaLabel() } catch (e) { toast(reLogin(e) ? 'For safety, sign out and sign in again, then try' : 'Couldn\u2019t turn it off, try again') } };
    return }
  mfaShow('<p class="mfa-step">Getting your setup key…</p>', false);
  try {
    mfaSecret = await TOTPx.generateSecret(u);
    const key = mfaSecret.secretKey.replace(/(.{4})/g, '$1 ').trim(), link = mfaSecret.link;
    mfaShow(`<p class="mfa-step"><b>1.</b> Install <b>Google Authenticator</b> on your phone.</p>
      <p class="mfa-step"><b>2.</b> On your phone, tap <a href="${esc(link)}"><b>Add to Google Authenticator</b></a>.<br>Or in the app tap <b>+</b> → <b>Enter a setup key</b>, name it <b>Shani</b>, and type this key:</p>
      <div class="mfa-key">${esc(key)}</div>
      <p class="mfa-step"><b>3.</b> Type the 6-digit code the app now shows for Shani:</p>
      <input id="mfaCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit code">`, true);
  } catch (e) {
    const m = (e && (e.code || e.message)) || '';
    if (/UNVERIFIED_EMAIL/i.test(m)) {
      try { await u.sendEmailVerification() } catch (x) {}
      mfaShow(`<p class="mfa-step"><b>First, confirm your email.</b> Google needs this before two-step sign-in can be turned on.</p><p class="mfa-step">We've sent a link to <b>${esc(u.email)}</b>. Open it (check Spam too), then come back here and tap <b>I've confirmed</b>.</p><button id="mfaVerified" class="primary" style="width:100%;margin-top:6px">I've confirmed</button>`, false);
      $('mfaVerified').onclick = async () => { try { await u.reload(); await u.getIdToken(true) } catch (x) {} if (u.emailVerified) $('mfaBtn').onclick(); else toast('Not confirmed yet. Open the link in the email first') };
      return;
    }
    mfaShow(`<p class="mfa-step">${reLogin(e) ? 'For safety, Google wants a fresh sign-in first. Sign out, sign in again, then tap this again.' : 'Couldn\u2019t start setup. Check your internet and try again.'}</p><p class="hint">Details: ${esc(String(m).slice(0, 120))}</p>`, false);
  }
};
$('mfaGo').onclick = async () => {
  const c = ($('mfaCode') && $('mfaCode').value || '').replace(/\s/g, ''); if (!codeOk(c)) { toast('Enter the 6-digit code'); return }
  try { await fbAuth.currentUser.multiFactor.enroll(TOTPx.enrollAssertion(mfaSecret, c), 'Google Authenticator'); mfaSecret = null; $('mfaSheet').classList.remove('open'); mfaLabel(); toast('Two-step sign-in is on \u2713') }
  catch (e) { toast((e && e.code || '').includes('invalid-verification-code') ? 'Wrong code. Use the newest code for Shani' : reLogin(e) ? 'Sign out and in again, then retry' : 'Couldn\u2019t confirm, try again') }
};
$('mfaClose').onclick = () => $('mfaSheet').classList.remove('open');
$('lgGo').onclick = () => lgDo(false);
$('lgNew').onclick = () => lgDo(true);
$('lgPass').addEventListener('keydown', e => { if (e.key === 'Enter') lgDo(false) });
$('lgForgot').onclick = async () => { const em = $('lgEmail').value.trim(); if (!em) { toast('Type your email first'); return } try { await fbAuth.sendPasswordResetEmail(em); toast('Reset link sent to ' + em) } catch (e) { toast(fbErr(e)) } };
$('acctBtn').onclick = async () => { if (S.get('shani:pushOn') === '1') await remOff(true); if (fbAuth) await fbAuth.signOut() };
/* ===== Reminders: "@ 3:00 PM" lines arrive as notifications even when Shani is closed (sent by a small GitHub job) ===== */
const PUSH_OK = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function devId(){ let d = S.get('shani:dev'); if (!d) { d = Math.random().toString(36).slice(2, 10); S.raw('shani:dev', d) } return d }
const b64u = x => { const b = atob((x + '='.repeat((4 - x.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)) };
function pushRefs(){ const u = fbAuth && fbAuth.currentUser; if (!u) return null; const c = firebase.firestore().collection('users').doc(u.uid).collection('push'); return { cfg: c.doc('cfg'), subs: c.doc('subs') } }
async function remOn(ask){
  try {
    if (!PUSH_OK) { if (ask) toast(isIOS && !standalone ? 'On iPhone: add Shani to the Home Screen first, then turn reminders on from there' : 'This browser can’t show reminders'); return false }
    const r = pushRefs(); if (!r) { if (ask) toast('Sign in first'); return false }
    if (Notification.permission !== 'granted') {
      if (!ask) return false;
      const p = await Notification.requestPermission();
      if (p !== 'granted') { toast('Notifications are blocked for Shani. Allow them in Settings'); return false }
    }
    const cfg = (await r.cfg.get()).data();
    if (!cfg || !cfg.pub) { if (ask) toast('Reminders are still being set up. Try again in 15 minutes'); return false }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && S.get('shani:pushPub') && S.get('shani:pushPub') !== cfg.pub) { await sub.unsubscribe(); sub = null }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(cfg.pub) });
    S.raw('shani:pushPub', cfg.pub); S.raw('shani:pushOn', '1');
    /* One entry per phone/computer: drop any older entry for this same device so a reminder arrives once */
    const upd = { [devId()]: { sub: JSON.stringify(sub), ua: navigator.userAgent.slice(0, 140), at: Date.now(), tz: myTz() } };
    try { const curDevs = ((await r.subs.get()).data() || {}).devices || {}; for (const [id, d] of Object.entries(curDevs)) { if (id === devId()) continue; try { if (JSON.parse(d.sub).endpoint === sub.endpoint) upd[id] = firebase.firestore.FieldValue.delete() } catch (x) {} } } catch (x) {}
    await r.subs.set({ devices: upd }, { merge: true });
    remLabel(); return true;
  } catch (e) { if (ask) toast('Couldn’t turn on reminders: ' + ((e && e.message) || 'try again')); return false }
}
async function remOff(quiet){
  try {
    const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe();
    const r = pushRefs(); if (r) await r.subs.set({ devices: { [devId()]: firebase.firestore.FieldValue.delete() } }, { merge: true });
  } catch (e) {}
  S.del('shani:pushOn'); remLabel(); if (!quiet) toast('Reminders off on this device');
}
/* After signing in: turn reminders back on by itself; if the phone needs your OK, ask with a pop-up */
async function autoRem(){
  if (!PUSH_OK || !(fbAuth && fbAuth.currentUser)) return;
  if (S.get('shani:pushOn') === '1' || Notification.permission === 'granted') { remOn(false); return }
  if (Notification.permission === 'default' && !(isIOS && !standalone)) $('remAsk').classList.add('open');
}
function remLabel(){ $('remBtn').textContent = S.get('shani:pushOn') === '1' && PUSH_OK && Notification.permission === 'granted' ? 'Reminders on this device: On ✓ (tap to turn off)' : 'Turn on reminders (works with Shani closed)' }
$('remAskNo').onclick = () => $('remAsk').classList.remove('open');
$('remAskYes').onclick = async () => { $('remAsk').classList.remove('open'); if (await remOn(true)) toast('Reminders on \u2713') };
$('remBtn').onclick = async () => { if (S.get('shani:pushOn') === '1' && PUSH_OK && Notification.permission === 'granted') return remOff(); if (await remOn(true)) toast('Reminders on: "@ 3:00 PM" lines will notify you') };

function startSync(uid){
  const col = firebase.firestore().collection('users').doc(uid).collection('shani');
  syncCol = {
    doc: d => { const r = col.doc(d); return { update: b => r.set(b, { merge: true }), set: b => r.set(b, { merge: true }), get: () => r.get() } },
    get: () => col.get()
  };
  let first = true; syncReady = false; setSync('wait');
  const slow = setTimeout(() => { if (!syncReady) setSync('off') }, 15000);
  unsub = col.onSnapshot(snap => {
    applyRemote(snap.docs);
    if (first && !snap.metadata.fromCache) {
      first = false; clearTimeout(slow); syncReady = true;
      const remote = {}; for (const d of snap.docs) { const x = d.data(); if (x && x.kv) for (const k of Object.keys(x.kv)) remote[k] = 1 }
      for (const k of S.keys()) if (!LOCAL_ONLY(k) && !remote[k]) { if (!stamps[k]) stamps[k] = 1; pendingKeys.add(k) }
      saveStamps(); setSync(pendingKeys.size ? 'pending' : 'ok'); pushNow(); setTimeout(dailySync, 4000);
    }
  }, () => { clearTimeout(slow); setSync('off') });
}
(async () => {
  try {
    /* Sync starts just after the page is on screen, so opening never waits for it */
    await new Promise(r => requestAnimationFrame(() => (window.requestIdleCallback || setTimeout)(r, { timeout: 700 })));
    await loadJs(FBV + 'firebase-app-compat.js');
    await Promise.all([loadJs(FBV + 'firebase-auth-compat.js'), loadJs(FBV + 'firebase-firestore-compat.js')]);
    firebase.initializeApp(FB);
    fbAuth = firebase.auth();
    fbAuth.onAuthStateChanged(u => {
      setAcct(u);
      if (unsub) { unsub(); unsub = null } syncCol = null; syncReady = false;
      if (u) { const prev = S.get('shani:uid'); if (prev && prev !== u.uid) wipeLocal(); S.raw('shani:uid', u.uid); unlock(); if (prev !== u.uid) load(); startSync(u.uid); remLabel(); setTimeout(autoRem, 2500) }
      else { setSync('off'); if (S.get('shani:uid')) wipeLocal(); lock(); load() }
    });
  } catch (e) { setSync('off') }
})();
$('syncNow').onclick = () => fullSync(true);
/* ===== Daily full sync: once a day (and on opening after a gap) pull everything and push anything missing ===== */
async function fullSync(manual){
  if (!syncCol) { if (manual) toast('Sync isn’t available here: saved on this device'); return }
  setSync('pending');
  try {
    const snap = await syncCol.get(); applyRemote(snap.docs); syncReady = true;
    const remote = {}; for (const d of snap.docs) { const x = d.data(); if (x && x.kv) for (const [k, v] of Object.entries(x.kv)) remote[k] = { v, u: (x.u && +x.u[k]) || 1 } }
    for (const k of S.keys()) { if (LOCAL_ONLY(k)) continue; const r = remote[k]; if (!r || (r.v !== S.get(k) && (stamps[k] || 1) >= r.u)) { if (!stamps[k]) stamps[k] = 1; pendingKeys.add(k) } }
    saveStamps(); await pushNow();
    S.raw('shani:lastFull', String(Date.now()));
    setSync(pendingKeys.size ? 'pending' : 'ok'); load();
    if (manual) toast(`Synced · ${dayCount()} days`);
  } catch (e) { setSync('off'); if (manual) toast('Couldn’t reach sync, try again') }
}
function dailySync(){ const last = +(S.get('shani:lastFull') || 0); if (syncCol && Date.now() - last > 20 * 3600e3) fullSync(false) }
document.addEventListener('visibilitychange', () => { if (!document.hidden) dailySync() });
setInterval(dailySync, 3600e3);

/* ===== Search: words across all days, within a date range ===== */
const sq = $('sq'), sFrom = $('sFrom'), sTo = $('sTo'), sRes = $('sRes');
let sTimer = null;
function setRange(kind){
  const t = today(); let a = null, b = t;
  if (kind === '15') a = addDays(t, -14);
  else if (kind === 'month') a = new Date(t.getFullYear(), t.getMonth(), 1);
  else if (kind === 'year') a = new Date(t.getFullYear(), 0, 1);
  else if (kind === 'all') { a = null; b = null }
  sFrom.value = a ? key(a) : ''; sTo.value = b ? key(b) : '';
  document.querySelectorAll('.schips button').forEach(x => x.classList.toggle('on', x.dataset.r === kind));
  runSearch();
}
function runSearch(){
  const terms = sq.value.toLowerCase().split(/\s+/).filter(Boolean);
  const from = sFrom.value || '0000-00-00', to = sTo.value || '9999-99-99';
  if (!terms.length) { sRes.innerHTML = '<p class="hint">Type a word, for example beard, Polycab or gym. Use the dates to narrow it down.</p>'; return }
  const saved = new Set(S.keys().filter(k => k.startsWith('shani:d:')).map(k => k.slice(8)));
  /* Upcoming days that aren't written yet still have fast days and repeats (birthdays, monthly items) */
  const virt = {};
  const addV = (d, line) => { if (saved.has(d) || d < from || d > to) return; (virt[d] = virt[d] || []).push(line) };
  const foodLine = (tpl().split('\n').find(l => FOOD.test(l.trim())) || '2 PM - Midnight (Food)').trim();
  if (!simpleLayout()) for (const [d, f] of Object.entries(FASTS)) addV(d, foodLine + ' · ' + f);
  const rl = reps(), t0 = today(), endR = to < '9999' ? (() => { const [a, b, c] = to.split('-').map(Number); return new Date(a, b - 1, c) })() : addDays(t0, 365);
  if (rl.length) for (let d = t0; key(d) <= key(endR) && dayDiff(d, t0) <= 1100; d = addDays(d, 1)) for (const r of rl) if (repDue(r, d)) addV(key(d), r.t);
  const keys = [...new Set([...saved].filter(d => d >= from && d <= to).concat(Object.keys(virt)))].sort().reverse();
  let html = '', days = 0, hits = 0;
  const re = new RegExp('(' + terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
  for (const d of keys) {
    const isV = !saved.has(d);
    const lines = (isV ? virt[d].join('\n') : (S.get('shani:d:' + d) || '')).split('\n').filter(l => { const L = l.toLowerCase(); return terms.every(t => L.includes(t)) });
    if (!lines.length) continue;
    days++; hits += lines.length;
    if (hits > 600) break;
    const [y, m, dd] = d.split('-').map(Number), dt = new Date(y, m - 1, dd);
    html += `<button class="sday" data-d="${d}"><span class="sdate">${DAY[dt.getDay()].slice(0, 3)}, ${dd} ${MON[m - 1]} ${y}${isV ? ' · upcoming' : ''}</span>${lines.slice(0, 8).map(l => `<span class="sline">${esc(l.trim()).replace(re, '<mark>$1</mark>')}</span>`).join('')}${lines.length > 8 ? `<span class="sline more">+${lines.length - 8} more</span>` : ''}</button>`;
  }
  sRes.innerHTML = days ? `<p class="hint">${hits} match${hits === 1 ? '' : 'es'} on ${days} day${days === 1 ? '' : 's'}</p>` + html : '<p class="hint">Nothing found in this period.</p>';
}
function openSearch(){ $('backSearch').hidden = true; menu.classList.remove('open'); $('searchSheet').classList.add('open'); runSearch(); setTimeout(() => sq.focus(), 60) }
sq.addEventListener('input', () => { clearTimeout(sTimer); sTimer = setTimeout(runSearch, 150) });
sFrom.addEventListener('change', () => { document.querySelectorAll('.schips button').forEach(x => x.classList.remove('on')); runSearch() });
sTo.addEventListener('change', () => { document.querySelectorAll('.schips button').forEach(x => x.classList.remove('on')); runSearch() });
document.querySelectorAll('.schips button').forEach(b => b.onclick = () => setRange(b.dataset.r));
let sScroll = 0;
sRes.addEventListener('click', e => { const b = e.target.closest('.sday'); if (!b) return; const [y, m, d] = b.dataset.d.split('-').map(Number); sScroll = sRes.scrollTop; closeSheets(); fromSearch = true; go(0, new Date(y, m - 1, d)); fromSearch = false; $('backSearch').hidden = false });
$('backSearch').onclick = () => { $('backSearch').hidden = true; $('searchSheet').classList.add('open'); runSearch(); setTimeout(() => { sRes.scrollTop = sScroll }, 30) };
$('searchBtn').onclick = openSearch;
$('openSearch').onclick = openSearch;
$('sClose').onclick = () => $('searchSheet').classList.remove('open');
document.addEventListener('keydown', e => { if ((e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f')) && document.activeElement !== page && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') { e.preventDefault(); openSearch() } });


/* Hand over the keys changed before this part arrived, then track changes directly */
{ const q = window._nlq || []; window._nlq = null; window.noteLocal = trackLocal; q.forEach(trackLocal) }
/* One-time: run a full sync on the next sign-in, so anything saved while part 2 failed to start (6 Dec) is sent */
try { if (!localStorage.getItem('fx37')) { localStorage.setItem('fx37', '1'); S.raw('shani:lastFull', '0') } } catch (e) {}

/* ===== Friends: sign-up with an invite code, simple page, welcome pages ===== */
async function signUp(em, pw){
  const inv = $('lgInvite');
  if (inv.hidden) { inv.hidden = false; inv.focus(); $('loginHint').textContent = 'Enter the invite code you were given, then tap Create account again.'; return }
  const code = inv.value.trim().toUpperCase().replace(/\s+/g, '');
  if (code.length < 6) { toast('Enter the invite code'); return }
  let u;
  try { u = (await fbAuth.createUserWithEmailAndPassword(em, pw)).user } catch (e) { toast(fbErr(e)); return }
  try { await firebase.firestore().doc('members/' + u.uid).set({ code, at: Date.now() }) }
  catch (e) { try { await u.delete() } catch (x) {} toast('That invite code isn’t valid. Ask your friend for a new one.'); return }
  $('lgPass').value = ''; inv.value = ''; inv.hidden = true; $('loginHint').textContent = '';
  S.raw('shani:uid', u.uid);
  S.set('shani:layout', 'simple'); S.set('shani:rep', '[]');
  setFriendTpl(['Drink 3 litres of water', 'Exercise 30 minutes', 'Read 10 pages']);
  setTimeout(() => { if (unsub) { unsub(); unsub = null } startSync(u.uid); load(); openWelcome(true) }, 400);
}
function setFriendTpl(habits){
  const t = `{date} || _/5\n——— Quotation ———\n\n————————————————\n——— Work ———\n\n\n————————————————\n——— Personal ———\n\n\n————————————————\n${habits.join('\n')}\n————————————————`;
  S.set('shani:tpl', t); S.set('shani:tplsun', t);
}
const WL = [
  ['Welcome to Shani', 'Shani is your daily diary and to-do list. Every day has its own page.<br><br>It saves by itself and syncs between your phone and laptop.<br><br>Swipe left or right (or tap the arrows) to change the day. Tap the date to open the calendar.'],
  ['Your page', 'Each page has four boxes:<br><br><b>Quotation</b> · a line that inspires you<br><b>Work</b> · your work tasks<br><b>Personal</b> · your personal tasks<br><b>Daily list</b> · things you do every day<br><br>Just type, like in a notebook. The five circles under the date let you score your day out of 5.'],
  ['Marks', 'Type a mark at the end of a line:<br><br><b>₹</b> = done · the circle fills<br><b>X</b> = not done<br><b>#</b> = started, not finished<br><br>The circle on the left shows the mark. Finished tasks move down by themselves, open ones stay on top.'],
  ['Moving, search, reminders', 'Put <b>X</b> or <b>#</b> on a task and Shani asks which day to send it to.<br><br>Hold <b>⋮⋮</b> on the left of a line to drag it up or down.<br><br>The search button finds any word on any day.<br><br>Write <b>@ 4:00 PM</b> at the end of a line for a reminder (turn reminders on in the menu).<br><br>Every Monday a short weekly review shows how your week went.'],
  ['Your daily list', 'Write the things you want to do every day, one per line. 3 to 5 is a good start. You can change them any time from the menu (Edit template).<textarea id="wlHabits" rows="6" style="width:100%;margin-top:10px;font-size:16px"></textarea>']
];
let wlI = 0, wlFirst = false;
function openWelcome(first){ wlFirst = !!first; wlI = 0; drawWelcome(); $('welcomeSheet').classList.add('open') }
function drawWelcome(){
  const [h, b] = WL[wlI];
  $('wlBody').innerHTML = `<h2>${h}</h2><p class="hint" style="font-size:16px;line-height:1.55;color:var(--ink)">${b}</p>`;
  if (wlI === WL.length - 1) { const tp = parseDay0(tpl().replace(/\{date\}/g, 'x')); $('wlHabits').value = tp.dm.join('\n') }
  $('wlBack').style.visibility = wlI ? 'visible' : 'hidden';
  $('wlNext').textContent = wlI === WL.length - 1 ? (wlFirst ? 'Start using Shani' : 'Save') : 'Next';
  $('wlStep').textContent = `${wlI + 1} of ${WL.length}`;
}
$('wlBack').onclick = () => { if (wlI) { wlI--; drawWelcome() } };
$('wlNext').onclick = () => {
  if (wlI < WL.length - 1) { wlI++; drawWelcome(); return }
  const hs = $('wlHabits').value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 12);
  if (!hs.length) { toast('Write at least one thing for your daily list'); return }
  setFriendTpl(hs);
  /* today's page, if not written yet, picks up the new daily list */
  const k = 'shani:d:' + key(today()), t = S.get(k); if (t !== null && parseDay0(t).others.every(l => !l)) S.del(k);
  $('welcomeSheet').classList.remove('open'); if (key(cur) === key(today())) load(); else go(0, today()); toast('All set. Enjoy Shani');
};
$('helpBtn').onclick = () => { menu.classList.remove('open'); openWelcome(false) };
/* Invite codes: only the owner's account can make or see them (checked by the database rules) */
let isOwner = null;
async function ownerCheck(){
  if (isOwner !== null || !fbAuth || !fbAuth.currentUser) { $('inviteBtn').hidden = !isOwner; return }
  try { await firebase.firestore().collection('invites').limit(1).get(); isOwner = true } catch (e) { isOwner = false }
  $('inviteBtn').hidden = !isOwner;
}
async function drawInvites(){
  const box = $('invList'); box.innerHTML = '<p class="hint">Loading…</p>';
  try {
    const snap = await firebase.firestore().collection('invites').get();
    box.innerHTML = snap.empty ? '<p class="hint">No codes yet.</p>' : snap.docs.map(d => `<div class="rv-row"><b style="letter-spacing:2px">${esc(d.id)}</b><span><button data-c="${esc(d.id)}" class="invShare">Share</button> <button data-c="${esc(d.id)}" class="invDel">Remove</button></span></div>`).join('');
    box.querySelectorAll('.invDel').forEach(b => b.onclick = async () => { await firebase.firestore().doc('invites/' + b.dataset.c).delete(); drawInvites() });
    box.querySelectorAll('.invShare').forEach(b => b.onclick = () => shareInvite(b.dataset.c));
  } catch (e) { box.innerHTML = '<p class="hint">Couldn’t load codes. Check internet.</p>' }
}
function shareInvite(code){
  const msg = `Join me on Shani, my daily diary and to-do app: https://myshani.github.io

Your invite code: ${code}

1. Open the link, type your email and a password, tap "Create account", enter the code, and tap "Create account" again.
2. Add it to your home screen so it works like an app:
   • iPhone: open the link in Safari → tap Share (square with arrow) → "Add to Home Screen" → Add.
   • Android: open the link in Chrome → tap ⋮ (top right) → "Add to Home screen" or "Install app" → Install.

Your diary is private: it's stored encrypted, and only your account can open it in Shani. Other users can't see it.`;
  if (navigator.share) navigator.share({ text: msg }).catch(() => {});
  else navigator.clipboard.writeText(msg).then(() => toast('Invite copied'), () => toast(code));
}
$('inviteBtn').onclick = () => { menu.classList.remove('open'); $('inviteSheet').classList.add('open'); drawInvites() };
$('invClose').onclick = () => $('inviteSheet').classList.remove('open');
$('invNew').onclick = async () => {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(8));
  const code = [...r].map(x => A[x % A.length]).join('');
  try { await firebase.firestore().doc('invites/' + code).set({ at: Date.now() }); drawInvites(); shareInvite(code) } catch (e) { toast('Couldn’t make a code, check internet') }
};

/* Time zone for reminders: each device tells the reminder service its current time zone, so "@ 4:00 PM" means 4 PM where that device is */
function myTz(){ try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata' } catch (e) { return 'Asia/Kolkata' } }
async function sendTz(){
  try {
    if (S.get('shani:pushOn') !== '1' || !fbAuth || !fbAuth.currentUser) return;
    const tz = myTz(); if (localStorage.getItem('tzSent') === tz) return;
    await firebase.firestore().doc(`users/${fbAuth.currentUser.uid}/push/subs`).set({ devices: { [devId()]: { tz } } }, { merge: true });
    localStorage.setItem('tzSent', tz);
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) sendTz() });
setTimeout(sendTz, 6000);
