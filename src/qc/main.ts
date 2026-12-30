// The QC tablet app: every screen. Rules in logic.mjs, sending in sync.ts, storage in store.ts.
import qrcode from 'qrcode-generator';
import { allowPlace, drawing, drop, onChange, retry, s, save, signIn, signOut, start, sync, VERSION } from './sync';
import { configured, getFile } from './door';
import * as store from './store';
import * as L from './logic.mjs';
import { enter, leave, only, practice } from './mode';
import * as trial from './practice';
import type { Data, Drawing, Issue, Item, Line, Piece, Stage } from './store';

const app = document.getElementById('app')!;
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const today = () => L.dayOf(Date.now());
const day = (d: string | null | undefined) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
const time = (t: string) => new Date(t).toLocaleString('en-GB', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const mm = (z: (number | string)[]) => `${z.map(Number).join(' × ')} mm`;
const plural = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const I: Record<string, string> = {
  tasks: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2', items: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', schedule: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', issues: 'M12 4l9 16H3zM12 10v4M12 17h.01',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16', back: 'M15 6l-6 6 6 6', next: 'M9 6l6 6-6 6', camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', pin: 'M12 21s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', check: 'M5 12.5l4.5 4.5L19 7.5', cloud: 'M7 18a4 4 0 0 1 0-8 6 6 0 0 1 11.5 1.5A3.5 3.5 0 0 1 18 18z', x: 'M6 6l12 12M18 6 6 18', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
};
const icon = (n: string, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${I[n]}"/></svg>`;
const chip = (text: string, tone = '') => `<span class="chip ${tone}">${esc(text)}</span>`;

// ---------- where we are ----------
const path = () => location.hash.replace(/^#/, '').split('/').map(decodeURIComponent);
const go = (h: string) => { location.hash = h; };
const item = (id?: string) => s.data?.items.find((i) => i.id === id);
const pieceOf = (id?: string): { item: Item; piece: Piece } | null => { for (const i of s.data?.items ?? []) { const p = i.pieces.find((x) => x.id === id); if (p) return { item: i, piece: p }; } return null; };
const link = (h: string, body: string, cls = 'row') => `<a class="${cls}" href="#${h}">${body}</a>`;
const missing = () => `<section class="card"><h2>Not on the list</h2><p>This is not part of a running order any more.</p><a class="btn" href="#tasks">Back to tasks</a></section>`;

// ---------- screens ----------
function tasksScreen(d: Data) {
  const t = L.tasks(d.items, d.issues, today()) as any[];
  const by = (g: string) => t.filter((x) => x.group === g);
  const late = (due: string | null) => (!due ? '' : due < today() ? chip(`${plural(L.daysBetween(due, today()), 'day')} late`, 'bad') : due === today() ? chip('Today', 'warn') : chip(day(due)));
  const row = (x: any) => {
    const i: Item = x.item, sub = `${esc(i.name)} · ${esc(i.jo)}`;
    if (x.kind === 'repair') return link(`issue/${x.issue.id}`, `<span class="grow"><b>Check the repair: ${esc(i.code)}</b><small>${sub}</small><small>${esc(x.issue.what)}</small></span>${late(x.due)}${icon('next')}`);
    if (x.kind === 'final') return link(x.count > 1 ? `item/${i.id}` : `piece/${x.piece.id}`, `<span class="grow"><b>Final check: ${esc(i.code)}</b><small>${sub}</small><small>Finishing is done. ${plural(x.count, 'piece')} to check.</small></span>${chip('Ready', 'warn')}${icon('next')}`);
    if (x.kind === 'stage') return link(`stage/${i.id}/${x.stage.stage}`, `<span class="grow"><b>${esc((L.STAGE as any)[x.stage.stage])}: ${esc(i.code)}</b><small>${sub}</small><small>Workshop reports ${esc((L.STATE as any)[x.stage.state].toLowerCase())}. ${x.stage.seen ? `Last seen ${time(x.stage.seen.at)}.` : 'Not seen by QC yet.'}</small></span>${late(x.stage.state === 'done' ? null : x.due)}${icon('next')}`);
    return link(`data/${i.id}`, `<span class="grow"><b>Read the drawing: ${esc(i.code)}</b><small>${sub}</small><small>${esc(differWords(i))}</small></span>${icon('next')}`);
  };
  const part = (title: string, rows: any[], sub: string) => (rows.length ? `<section class="card list"><h2>${title} <span>${rows.length}</span></h2><p>${sub}</p>${rows.map(row).join('')}</section>` : '');
  return `<h1>Tasks</h1><p class="lead">${esc(d.me.name)}, ${day(today())}</p>${practice ? '<div id="steps"></div>' : ''}
    ${part('Check now', by('now'), 'Finished pieces and repairs that are due.')}
    ${part('With the head of production', by('stage'), 'Look at the work together and agree on the date. Production keeps going.')}
    ${part('Does the data match?', by('data'), 'The order and the newest drawing are not the same. Read the sizes on the drawing.')}
    ${t.length ? '' : '<section class="card"><h2>Nothing to do now</h2><p>New tasks come when finishing is done or a repair is due.</p></section>'}`;
}
const stateChip = (i: Item) => {
  const n = (x: string) => i.pieces.filter((p) => p.state === x).length;
  if (n('repair')) return chip(`${n('repair')} to repair`, 'bad');
  if (i.pieces.length && n('passed') === i.pieces.length) return chip('Passed', 'ok');
  if (L.readyForQc(i)) return chip('Ready for QC', 'warn');
  const c = L.currentStage(i) as Stage | null; return chip(c ? (L.STAGE as any)[c.stage] : 'Not started');
};
/** What there is to try, with a tick for what was done. */
async function practiceSteps() {
  const did = await trial.done(), box = document.getElementById('steps'); if (!box) return;
  const STEPS: [string, string, string, string][] = [
    ['sizes', 'Compare the data', 'BW-310 has a newer drawing. Open R4, read the sizes and save them.', 'data/try-3'], ['stage', 'Check with the head of production', 'Look at the assembly of BW-301 together and agree on a finish date.', 'stage/try-2/assembly'],
    ['check-rework', 'Find a wrong size', 'Measure chair BW-316, piece 1, and write a height of 865. The app asks for a repair date.', 'measure/try-1-1'], ['recheck', 'Check a repair', 'CA-103, piece 2: the scratch should be gone today.', 'issue/try-issue'],
    ['check-pass', 'Pass a piece', 'Quick check of CA-103, piece 3. Its label comes next.', 'check/try-4-3'], ['issue', 'Report an issue', 'Something wrong with the whole order? Report it from the item.', 'report/try-2']];
  const n = STEPS.filter(([k]) => did.includes(k)).length;
  box.innerHTML = `<section class="card list"><h2>Practice day <span>${n} of ${STEPS.length}</span></h2><p>${n === STEPS.length ? 'You did every step. Start over in Account whenever you like.' : 'Do these in any order, or just use the app.'}</p>${STEPS.map(([k, t, x, h]) => link(h, `<i class="done ${did.includes(k) ? 'on' : ''}">${did.includes(k) ? icon('check', 18) : ''}</i><span class="grow"><b>${t}</b><small>${x}</small></span>${did.includes(k) ? chip('Done', 'ok') : icon('next')}`)).join('')}</section>`;
}
let query = '';
function itemsScreen(d: Data) {
  const runs = [...new Set(d.items.map((i) => i.run))];
  return `<h1>Items</h1><label class="field"><span>Find an item or piece</span><input id="q" type="search" value="${esc(query)}" placeholder="BW-316, chair, JO-2612-03" autocomplete="off"></label>
    ${runs.map((r) => { const l = d.items.filter((i) => i.run === r); return `<section class="card list" data-run><h2>${esc(r)} <span>${l.length}</span></h2>${l.map((i) => link(`item/${i.id}`, `<span class="grow"><b>${esc(i.code)} ${esc(i.name)}</b><small>${esc(i.jo)} · ${plural(i.qty, 'piece')} · ${mm(i.use?.size ?? i.order)}</small></span>${i.differs.length && !i.settled ? chip('Data differs', 'warn') : ''}${stateChip(i)}${icon('next')}`)).join('')}</section>`; }).join('')}
    <p id="none" hidden>No item with that name.</p>`;
}
function filterItems() {
  let any = false; const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  app.querySelectorAll<HTMLElement>('[data-run]').forEach((c) => { let n = 0; c.querySelectorAll<HTMLElement>('.row').forEach((r) => { const on = words.every((w) => r.textContent!.toLowerCase().includes(w)); r.hidden = !on; if (on) n++; }); c.hidden = !n; any ||= n > 0; });
  const none = document.getElementById('none'); if (none) none.hidden = any;
}
function differWords(i: Item) {
  const newest = i.drawings.find((g) => g.newest);
  return [i.differs.includes('revision') ? `The order uses drawing R${i.rev}, the newest is R${newest?.rev}` : '', i.differs.includes('drawing') ? 'the size on the drawing differs from the order' : '', i.differs.includes('product') ? 'the size in the product list differs from the order' : ''].filter(Boolean).join('; ').replace(/^./, (c) => c.toUpperCase()) + '.';
}
const PIECE = { waiting: ['Waiting', ''], repair: ['Needs repair', 'bad'], passed: ['Passed', 'ok'] } as const;
function itemScreen(i: Item) {
  const g = L.drawingOf(i) as Drawing | null, iss = s.data!.issues.filter((x) => x.item === i.id);
  return `${back('items', 'Items')}<h1>${esc(i.code)} ${esc(i.name)}</h1><p class="lead">${esc(i.jo)} · ${esc(i.run)} · ${plural(i.qty, 'piece')}</p>
    <section class="card"><h2>Order and drawing</h2><dl><dt>Size to check</dt><dd>${mm(i.use?.size ?? i.order)}</dd><dt>Drawing</dt><dd>${g ? `R${g.rev ?? '?'}` : 'None'}${i.use ? ', chosen by the lead' : ', from the order'}</dd></dl>
      ${i.differs.length ? `<p class="note ${i.settled ? '' : 'warn'}">${i.settled ? `The lead decided what to use.${i.use?.note ? ` ${esc(i.use.note)}` : ''}` : esc(differWords(i))}</p>` : ''}
      <div class="btns">${g ? `<a class="btn" href="#drawing/${i.id}/${g.id}">Open drawing</a>` : ''}<a class="btn" href="#data/${i.id}">Compare data</a></div></section>
    <section class="card list"><h2>Pieces <span>${i.pieces.length}</span></h2>${i.pieces.map((p) => link(`piece/${p.id}`, `<span class="grow"><b>Piece ${p.no} of ${i.qty}</b><small>${esc(p.code)}</small></span>${chip(...(PIECE[p.state] as unknown as [string, string]))}${icon('next')}`)).join('')}
      <a class="btn" href="#labels/${i.id}">${icon('print', 18)} Print labels</a></section>
    <section class="card list"><h2>Production</h2>${i.stages.map((x) => link(`stage/${i.id}/${x.stage}`, `<span class="grow"><b>${(L.STAGE as any)[x.stage]}</b><small>${x.to ? `Planned ${day(x.from)} to ${day(x.to)}` : 'No dates in the schedule'}</small>${x.seen ? `<small>Seen ${time(x.seen.at)} with ${esc(x.seen.with)}${x.seen.finish_on ? `, finish ${day(x.seen.finish_on)}` : ''}</small>` : ''}</span>${chip((L.STATE as any)[L.stageNow(x)], L.stageNow(x) === 'done' ? 'ok' : '')}${icon('next')}`)).join('')}</section>
    ${iss.length ? `<section class="card list"><h2>Issues <span>${iss.length}</span></h2>${iss.map(issueRow).join('')}</section>` : ''}
    <a class="btn wide" href="#report/${i.id}">Report an issue</a>`;
}
const back = (h: string, name: string) => `<a class="back" href="#${h}">${icon('back', 20)} ${esc(name)}</a>`;
function dataScreen(i: Item) {
  const g = i.drawings.find((x) => x.newest) ?? (L.drawingOf(i) as Drawing | null), d = i.drawing?.size, o = i.order;
  const line = (name: string, k: 0 | 1 | 2) => { const v = [o[k], d?.[k], i.product?.[k]].map((x) => (x == null ? null : Number(x))), known = v.filter((x) => x != null); return `<tr><th scope="row">${name}</th>${v.map((x) => `<td>${x ?? '<span class="muted">Not read</span>'}</td>`).join('')}<td>${known.length < 2 ? '' : new Set(known).size === 1 ? chip('Same', 'ok') : chip('Differs', 'warn')}</td></tr>`; };
  return `${back(`item/${i.id}`, i.code)}<h1>Compare data</h1><p class="lead">${esc(i.code)} ${esc(i.name)}, ${esc(i.jo)}</p>
    ${i.differs.length ? `<p class="note ${i.settled ? '' : 'warn'}">${i.settled ? `The lead decided: ${mm(i.use!.size)}.${i.use?.note ? ` ${esc(i.use.note)}` : ''}` : `${esc(differWords(i))} The lead decides which one counts.`}</p>` : '<p class="note ok">Everything that is known is the same.</p>'}
    <section class="card"><div class="scroll"><table><thead><tr><td></td><th>Order</th><th>Drawing</th><th>Product list</th><td></td></tr></thead><tbody>${line('Length', 0)}${line('Width', 1)}${line('Height', 2)}<tr><th scope="row">Drawing</th><td>${i.rev ? `R${i.rev}` : ''}</td><td>${g?.rev ? `R${g.rev}` : ''}</td><td></td><td>${i.differs.includes('revision') ? chip('Differs', 'warn') : chip('Same', 'ok')}</td></tr></tbody></table></div>
      <p class="muted">Sizes in mm. Length and width may stand the other way round.</p>
      <div class="btns">${i.drawings.map((x) => `<a class="btn" href="#drawing/${i.id}/${x.id}">Open R${x.rev ?? '?'}${x.newest ? ', newest' : ', in the order'}</a>`).join('')}</div></section>
    <form class="card" data-form="sizes" data-id="${i.id}" data-drawing="${g?.id ?? ''}"><h2>Sizes on the drawing${g?.rev ? ` R${g.rev}` : ''}</h2><p>${i.drawing ? `Read by ${esc(i.drawing.by)}, ${time(i.drawing.at)}.` : 'Open the drawing and write the three overall sizes.'}</p>
      <div class="three">${['Length', 'Width', 'Height'].map((n, k) => `<label class="field"><span>${n}, mm</span><input name="d${k}" inputmode="decimal" required value="${d ? Number(d[k]) : ''}"></label>`).join('')}</div>
      <p class="err" role="alert"></p><button class="btn accent">Save sizes</button></form>`;
}
async function drawingScreen(i: Item, gid: string) {
  const g = i.drawings.find((x) => x.id === gid);
  app.querySelector('main')!.innerHTML = `<button class="back" data-do="back">${icon('back', 20)} Back</button><div class="between"><h1>Drawing R${g?.rev ?? '?'}</h1><div class="btns"><button class="btn" data-zoom="0.7" aria-label="Smaller">−</button><button class="btn" data-zoom="1.4" aria-label="Larger">+</button></div></div><p class="lead">${esc(i.code)} ${esc(i.name)}${g?.newest ? ', newest drawing' : ', drawing of the order'}</p><div class="pdf" id="pdf" tabindex="0"><p>Opening the drawing…</p></div>`;
  const box = document.getElementById('pdf')!;
  try {
    const b = g?.file ? await drawing(g.file) : null;
    if (!b) { box.innerHTML = '<p>This drawing is not on the tablets yet. Ask your lead to send the drawings from the workspace.</p>'; return; }
    const { showPdf } = await import('./pdf'); const zoom = await showPdf(box, b);
    app.querySelectorAll<HTMLElement>('[data-zoom]').forEach((x) => { x.onclick = () => zoom(Number(x.dataset.zoom)); });
  } catch { box.innerHTML = '<p>The drawing could not be opened. Connect to the internet and try again.</p>'; }
}
function stageScreen(i: Item, x: Stage) {
  const who = s.data!.items.flatMap((k) => k.stages).filter((k) => k.seen).sort((a, b) => b.seen!.at.localeCompare(a.seen!.at))[0]?.seen?.with ?? '';
  const now = L.stageNow(x), g = L.drawingOf(i) as Drawing | null;
  return `${back(`item/${i.id}`, i.code)}<h1>${(L.STAGE as any)[x.stage]} check</h1><p class="lead">${esc(i.code)} ${esc(i.name)}, ${esc(i.jo)}</p>
    <form data-form="stage" data-id="${i.id}" data-stage="${x.stage}" data-draft="stage-${i.id}-${x.stage}">
    <section class="card"><h2>1. The right drawing</h2><p>Work from ${g ? `R${g.rev ?? '?'}` : 'the drawing in the order'}, size ${mm(i.use?.size ?? i.order)}.</p>${i.differs.length && !i.settled ? `<p class="note warn">${esc(differWords(i))} Ask the lead before parts are cut.</p>` : ''}${g ? `<a class="btn" href="#drawing/${i.id}/${g.id}">Open drawing</a>` : ''}</section>
    <section class="card"><h2>2. Look at the work together</h2><p>The workshop reports: ${esc((L.STATE as any)[x.state].toLowerCase())}.${x.to ? ` Planned to finish ${day(x.to)}.` : ''}</p>${choice('state', 'What do you see?', [['todo', 'Not started'], ['doing', 'In progress'], ['done', 'Done']], now)}
      <label class="field"><span>Expected finish</span><input type="date" name="finish_on" value="${x.seen?.finish_on ?? ''}" min="${today()}"></label></section>
    ${photoCard('Photos', [])}
    <section class="card"><h2>3. Both agree</h2><label class="field"><span>Head of production</span><input name="with" required maxlength="80" value="${esc(who)}" autocomplete="off"></label>
      <label class="tick"><input type="checkbox" name="agreed"> The head of production saw this and agrees</label><label class="field"><span>Note</span><textarea name="note" rows="3" maxlength="1000"></textarea></label></section>
    <p class="err" role="alert"></p><button class="btn accent wide">Save</button></form>`;
}
const choice = (name: string, label: string, opts: [string, string][], v?: string) => `<fieldset class="choice"><legend>${label}</legend>${opts.map(([k, n]) => `<label><input type="radio" name="${name}" value="${k}"${k === v ? ' checked' : ''}><span>${n}</span></label>`).join('')}</fieldset>`;
function pieceScreen(i: Item, p: Piece) {
  const iss = s.data!.issues.filter((x) => x.piece === p.id), open = iss.some((x) => x.status === 'open'), again = p.state === 'passed';
  return `${back(`item/${i.id}`, i.code)}<h1>${esc(i.name)}, piece ${p.no} of ${i.qty}</h1><p class="lead">${esc(p.code)} · ${mm(i.use?.size ?? i.order)}</p>
    <section class="card"><h2 class="state ${PIECE[p.state][1]}">${PIECE[p.state][0]}</h2>
      <p>${p.last ? `Last: ${p.last.kind === 'full' ? 'full measuring' : 'quick check'} by ${esc(p.last.by)}, ${time(p.last.at)}.` : p.need === 'full' ? 'The first piece of every order is measured in full.' : 'A quick check is enough for this piece.'}</p>
      ${open ? '<p class="note bad">Check the repair of every open issue first.</p>' : `<div class="btns"><a class="btn ${again || p.need === 'quick' ? '' : 'accent'}" href="#measure/${p.id}">Full measuring</a>${p.need === 'quick' || p.full ? `<a class="btn ${again || p.need === 'full' ? '' : 'accent'}" href="#check/${p.id}">Quick check</a>` : ''}</div>`}</section>
    ${iss.length ? `<section class="card list"><h2>Issues <span>${iss.length}</span></h2>${iss.map(issueRow).join('')}</section>` : ''}
    <div class="btns"><a class="btn" href="#report/${i.id}/${p.id}">Report an issue</a><a class="btn" href="#labels/${i.id}">${icon('print', 18)} Print label</a></div>`;
}
const isOpen = (x: Issue) => x.status === 'open';
const SEV = { minor: 'Minor', major: 'Major', critical: 'Critical' };
function issueRow(x: Issue) {
  const i = item(x.item)!, p = i.pieces.find((k) => k.id === x.piece);
  const body = `<span class="grow"><b>${esc(x.what)}</b><small>${esc(i.code)}${p ? `, piece ${p.no}` : ''}${x.part ? ` · ${esc(x.part)}` : ''} · ${SEV[x.severity]}</small>${x.unsent ? '<small>Not sent yet</small>' : ''}</span>${isOpen(x) ? chip(x.due_on < today() ? `Due ${day(x.due_on)}` : day(x.due_on), x.due_on < today() ? 'bad' : x.due_on === today() ? 'warn' : '') : chip('Closed', 'ok')}`;
  return x.id.startsWith('wait-') ? `<div class="row">${body}</div>` : link(`issue/${x.id}`, body + icon('next'));
}
/** Good or Issue for every line of a check list. */
const lines = (l: Line[]) => l.map((q) => `<fieldset class="line"><legend>${esc(q.label)}</legend><div class="seg"><label><input type="radio" name="a_${q.key}" value="good"><span>Good</span></label><label class="iss"><input type="radio" name="a_${q.key}" value="issue"><span>Issue</span></label><label><input type="radio" name="a_${q.key}" value="na"><span>None here</span></label></div></fieldset>`).join('');
const photoCard = (title: string, shots: Line[]) => `<section class="card"><h2>${title}</h2><div class="shots" data-shots='${esc(JSON.stringify(shots))}'></div></section>`;
function checkScreen(i: Item, p: Piece, full: boolean) {
  const c = s.data!.conf, t = full ? i.targets : [], main = t.filter((x) => !/^p\d/.test(x.key)), parts = t.filter((x) => /^p\d/.test(x.key)), g = L.drawingOf(i) as Drawing | null;
  const num = (x: (typeof t)[number]) => `<div class="meas"><label for="m_${x.key}">${esc(x.label)}<small>${x.how === 'near' ? `${Number(x.target)} ± ${x.tol} ${x.unit}` : `at most ${x.tol} ${x.unit}`}${x.must ? '' : ', if you can measure it'}</small></label><input id="m_${x.key}" name="m_${x.key}" inputmode="decimal" autocomplete="off" aria-describedby="r_${x.key}"><output id="r_${x.key}"></output></div>`;
  return `${back(`piece/${p.id}`, `Piece ${p.no}`)}<h1>${full ? 'Full measuring' : 'Quick check'}</h1><p class="lead">${esc(i.code)} ${esc(i.name)}, piece ${p.no} of ${i.qty}</p>
    <form data-form="check" data-id="${p.id}" data-kind="${full ? 'full' : 'quick'}" data-draft="check-${p.id}-${full ? 'full' : 'quick'}">
    ${full ? `<section class="card"><div class="between"><h2>Measurements</h2>${g ? `<a class="btn small" href="#drawing/${i.id}/${g.id}">Drawing R${g.rev ?? '?'}</a>` : ''}</div>${i.differs.length && !i.settled ? `<p class="note warn">${esc(differWords(i))} These targets come from the order.</p>` : ''}${main.map(num).join('')}</section>
      ${parts.length ? `<section class="card"><details><summary><h2>Main parts <span>${parts.length}</span></h2></summary><p>Sizes from the order. Measure the parts you can reach.</p>${parts.map(num).join('')}</details></section>` : ''}
      <section class="card"><h2>Finish</h2>${lines(c.finish)}</section><section class="card"><h2>Fit and construction</h2>${lines(c.fit)}</section>` : `<section class="card"><h2>Inspection</h2>${lines(c.quick)}</section>`}
    ${photoCard('Photos', full ? c.shots.full : c.shots.quick)}
    <section class="card"><label class="field"><span>Note</span><textarea name="note" rows="3" maxlength="1000"></textarea></label>
      <div data-repair hidden><h2>This piece needs repair</h2><p data-bad></p><label class="field"><span>Repair by</span><input type="date" name="due_on" min="${today()}" value="${L.addDays(today(), c.repair_days)}"></label><label class="tick"><input type="checkbox" name="fail"> It cannot be repaired</label></div></section>
    <p class="err" role="alert"></p><button class="btn accent wide" data-submit>Pass</button></form>`;
}
function reportScreen(i: Item, p?: Piece) {
  return `${back(p ? `piece/${p.id}` : `item/${i.id}`, p ? `Piece ${p.no}` : i.code)}<h1>Report an issue</h1><p class="lead">${esc(i.code)} ${esc(i.name)}${p ? `, piece ${p.no} of ${i.qty}` : ', whole order'}</p>
    <form data-form="issue" data-id="${i.id}" data-piece="${p?.id ?? ''}" data-draft="issue-${p?.id ?? i.id}">
    <section class="card">${choice('part', 'Which part?', ['Frame', 'Top', 'Legs', 'Door or drawer', 'Seat or back', 'Finish', 'Other'].map((x) => [x, x]))}${choice('what', 'What is wrong?', ['Wrong size', 'Crack', 'Open joint', 'Wrong colour', 'Scratch or dent', 'Wobbly', 'Wrong or missing part', 'Other'].map((x) => [x, x]))}
      ${choice('severity', 'How serious?', [['minor', 'Minor'], ['major', 'Major'], ['critical', 'Critical']], 'major')}<p class="muted">Minor: fixed on the spot. Major: repaired, then checked again. Critical: unsafe or unusable.</p></section>
    ${photoCard('Photos', [{ key: 'whole', label: 'Whole piece' }, { key: 'close', label: 'Close-up with tape' }])}
    <section class="card"><label class="field"><span>Note for the workshop</span><textarea name="note" rows="3" maxlength="1000"></textarea></label><label class="field"><span>Repair by</span><input type="date" name="due_on" required min="${today()}" value="${L.addDays(today(), s.data!.conf.repair_days)}"></label></section>
    <p class="err" role="alert"></p><button class="btn accent wide">Save issue</button></form>`;
}
function issuesScreen(d: Data) {
  const open = d.issues.filter(isOpen).sort((a, b) => a.due_on.localeCompare(b.due_on)), shut = d.issues.filter((x) => !isOpen(x));
  return `<h1>Issues</h1>${open.length ? `<section class="card list"><h2>Open <span>${open.length}</span></h2>${open.map(issueRow).join('')}</section>` : '<section class="card"><h2>No open issues</h2><p>Report one from an item or a piece.</p></section>'}${shut.length ? `<section class="card list"><h2>Closed in the last 14 days <span>${shut.length}</span></h2>${shut.map(issueRow).join('')}</section>` : ''}`;
}
function issueScreen(x: Issue) {
  const i = item(x.item)!, p = i.pieces.find((k) => k.id === x.piece);
  return `${back(p ? `piece/${p.id}` : 'issues', p ? `Piece ${p.no}` : 'Issues')}<h1>${esc(x.what)}</h1><p class="lead">${esc(i.code)} ${esc(i.name)}${p ? `, piece ${p.no} of ${i.qty}` : ''}</p>
    <section class="card"><dl><dt>Status</dt><dd>${isOpen(x) ? `Open, repair by ${day(x.due_on)}` : `Closed by ${esc(x.closed_by)}, ${time(x.closed_at!)}`}</dd><dt>How serious</dt><dd>${SEV[x.severity]}</dd>${x.part ? `<dt>Part</dt><dd>${esc(x.part)}</dd>` : ''}<dt>Reported</dt><dd>${esc(x.by)}, ${time(x.at)}</dd>${x.note ? `<dt>Note</dt><dd>${esc(x.note)}</dd>` : ''}</dl>
      ${x.rechecks.map((r) => `<p class="note ${r.ok ? 'ok' : 'warn'}">${r.ok ? 'Repaired' : 'Not good yet'}, ${esc(r.by)}, ${time(r.at)}.${r.note ? ` ${esc(r.note)}` : ''}</p>`).join('')}
      ${x.photos.length ? `<div class="shots">${x.photos.map((f) => `<div class="shot" data-photo="${f.ready ? f.id : ''}"><span>${f.ready ? 'Loading…' : 'Not sent yet'}</span></div>`).join('')}</div>` : ''}</section>
    ${isOpen(x) ? `<form data-form="recheck" data-id="${x.id}" data-draft="recheck-${x.id}"><section class="card"><h2>Check the repair</h2>${choice('ok', 'Is it repaired well?', [['yes', 'Yes, close it'], ['no', 'Not yet']])}<div data-no hidden><label class="field"><span>New repair date</span><input type="date" name="due_on" min="${today()}" value="${L.addDays(today(), s.data!.conf.repair_days)}"></label></div><label class="field"><span>Note</span><textarea name="note" rows="2" maxlength="1000"></textarea></label></section>${photoCard('Photos after the repair', [{ key: 'after', label: 'After the repair' }])}<p class="err" role="alert"></p><button class="btn accent wide">Save</button></form>` : ''}`;
}
function scheduleScreen(d: Data) {
  const runs = [...new Set(d.items.map((i) => i.run))];
  return `<h1>Schedule</h1><p class="lead">Planned dates against what the workshop reports and QC saw.</p>${runs.map((r) => {
    const l = d.items.filter((i) => i.run === r), days = l.flatMap((i) => i.stages.flatMap((x) => [x.from, x.to])).filter((x): x is string => !!x).sort();
    if (!days.length) return `<section class="card list"><h2>${esc(r)} <span>${l.length}</span></h2><p>No dates per stage yet.${l[0].target_date ? ` The run is due ${day(l[0].target_date)}.` : ''}</p>${l.map((i) => link(`item/${i.id}`, `<span class="grow"><b>${esc(i.code)} ${esc(i.name)}</b></span>${stateChip(i)}${icon('next')}`)).join('')}</section>`;
    const from = days[0], to = [L.addDays(days[days.length - 1], 1), L.addDays(today(), 2)].sort()[1], span = L.daysBetween(from, to), pos = (x: string) => (L.daysBetween(from, x) / span) * 100;
    const late = (i: Item) => { const f = i.stages.map((x) => x.to).filter(Boolean).sort().pop(); return f && f < today() && !L.readyForQc(i) ? L.daysBetween(f, today()) : 0; };
    return `<section class="card list gantt"><h2>${esc(r)} <span>${l.length}</span></h2><div class="key"><span><i class="k component"></i>Components</span> <span><i class="k assembly"></i>Assembly</span> <span><i class="k finishing"></i>Finishing</span> <span><i class="k now"></i>Today</span></div>
      ${l.map((i) => link(`item/${i.id}`, `<span class="who"><b>${esc(i.code)}</b><small>${esc(i.name)}</small></span><span class="bars">${i.stages.filter((x) => x.from && x.to).map((x) => `<i class="bar ${x.stage} ${L.stageNow(x)}" style="left:${pos(x.from!)}%;width:${Math.max(2, pos(L.addDays(x.to!, 1)) - pos(x.from!))}%" title="${(L.STAGE as any)[x.stage]}, ${day(x.from)} to ${day(x.to)}, ${(L.STATE as any)[L.stageNow(x)]}"></i>`).join('')}<i class="today" style="left:${pos(today())}%"></i></span><span class="end">${late(i) ? chip(`${plural(late(i), 'day')} late`, 'bad') : stateChip(i)}</span>`)).join('')}<p class="muted">${day(from)} to ${day(to)}. A solid bar is done, a light bar is not.</p></section>`;
  }).join('')}`;
}
function accountScreen() {
  const wrong = s.acts.filter((a) => a.failed), wait = s.acts.length - wrong.length, NAME: Record<string, string> = { check: 'Check', issue: 'Issue', recheck: 'Repair check', stage: 'Production check', sizes: 'Sizes on the drawing' };
  return `<h1>Account</h1><section class="card"><h2>${esc(s.data!.me.name)}</h2><dl><dt>Tablet</dt><dd>${esc(s.tablet)}</dd><dt>Last sync</dt><dd>${s.raw ? time(s.raw.at) : ''}</dd><dt>Not sent yet</dt><dd>${plural(wait, 'form')}, ${plural(s.photos, 'photo')}</dd><dt>Version</dt><dd>${VERSION}</dd></dl><div class="btns"><button class="btn" data-do="sync">Sync now</button><button class="btn" data-do="out">Sign out</button></div></section>
    ${wrong.length ? `<section class="card list"><h2>Could not be saved <span>${wrong.length}</span></h2>${wrong.map((a) => `<div class="row"><span class="grow"><b>${NAME[a.type] ?? a.type}, ${time(a.at)}</b><small>${esc(a.failed)}</small></span><button class="btn small" data-retry="${a.n}">Try again</button><button class="btn small" data-drop="${a.n}">Delete</button></div>`).join('')}</section>` : ''}
    ${practice ? `<section class="card"><h2>Practice</h2><p>These orders are made up and stay on this tablet. Your lead and the workshop see nothing of it.</p><div class="btns"><button class="btn" data-do="over">Start over</button>${only ? '' : '<button class="btn" data-do="leave">Leave practice</button>'}</div></section>` : ''}
    <section class="card"><h2>Place of this tablet</h2><p>While the app is open it tells your lead where the tablet is and how full the battery is, so that a lost tablet can be found. It stops when the app is closed.</p>${s.place === 'on' ? '<p class="note ok">Place is on.</p>' : `<button class="btn" data-do="place">${s.place === 'blocked' ? 'Try again' : 'Turn on'}</button>${s.place === 'blocked' ? '<p class="note warn">The browser blocks the place. Allow Location for talastudio.net in the browser settings.</p>' : ''}`}</section>`;
}
function labelsScreen(i: Item) {
  const only1 = path()[2];
  return `<div class="noprint">${back(`item/${i.id}`, i.code)}<h1>Labels</h1><p class="lead">${esc(i.code)} ${esc(i.name)}. Label size 100 × 60 mm, one per page.</p>${only ? '<p class="note">On the tablet a Print button stands here.</p>' : `<button class="btn accent" data-do="print">Print ${plural(only1 ? 1 : i.pieces.length, 'label')}</button>`}</div>
    <div class="labels">${i.pieces.filter((p) => !only1 || p.id === only1).map((p) => { const q = qrcode(0, 'M'); q.addData(`https://talastudio.net/qc/#p/${p.code}`); q.make(); return `<article class="label"><div class="qr">${q.createSvgTag({ scalable: true, margin: 0 })}</div><div><b>${esc(i.code)}</b><p>${esc(i.name)}</p><p>${mm(i.use?.size ?? i.order)}</p><p>${esc(i.jo)}, piece ${p.no} of ${i.qty}</p><p class="res">${p.state === 'passed' && p.last ? `QC passed ${time(p.last.at).split(',')[0]}, ${esc(p.last.by)}` : 'QC not passed yet'}</p><small>${esc(p.code)}</small></div></article>`; }).join('')}</div>`;
}
let camera: MediaStream | null = null;
const stopCamera = () => { camera?.getTracks().forEach((t) => t.stop()); camera = null; };
async function scanScreen() {
  app.querySelector('main')!.innerHTML = `<h1>Scan a label</h1><section class="card"><div class="view"><video id="cam" playsinline muted></video><p id="cammsg">Starting the camera…</p></div><form data-form="find"><label class="field"><span>Or type the code on the label</span><input name="code" autocomplete="off" autocapitalize="characters" placeholder="BW-316-2612-03-1"></label><p class="err" role="alert"></p><button class="btn">Open piece</button></form></section>`;
  const v = document.getElementById('cam') as HTMLVideoElement, msg = document.getElementById('cammsg')!, D = (window as any).BarcodeDetector;
  if (!D) { msg.textContent = 'This browser cannot scan. Type the code below, or use Chrome on Android.'; return; }
  try { camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch { msg.textContent = 'The camera is off. Allow the camera, or type the code below.'; return; }
  if (path()[0] !== 'scan') return stopCamera();
  v.srcObject = camera; await v.play(); msg.textContent = 'Point the camera at the square code.';
  const det = new D({ formats: ['qr_code'] });
  const look = async () => { if (!camera || !v.isConnected) return stopCamera(); for (const c of await det.detect(v).catch(() => [])) { const f = L.findPiece(s.data!.items, c.rawValue); if (f) { stopCamera(); go(`piece/${f.piece.id}`); return; } msg.textContent = 'This code is not a piece of a running order.'; } setTimeout(look, 250); };
  void look();
}

// ---------- frame ----------
const TABS = [['tasks', 'Tasks'], ['items', 'Items'], ['schedule', 'Schedule'], ['issues', 'Issues'], ['account', 'Account']];
const IN: Record<string, string> = { item: 'items', data: 'items', drawing: 'items', stage: 'items', piece: 'items', check: 'items', measure: 'items', report: 'issues', issue: 'issues', labels: 'items', scan: 'scan' };
function top() {
  const wait = s.acts.length + s.photos, wrong = s.acts.some((a) => a.failed);
  return `<a href="#account" class="chip ${wrong ? 'bad' : wait || !s.online ? 'warn' : 'ok'}">${icon('cloud', 18)} ${wrong ? 'Look at this' : wait ? `${wait} to send` : s.online ? 'Saved' : 'No internet'}</a><a href="#account" class="chip ${s.place === 'on' ? 'ok' : 'warn'}">${icon('pin', 18)} Place ${s.place === 'on' ? 'on' : 'off'}</a><a class="btn small" href="#scan">${icon('scan', 18)} Scan</a>`;
}
const BAND = practice ? '<p class="band">Practice. Nothing is sent to your lead or the workshop.</p>' : '', TRY = practice ? '' : '<button class="btn wide" data-do="try">Practice first</button>';
const gate = (title: string, body: string) => { app.innerHTML = `${BAND}<div class="gate"><img src="/logo-mark.png" alt="TalaStudio" width="48" height="48"><section class="card"><h1>${title}</h1>${body}</section></div>`; };
let shown = '';
function render(force = false) {
  if (!configured) return gate('Not set up', '<p>PUBLIC_TRACKER_URL and PUBLIC_TRACKER_KEY are missing in this build.</p>' + TRY);
  if (s.status !== 'ok' || !s.data) {
    const k = `${s.status}${s.code}${s.people.map((p) => p.id)}${s.online}`; if (k === shown && !force) return; shown = k;
    if (s.status === 'waiting') return gate('Connect this tablet', `<p>Your lead opens QC, Tablets in the TalaStudio workspace and types this code.</p><p class="code" aria-label="Code">${esc(s.code)}</p><p class="muted">This screen goes on by itself.</p>${TRY}`);
    if (s.status === 'removed') return gate('This tablet was removed', '<p>Orders and drawings were deleted from it. Give the tablet back to your lead.</p>');
    if (s.status === 'sign_in') return gate('Sign in', s.people.length ? `<p>${esc(s.tablet)}</p><form data-form="login">${s.people.length === 1 ? `<input type="hidden" name="person" value="${s.people[0].id}"><p><b>${esc(s.people[0].name)}</b></p>` : `<label class="field"><span>Name</span><select name="person" required><option value="">Choose</option>${s.people.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>`}<label class="field"><span>PIN, 6 digits</span><input name="pin" type="password" inputmode="numeric" pattern="\\d{6}" maxlength="6" required autocomplete="off"></label>${practice ? `<p class="note">The PIN for practice is ${trial.PIN}.</p>` : ''}<p class="err" role="alert"></p><button class="btn accent wide">Sign in</button></form>` : '<p>Nobody can sign in on this tablet yet. Ask your lead to add you in the workspace.</p>');
    return gate(s.online ? 'Starting' : 'No internet', `<p>${s.online ? 'One moment…' : 'The first start needs internet. It tries again by itself.'}</p>${s.online ? '' : TRY}`);
  }
  const [v, a, b] = path(), d = s.data;
  if (!TABS.some(([k]) => k === v) && !IN[v] && v !== 'p') { location.replace('#tasks'); return; }
  if (v === 'p') { const f = L.findPiece(d.items, a); location.replace(f ? `#piece/${f.piece.id}` : '#items'); return; }
  if (!app.querySelector('main') || shown === '') app.innerHTML = `${BAND}<header><a class="brand" href="#tasks"><img src="/logo-mark.png" alt="" width="40" height="40"><span><b>TalaStudio</b><br>QC</span></a><div class="top"></div></header><main tabindex="-1"></main><nav aria-label="Sections">${TABS.map(([k, n]) => `<a href="#${k}" data-tab="${k}">${icon(k)}<span>${n}</span></a>`).join('')}</nav>`;
  app.querySelector('.top')!.innerHTML = top();
  app.querySelectorAll<HTMLElement>('[data-tab]').forEach((x) => { const on = x.dataset.tab === v || IN[v] === x.dataset.tab; x.toggleAttribute('aria-current', on); });
  const here = location.hash, main = app.querySelector('main')!;
  // a form, the drawing and the camera are left alone while the list changes underneath
  if (here === shown && !force && (main.querySelector('form') || v === 'drawing' || v === 'scan')) return;
  const fresh = here !== shown; shown = here; if (v !== 'scan') stopCamera();
  const at = pieceOf(a), it = item(a), y = main.scrollTop;
  if (v === 'scan') { void scanScreen(); return; }
  if (v === 'drawing') { if (it) void drawingScreen(it, b); else main.innerHTML = missing(); return; }
  const issue = v === 'issue' ? d.issues.find((x) => x.id === a) : undefined, stage = v === 'stage' ? it?.stages.find((x) => x.stage === b) : undefined;
  main.innerHTML = v === 'tasks' ? tasksScreen(d) : v === 'items' ? itemsScreen(d) : v === 'schedule' ? scheduleScreen(d) : v === 'issues' ? issuesScreen(d) : v === 'account' ? accountScreen()
    : v === 'item' && it ? itemScreen(it) : v === 'data' && it ? dataScreen(it) : v === 'labels' && it ? labelsScreen(it) : stage && it ? stageScreen(it, stage) : v === 'report' && it ? reportScreen(it, it.pieces.find((p) => p.id === b))
    : v === 'piece' && at ? pieceScreen(at.item, at.piece) : (v === 'check' || v === 'measure') && at ? checkScreen(at.item, at.piece, v === 'measure') : issue ? issueScreen(issue) : missing();
  main.scrollTop = fresh ? 0 : y; if (fresh) main.focus({ preventScroll: true });
  if (v === 'items') filterItems();
  if (v === 'tasks' && practice) void practiceSteps();
  main.querySelectorAll<HTMLElement>('[data-photo]').forEach(async (x) => { if (!x.dataset.photo) return; const f = await getFile(x.dataset.photo).catch(() => null); if (f) { const u = URL.createObjectURL(f); x.innerHTML = `<img src="${u}" alt="Photo of the issue">`; } else x.innerHTML = '<span>Needs internet</span>'; });
  const form = main.querySelector<HTMLFormElement>('form[data-draft]'); if (form) void restore(form);
}

// ---------- forms: kept on the tablet while they are filled in ----------
type Pic = { id: string; shot: string; at: string; blob: Blob };
let pics: Pic[] = [], undo: string[] = [];
const extra = (f: HTMLFormElement) => f.dataset.draft!;
async function restore(f: HTMLFormElement) {
  pics = [];
  const d = await store.get<{ v: Record<string, string>; pics: Pic[] }>('kv', `draft-${extra(f)}`);
  if (!f.isConnected) return;
  if (d) {
    pics = d.pics;
    for (const [k, v] of Object.entries(d.v)) for (const e of f.querySelectorAll<HTMLInputElement>(`[name="${CSS.escape(k)}"]`)) { if (e.type === 'radio') e.checked = e.value === v; else if (e.type === 'checkbox') e.checked = v === 'on'; else e.value = v; }
    f.querySelector('details')?.toggleAttribute('open', Object.entries(d.v).some(([k, v]) => /^m_p\d/.test(k) && v));
  }
  drawShots(f); touched(f);
}
const values = (f: HTMLFormElement) => Object.fromEntries([...new FormData(f)].filter(([, v]) => typeof v === 'string')) as Record<string, string>;
let saving = 0;
const write = (f: HTMLFormElement) => { clearTimeout(saving); saving = 0; if (!f.dataset.sent) void store.put('kv', { v: values(f), pics }, `draft-${extra(f)}`); };
const keepDraft = (f: HTMLFormElement) => { clearTimeout(saving); saving = window.setTimeout(() => write(f), 200); };
/** Leaving a form writes down the last change first. */
const flush = () => { const f = app.querySelector<HTMLFormElement>('form[data-draft]'); if (saving && f) write(f); };
function drawShots(f: HTMLFormElement) {
  const box = f.querySelector<HTMLElement>('.shots[data-shots]'); if (!box) return;
  undo.forEach((u) => URL.revokeObjectURL(u)); undo = [];
  const want: Line[] = JSON.parse(box.dataset.shots!), pic = (p: Pic, name: string) => { const u = URL.createObjectURL(p.blob); undo.push(u); return `<div class="shot"><img src="${u}" alt="${esc(name)}"><button type="button" class="rm" data-rm="${p.id}" aria-label="Delete photo, ${esc(name)}">${icon('x', 18)}</button><span>${esc(name)}</span></div>`; };
  const add = (k: string, name: string) => `<label class="shot add">${icon('camera', 26)}<span>${esc(name)}</span><input type="file" accept="image/*" capture="environment" data-shot="${esc(k)}"></label>`;
  if (practice && !box.nextElementSibling) box.insertAdjacentHTML('afterend', '<button type="button" class="btn" data-do="sample">Use sample photos</button>');
  box.innerHTML = want.map((q) => { const p = pics.find((x) => x.shot === q.key); return p ? pic(p, q.label) : add(q.key, q.label); }).join('') + pics.filter((p) => !want.some((q) => q.key === p.shot)).map((p) => pic(p, 'Extra photo')).join('') + (pics.length < 20 ? add('extra', want.length ? 'Extra photo' : 'Add photo') : '');
}
const now = (f: HTMLFormElement) => { const v = values(f), at = pieceOf(f.dataset.id)!, c = s.data!.conf, full = f.dataset.kind === 'full';
  const pick = (k: string) => Object.fromEntries(Object.entries(v).filter(([n]) => n.startsWith(k)).map(([n, x]) => [n.slice(k.length), x]));
  const dims = pick('m_'), answers = pick('a_'), targets = full ? at.item.targets : []; return { v, at, full, targets, dims, answers, ...L.verdict({ targets, questions: full ? [...c.finish, ...c.fit] : c.quick, dims, answers }) }; };
function touched(f: HTMLFormElement) {
  if (f.dataset.form === 'check') {
    const n = now(f);
    for (const t of n.targets) { const o = document.getElementById(`r_${t.key}`)!, raw = n.dims[t.key], m = L.measured(t as any, raw); o.textContent = m === null ? (L.badNumber(raw) ? 'Not a number' : '') : m ? 'Good' : 'Out'; o.className = m === null ? '' : m ? 'ok' : 'bad'; }
    f.querySelector<HTMLElement>('[data-repair]')!.hidden = !n.bad.length; f.querySelector('[data-bad]')!.textContent = n.bad.join('. ');
    f.querySelector('[data-submit]')!.textContent = n.bad.length ? 'Save, needs repair' : n.missing ? `Pass (${n.missing} to fill in)` : 'Pass';
  }
  if (f.dataset.form === 'recheck') f.querySelector<HTMLElement>('[data-no]')!.hidden = values(f).ok !== 'no';
}
async function smaller(file: File): Promise<Blob> {
  const b = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1800 / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height); b.close();
  return new Promise((ok, no) => c.toBlob((x) => (x ? ok(x) : no(new Error('no picture'))), 'image/jpeg', 0.82));
}
const say = (f: HTMLFormElement, m: string) => { const e = f.querySelector<HTMLElement>('.err'); if (e) { e.textContent = m; e.scrollIntoView({ block: 'nearest' }); } };
function toast(m: string) { const t = document.getElementById('toast')!; t.textContent = m; t.className = 'on'; setTimeout(() => { t.className = ''; }, 3500); }

async function submit(f: HTMLFormElement) {
  const v = values(f), kind = f.dataset.form!, id = crypto.randomUUID(), num = (x: string) => /^\s*\d{1,5}([.,]\d{1,2})?\s*$/.test(x ?? '');
  const shots = () => pics.map((p) => ({ id: p.id, shot: p.shot, at: p.at })), send = async (a: Record<string, unknown>, to: string, m: string) => {
    f.dataset.sent = '1'; clearTimeout(saving);
    try { await save({ id, type: kind, photos: shots(), ...a } as any, pics.map((p) => ({ id: p.id, blob: p.blob })), `draft-${f.dataset.draft ?? id}`); } catch { delete f.dataset.sent; return say(f, 'The tablet is full. Free some space, then save again.'); }
    pics = []; toast(m); shown = '-'; if (location.hash === `#${to}`) render(true); else location.replace(`#${to}`); };
  if (kind === 'login') { const e = await signIn(v.person, v.pin).catch(() => 'No internet. Signing in needs a connection.'); if (e) say(f, e); else { shown = ''; go('tasks'); render(true); } return; }
  if (kind === 'find') { const r = L.findPiece(s.data!.items, v.code); return r ? go(`piece/${r.piece.id}`) : say(f, 'No piece with that code in the running orders.'); }
  if (kind === 'sizes') { const z = [v.d0, v.d1, v.d2]; pics = []; return z.every(num) ? send({ item: f.dataset.id, size: z.map((x) => x.trim()), drawing: f.dataset.drawing || null }, `data/${f.dataset.id}`, 'Sizes saved') : say(f, 'Write the sizes as numbers in mm.'); }
  if (kind === 'stage') return v.with?.trim() ? send({ item: f.dataset.id, stage: f.dataset.stage, state: v.state, with: v.with, agreed: v.agreed === 'on', finish_on: v.finish_on || null, note: v.note }, `item/${f.dataset.id}`, 'Production check saved') : say(f, 'Write the name of the head of production.');
  if (kind === 'issue') { if (!v.what || !v.part) return say(f, 'Choose the part and what is wrong.'); if (v.what === 'Other' && !v.note.trim()) return say(f, 'Describe the problem in the note.'); const what = v.what === 'Other' ? v.note.trim().slice(0, 120) : v.what; return send({ item: f.dataset.id, piece: f.dataset.piece || null, part: v.part, what, severity: v.severity, note: v.note, due_on: v.due_on }, f.dataset.piece ? `piece/${f.dataset.piece}` : `item/${f.dataset.id}`, 'Issue saved'); }
  if (kind === 'recheck') { if (!v.ok) return say(f, 'Choose if the repair is good.'); const x = s.data!.issues.find((k) => k.id === f.dataset.id); return send({ issue: f.dataset.id, ok: v.ok === 'yes', note: v.note, due_on: v.ok === 'no' ? v.due_on : null }, x?.piece ? `piece/${x.piece}` : 'issues', v.ok === 'yes' ? 'Repair is good, issue closed' : 'New repair date saved'); }
  if (kind === 'check') {
    const n = now(f), want: Line[] = JSON.parse(f.querySelector<HTMLElement>('[data-shots]')!.dataset.shots!), gone = want.filter((q) => !pics.some((p) => p.shot === q.key));
    if (n.targets.some((t) => L.badNumber(n.dims[t.key]))) return say(f, 'One of the measurements is not a number.');
    if (!n.bad.length && n.missing) { const first = [...f.querySelectorAll<HTMLInputElement>('.meas input')].find((e) => { const t = n.targets.find((k) => `m_${k.key}` === e.name); return t?.must && !e.value.trim(); }) ?? [...f.querySelectorAll<HTMLElement>('.line')].find((e) => !e.querySelector('input:checked'))?.querySelector('input'); say(f, `${plural(n.missing, 'line')} still to fill in.`); first?.focus(); return; }
    if (gone.length) return say(f, `Take the photo first: ${gone.map((q) => q.label.toLowerCase()).join(', ')}.`);
    const result = !n.bad.length ? 'pass' : v.fail === 'on' ? 'fail' : 'rework';
    return send({ piece: f.dataset.id, kind: f.dataset.kind, result, bad: n.bad, dims: n.dims, answers: n.answers, note: v.note, due_on: n.bad.length ? v.due_on : null, drawing: (L.drawingOf(n.at.item) as Drawing | null)?.id ?? null }, result === 'pass' ? `labels/${n.at.item.id}/${n.at.piece.id}` : `piece/${n.at.piece.id}`, result === 'pass' ? 'Passed. Print the label' : 'Saved. The piece waits for its repair');
  }
}
app.addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target as HTMLFormElement; if (f.dataset.busy) return; f.dataset.busy = '1'; say(f, ''); try { await submit(f); } finally { delete f.dataset.busy; } });
app.addEventListener('input', (e) => { const t = e.target as HTMLInputElement; if (t.id === 'q') { query = t.value; filterItems(); return; } const f = t.closest<HTMLFormElement>('form[data-draft]'); if (f && t.type !== 'file') { touched(f); keepDraft(f); } });
app.addEventListener('change', async (e) => {
  const t = e.target as HTMLInputElement; if (t.type !== 'file' || !t.files?.[0]) return; const f = t.closest('form')!;
  try { pics.push({ id: crypto.randomUUID(), shot: t.dataset.shot!, at: new Date().toISOString(), blob: await smaller(t.files[0]) }); drawShots(f); keepDraft(f); } catch { say(f, 'This picture could not be read. Take it again.'); }
});
app.addEventListener('click', async (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-do],[data-rm],[data-retry],[data-drop]'); if (!t) return;
  if (t.dataset.rm) { pics = pics.filter((p) => p.id !== t.dataset.rm); const f = t.closest('form')!; drawShots(f); keepDraft(f); return; }
  if (t.dataset.retry) return void retry(Number(t.dataset.retry));
  if (t.dataset.drop) { if (t.dataset.sure) return void drop(Number(t.dataset.drop)); t.dataset.sure = '1'; t.textContent = 'Really delete?'; return; }
  if (t.dataset.do === 'try') return enter();
  if (t.dataset.do === 'leave') return leave();
  if (t.dataset.do === 'over') { if (!t.dataset.sure) { t.dataset.sure = '1'; t.textContent = 'Really start over?'; return; } await trial.startOver(); location.hash = '#tasks'; if (only) { s.raw = s.data = null; s.status = 'start'; shown = ''; await sync(true); render(true); } else location.reload(); return; }
  if (t.dataset.do === 'sample') { const f = t.closest('form')!, want: Line[] = JSON.parse(f.querySelector<HTMLElement>('[data-shots]')!.dataset.shots!); for (const w of want.length ? want : [{ key: 'extra', label: 'Work in the workshop' }]) if (!pics.some((p) => p.shot === w.key)) pics.push({ id: crypto.randomUUID(), shot: w.key, at: new Date().toISOString(), blob: await trial.samplePhoto(w.label) }); drawShots(f); keepDraft(f); return; }
  if (t.dataset.do === 'print') print();
  if (t.dataset.do === 'back') { if (history.length > 1) history.back(); else go('items'); }
  if (t.dataset.do === 'place') { t.textContent = 'Asking…'; await allowPlace(); render(true); }
  if (t.dataset.do === 'sync') { t.setAttribute('aria-busy', 'true'); await sync(true); toast(s.online ? 'Up to date' : 'No internet. It is sent later'); render(true); }
  if (t.dataset.do === 'out') { await signOut(); shown = ''; render(true); }
});
addEventListener('hashchange', () => { flush(); if (!practice && location.hash === '#practice') return location.reload(); render(); });
addEventListener('pagehide', flush);
onChange(() => render());
if (!only && 'serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/qc/sw.js', { scope: '/qc/' }).then(() => navigator.serviceWorker.ready).then(async (r) => {
    const pdf = await import('./pdf'); await pdf.engine(); // the drawing viewer must be there without internet too
    r.active?.postMessage(['/qc/', '/logo-mark.png', ...performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /\/_astro\/|fonts\.g/.test(u)), ...pdf.files]);
  }).catch(() => {});
}
void start().catch(() => gate('This browser cannot be used', '<p>The app needs storage on the tablet. Use Chrome, not a private window.</p>'));
