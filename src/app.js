/* ClariBrief - UI layer (single scrolling page). All processing happens locally in the browser. */
(function () {
  'use strict';
  const RR = window.RequestReviewer;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const EXAMPLES = [
    'Build a modern website quickly for my bakery. Something nice and modern. Need it ASAP.',
    'We want a logo. Make it pop. Our vibe is kind of premium but also fun. Budget is flexible.',
    'I need an app for booking appointments. Should be simple and user-friendly. 5 pages, login, payments. Launch next month, around $3k.'
  ];
  const PRI_LABEL = { 1: 'High', 2: 'Medium', 3: 'Low' };
  const STATUS_LABEL = { confirmed: 'Confirmed', unclear: 'Unclear', missing: 'Missing' };
  const WARN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.01"/></svg>';

  let state = null;

  /* ---------- helpers ---------- */
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 1800);
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); return; } catch (e) { /* fall back */ }
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    toast(ok ? 'Copied' : 'Copy failed: select the text and copy it manually');
  }
  function autosize(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 600) + 'px'; }
  function showHint(msg) { const h = $('#hint'); h.textContent = msg || ''; h.hidden = !msg; }

  /* ---------- rendering ---------- */
  function renderOriginal(r) {
    const text = r.text, spans = r.spans;
    const cuts = new Set([0, text.length]);
    spans.forEach(s => { cuts.add(s.start); cuts.add(s.end); });
    const pts = Array.from(cuts).sort((a, b) => a - b);
    let html = '';
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (a === b) continue;
      const seg = text.slice(a, b);
      const cover = spans.filter(s => s.start <= a && s.end >= b);
      if (!cover.length) { html += esc(seg); continue; }
      const vag = cover.find(s => s.kind === 'vague');
      const main = vag || cover.find(s => s.status === 'unclear') || cover[0];
      html += '<mark class="m ' + (vag ? 'm-vague' : 'm-' + main.status) + '">' + esc(seg) + '</mark>';
    }
    $('#original').innerHTML = html;
  }

  function vagueTerms(r) {
    const seen = new Map();
    r.findings.filter(f => f.kind === 'vague').forEach(f => f.terms.forEach(t => {
      const k = t.toLowerCase();
      if (!seen.has(k)) seen.set(k, t);
    }));
    return [...seen.values()];
  }

  function renderVague(r) {
    const terms = vagueTerms(r);
    $('#vague-count').textContent = terms.length + ' vague term' + (terms.length === 1 ? '' : 's') + ' flagged';
    $('#vague-chips').innerHTML = terms.map(t => '<span class="chip-warn">' + WARN_ICON + esc(t) + '</span>').join('');
  }

  function renderPoints(r) {
    const items = r.findings.filter(f => f.kind !== 'vague');
    $('#point-count').textContent = items.length + ' points';
    $('#summary').textContent = r.readiness;
    $('#points').innerHTML = items.map(f => {
      let body = '';
      if (f.phrase) body += '<p class="quote">“' + esc(clip(f.phrase, 140)) + '”</p>';
      if (f.note) body += '<p class="note">' + esc(f.note) + '</p>';
      return '<li class="point s-' + f.status + '"><span class="dot" aria-hidden="true"></span><div>' +
        '<div class="p-top"><strong>' + esc(f.title || f.category) + '</strong><span class="status">' + STATUS_LABEL[f.status] + '</span></div>' +
        body + '</div></li>';
    }).join('');
  }

  function renderBrief(r) {
    $('#brief-fields').innerHTML = r.brief.fields.map(f => {
      const ok = f.resolved;
      return '<div class="field' + (ok ? '' : ' tbc') + '">' +
        '<div class="f-top"><span class="f-label">' + esc(f.label) + '</span>' +
        '<span class="tag ' + (ok ? 'ok">CONFIRMED' : 'tbc">TO BE CONFIRMED') + '</span></div>' +
        '<textarea data-key="' + f.key + '" rows="2" aria-label="' + esc(f.label) + '">' + esc(f.value) + '</textarea>' +
        (f.hint ? '<p class="hint2">' + esc(f.hint) + '</p>' : '') + '</div>';
    }).join('');
    $$('#brief-fields textarea').forEach(t => { autosize(t); t.addEventListener('input', () => autosize(t)); });
  }

  function addChecklistRow(item) {
    const li = document.createElement('li');
    li.innerHTML = '<input type="checkbox" aria-label="Done"' + (item.checked ? ' checked' : '') + '>' +
      '<input type="text" aria-label="Deliverable" value="' + esc(item.text) + '">' +
      '<button class="rm" type="button" aria-label="Remove deliverable">✕</button>';
    const cb = $('input[type=checkbox]', li);
    cb.addEventListener('change', () => { li.classList.toggle('done', cb.checked); updateCheckCount(); });
    $('.rm', li).addEventListener('click', () => { li.remove(); updateCheckCount(); });
    if (item.checked) li.classList.add('done');
    $('#checklist').appendChild(li);
    return li;
  }
  function updateCheckCount() {
    const all = $$('#checklist li');
    const done = all.filter(li => $('input[type=checkbox]', li).checked).length;
    $('#check-count').textContent = done + '/' + all.length;
  }

  function renderQuestions(r) {
    $('#questions').innerHTML = r.questions.length
      ? r.questions.map(q => '<li><span class="pri p' + q.pri + '">' + PRI_LABEL[q.pri] + '</span><span>' + esc(q.text) + '</span></li>').join('')
      : '<li><span class="muted">No open questions found.</span></li>';
    $('#q-text').value = RR.questionsToText(r.questions.map(q => q.text));
    autosize($('#q-text'));
  }

  /* ---------- actions ---------- */
  function run(text) {
    const value = text == null ? $('#request').value : text;
    if (value.trim().split(/\s+/).filter(Boolean).length < 8) {
      showHint('Paste a longer request (at least a couple of sentences) so there is something to review.');
      return;
    }
    showHint('');
    const result = RR.analyze(value);
    state = { result };
    renderOriginal(result);
    renderVague(result);
    renderPoints(result);
    renderBrief(result);
    $('#checklist').innerHTML = '';
    result.brief.checklist.forEach(addChecklistRow);
    updateCheckCount();
    renderQuestions(result);
    $('#empty').hidden = true;
    $('#results').hidden = false;
    $('#results').scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' });
  }

  $('#analyze').addEventListener('click', () => run());
  $('#request').addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run(); });
  $$('[data-ex]').forEach(b => b.addEventListener('click', () => {
    const t = EXAMPLES[Number(b.dataset.ex)];
    $('#request').value = t;
    run(t);
  }));
  $('#add-item').addEventListener('click', () => {
    const li = addChecklistRow({ text: '', checked: false });
    $('input[type=text]', li).focus();
    updateCheckCount();
  });
  $('#copy-q').addEventListener('click', () => copyText($('#q-text').value));
  $('#copy-msg').addEventListener('click', () => copyText($('#q-text').value));
  $('#q-text').addEventListener('input', e => autosize(e.target));
})();
