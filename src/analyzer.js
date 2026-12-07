/*
 * Request Reviewer - analysis engine (pure JavaScript, no dependencies, no network).
 * Works in the browser (window.RequestReviewer) and in Node (module.exports) so it can be unit-tested.
 *
 * Approach: rule-based extraction. The text is split into clauses; regular-expression rules find
 * deliverables, features, constraints, dates, budget and responsibilities. Every finding is labelled
 *   Confirmed - stated clearly and specifically (the quoted phrase is cited)
 *   Unclear   - mentioned, but vague, hedged, relative, approximate or ownerless (phrase cited)
 *   Missing   - an important decision the request does not settle
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RequestReviewer = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- vocabulary ---------- */
  const MON = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
  const MON_FULL = 'january|february|march|april|may|june|july|august|september|october|november|december';
  const WEEKDAYS = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday';
  const NUMW = '\\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|a couple of|a few';

  const CONCRETE_DATES = [
    '\\b\\d{4}-\\d{2}-\\d{2}\\b',
    '\\b\\d{1,2}[\\/.-]\\d{1,2}[\\/.-]\\d{2,4}\\b',
    '\\b(?:' + MON + ')\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b',
    '\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:' + MON + ')\\.?(?:,?\\s+\\d{4})?\\b',
    '\\b(?:' + MON + ')\\.?\\s+\\d{4}\\b'
  ];
  const RELATIVE_DATES = [
    '\\b(?:next|this|coming|end of(?: the)?|beginning of(?: the)?|start of(?: the)?)\\s+(?:week|month|quarter|year|' + WEEKDAYS + '|' + MON_FULL + ')\\b',
    '\\b(?:early|mid|late)[- ](?:' + MON + ')\\b',
    '\\bin\\s+(?:about\\s+|around\\s+)?(?:' + NUMW + ')\\s+(?:business\\s+)?(?:days?|weeks?|months?)\\b',
    '\\bwithin\\s+(?:the next\\s+)?(?:' + NUMW + ')\\s+(?:business\\s+)?(?:days?|weeks?|months?)\\b',
    '\\b(?:by|before|on|until|this|next)\\s+(?:' + WEEKDAYS + ')\\b',
    '\\bQ[1-4](?:\\s*\\d{4})?\\b',
    '\\b(?:tomorrow|tonight|today|end of day|eod|eow|eom)\\b'
  ];
  const DATE_CUE = /\b(?:by|before|until|till|due|deadline|launch(?:ed|ing)?|go(?:ing)? live|deliver(?:y|ed)?|ready|complete[d]?|finish(?:ed)?|start|begin|kick[- ]?off|release[d]?|publish(?:ed)?|open(?:ing)?|no later than|in time for|ahead of|on)\b/i;

  const CURRENCY = '(?:[$€£₹]\\s?\\d[\\d,]*(?:\\.\\d+)?\\s?(?:k|m|million|lakhs?|crore)?\\b|\\b(?:USD|EUR|GBP|INR|AUD|CAD|Rs\\.?)\\s?\\d[\\d,]*(?:\\.\\d+)?\\s?(?:k|m)?\\b|\\b\\d[\\d,]*(?:\\.\\d+)?\\s?(?:k\\s?)?(?:USD|EUR|GBP|INR|dollars|euros|pounds|rupees|bucks)\\b)';
  const BUDGET_CONTEXT = /\b(?:budget|spend|pay|cost|price|fee|invest|afford|quote|rate|maximum|max|cap|up to|under)\b/i;
  const APPROX_BEFORE = /(?:around|about|approx(?:imately)?\.?|roughly|circa|maybe|~)\s*$/i;

  const DELIV_NOUNS = 'website|web ?site|web ?app|web application|mobile app|app|application|landing page|microsite|logo|branding|brand identity|rebrand|redesign|dashboard|report|video|brochure|flyer|poster|deck|presentation|online store|store|shop|platform|portal|system|tool|api|plugin|extension|chatbot|bot|newsletter|email template|campaign|packaging|illustration|animation|prototype|mock-?up|wireframe|software|game|course|documentation|spreadsheet|database|script|integration|migration|audit|business card|social media post|copywriting|translation|ebook|infographic|catalogue|catalog';
  const DELIV_NOUN_RE = new RegExp('\\b(?:' + DELIV_NOUNS + ')(?:s|es)?\\b', 'i');
  const DELIV_VERB_RE = /\b(?:needs?|wants?|requires?|looking for|looking to (?:get|have|build|create|commission|hire)|would like|we'd like|i'd like|build|create|design|develop|make|deliver|produce|set up|launch|write|redesign|revamp|rebuild|migrate|prepare|commission|order)\b/gi;
  const NEED_VERB_RE = /\b(?:need|needs|want|wants|require|requires|looking for|would like|we'd like|i'd like)\b/i;

  const FEAT_VERBS = 'be able to|allow(?:s|ing)?|let(?:s|ting)?|enable(?:s)?|support(?:s)?|include(?:s)?|show|display|track|accept|offer|integrate(?:s)?(?: with)?|connect(?:s)?(?: to)?|sync(?:s)?|notify|calculate|generate|export|import|upload|download|search|filter|book|order|pay|log ?in|sign ?up|register|browse|view|schedule|rate|comment';
  const FEAT_A = new RegExp('\\b(?:should|must|needs? to|has to|have to|can|could)\\s+(?:also\\s+)?(?:' + FEAT_VERBS + ')\\b', 'i');
  const FEAT_B = /\b(?:allow(?:s|ing)?|let(?:s|ting)?|enable(?:s)?)\s+(?:users?|customers?|visitors?|admins?|people|clients?|members?|staff|students?|shoppers?)\b[^,.;]*/i;
  const FEAT_NOUN = new RegExp('\\b(?:online ordering|ordering|menu page|menu|log ?in|sign[- ]?up|sign in|registration|user accounts?|user profiles?|payments?|pay(?:ment)?s? (?:by|with|online|via)|checkout|cart|booking|reservations?|appointments?|scheduling|calendar|search|filters?|notifications?|chat|messaging|comments?|reviews?|ratings?|testimonials?|gallery|blog|contact form|newsletter sign-?up|subscriptions?|loyalty(?: program(?:me)?)?|rewards?|coupons?|discounts?|wishlist|multi-?language|language switch|dark mode|admin (?:panel|area|dashboard)|cms|analytics|tracking|file upload|export|map|geolocation|social (?:sharing|login)|email alerts?|sms|push notifications?|inventory|invoicing|quiz|leaderboard)\\b', 'i');
  const FEAT_SKIP = /payment terms|invoice|deposit|advance payment|payment schedule|milestone payment/i;
  const FEAT_CONNECTOR = /\b(?:with|including|includes|plus|featuring|such as)\b/i;

  const CONSTRAINTS = [
    { kind: 'negative', re: /\b(?:must not|mustn't|cannot|can't|should not|shouldn't|do not|don't|never|avoid|without)\b[^,;]*/i },
    { kind: 'limit', re: /\b(?:only|no more than|at most|at least|maximum|minimum|limited to|no less than)\b[^,;]*/i },
    { kind: 'compliance', re: /\b(?:GDPR|HIPAA|PCI(?:[- ]DSS)?|SOC ?2|CCPA|COPPA|WCAG(?: ?\d(?:\.\d)?)?(?: ?A{1,3})?|ISO ?\d{4,5})\b/i },
    { kind: 'access', re: /\b(?:accessib\w*|compliant|compliance|comply)\b/i },
    { kind: 'platform', re: /\b(?:iOS|Android|mobile|desktop|tablet|browsers?|Chrome|Safari|Windows|macOS|Linux|WordPress|Shopify|Wix|Squarespace|Webflow|React|Vue|Angular|Node(?:\.js)?|Python|Django|Laravel|PHP|Flutter|Swift|Kotlin|AWS|Azure)\b/i }
  ];

  const RESP_ACTIVE = /\b(you|your (?:team|agency)|we|our (?:team|developers?|designers?)|i|(?:the )?client|(?:the )?(?:agency|team|developers?|designers?|vendor|freelancer))(?:\s+will|\s+shall|'ll|\s+are going to|\s+is going to|\s+need to|\s+needs to|\s+should|\s+must)\s+(?:also\s+)?(?:be responsible for\s+)?(provide|supply|send|share|handle|manage|review|approve|sign off|host|test|deliver|write|create|design|build|develop|maintain|own|take care of|prepare|set up|proofread|translate|pay|give|do|run|update|source|collect|gather|take over|supervise|coordinate|train)\b/i;
  const RESP_PASSIVE = /\b(?:will be|to be|is to be|should be|needs? to be|must be)\s+(?:provided|supplied|handled|managed|reviewed|approved|taken care of|prepared|written|sourced|tested|hosted|maintained)\b(?!\s+by\b)/i;
  const RESP_OWNER = /\b(?:responsible for|in charge of|owner of|point of contact)\b/i;

  /* Vague-wording groups. Order matters: earlier groups claim overlapping words first. */
  const VAGUE = [
    { key: 'hedge', cat: 'Vague wording', type: 'hedge', pri: 2, label: 'Not committed (hedged)',
      re: /\b(?:maybe|might|possibly|perhaps|if possible|ideally|nice to have|would be nice|would be great|not sure|unsure|tbd|tbc|to be decided|to be confirmed|we'll see|probably|hopefully|could be|optional|if (?:time|budget) (?:allows|permits)|down the line|in the future|later on|phase 2|v2)\b/,
      note: 'Hedged wording: it is not clear whether this is required.',
      q: t => 'You used ' + t + '. Which of these are must-haves for the first version, and which are nice-to-have or for a later phase?' },
    { key: 'urgent', cat: 'Dates', type: 'urgency', pri: 1, label: 'Urgency without a date', qkey: 'deadline',
      re: /\b(?:as soon as possible|asap|urgent(?:ly)?|immediately|right away|rush(?:ed)?|tight (?:timeline|deadline|turnaround)|time[- ]sensitive|quick turnaround|soon)\b/,
      note: 'Urgency is not a date. Nobody can plan against it.' },
    { key: 'cheap', cat: 'Budget', type: 'budget', pri: 1, label: 'Price wording without a figure', qkey: 'budget',
      re: /\b(?:cheap|affordable|low[- ]cost|inexpensive|budget[- ]friendly|reasonable (?:price|cost|rate)|competitive (?:price|rate)|cost[- ]effective|not (?:too )?expensive)\b/,
      note: 'Price wording is relative. It needs a number or range.' },
    { key: 'ref', cat: 'Vague wording', type: 'reference', pri: 2, label: 'Reference to another product',
      re: /\b(?:similar to|something like|inspired by|looks? like|same as|clone of|(?:we|i)\s+(?:really\s+)?(?:love|like|admire)\s+(?:the\s+)?(?:look|style|design|feel|layout|site|website|app)\b[^.,;]*)/,
      note: 'A reference is not a specification. Which parts should be matched?',
      q: t => 'You referred to ' + t + ' as inspiration. Which specific parts should we match (layout, features, colours, tone), and which should we avoid copying?' },
    { key: 'qty', cat: 'Vague wording', type: 'quantity', pri: 2, label: 'Open-ended list',
      re: /\b(?:etc\b\.?|and so on|and more|and stuff|various|several|a few|some (?:other|more|additional|extra) (?:stuff|things|features|pages|functionality)|some (?:stuff|things)|multiple|many|lots of|a lot of|a number of|other stuff|things like that|any other)/,
      note: 'Open-ended wording: the scope cannot be estimated.',
      q: t => 'You wrote ' + t + '. Can you list everything that is meant, so we can scope it exactly?' },
    { key: 'smart', cat: 'Vague wording', type: 'smart', pri: 2, label: 'Undefined "smart" behaviour',
      re: /\b(?:smart|intelligent|ai[- ]powered|ai[- ]driven|automatic(?:ally)?|personali[sz]ed)\b/,
      note: '"Smart" or "AI" needs concrete inputs and outputs.',
      q: t => 'You mentioned ' + t + '. What should that do in concrete terms (what goes in, what comes out)?' },
    { key: 'better', cat: 'Vague wording', type: 'compare', pri: 2, label: 'Undefined improvement',
      re: /\b(?:better|best|improved?|enhanced?|optimi[sz]ed|engaging|interactive|dynamic)\b/,
      note: 'Comparative wording with no baseline or measure.',
      q: t => 'You wrote ' + t + '. Better than what, and how will we measure it?' },
    { key: 'look', cat: 'Vague wording', type: 'style', pri: 2, label: 'Subjective look and feel',
      re: /\b(?:modern|sleek|clean|minimal(?:ist)?|professional|premium|beautiful|attractive|stylish|eye[- ]catching|fresh|trendy|cutting[- ]edge|catchy|elegant|nice|pretty|cool|polished|high[- ]end|luxur\w+|creative|unique|innovative|wow|bold|playful|awesome|amazing|fun|pop|vibe|vibes|exciting|edgy|quirky|funky)\b/,
      note: 'Subjective style word. Two people will picture different things.',
      q: t => 'You described the look as ' + t + '. Can you share 2-3 sites or apps you like (and what you like about each), plus any brand colours, fonts or guidelines?' },
    { key: 'ease', cat: 'Vague wording', type: 'usability', pri: 2, label: 'Undefined ease of use',
      re: /\b(?:simple|easy|easily|intuitive|user[- ]friendly|straightforward|seamless|smooth|effortless|convenient)\b/,
      note: '"Easy" has no measure. Easy for whom, doing what?',
      q: t => 'You wrote ' + t + '. Which task should be easiest for your users (for example placing an order in three clicks), and who are they?' },
    { key: 'speed', cat: 'Vague wording', type: 'speed', pri: 3, label: 'Undefined speed',
      re: /\b(?:fast|quick(?:ly)?|speedy|snappy|lightweight|performant)\b/,
      note: 'Speed needs a target.',
      q: t => 'You wrote ' + t + '. Is there a target, such as pages loading in under 2 seconds?' },
    { key: 'quality', cat: 'Vague wording', type: 'quality', pri: 3, label: 'Undefined quality bar',
      re: /\b(?:scalable|robust|reliable|secure|stable|flexible|future[- ]proof|high[- ]quality|enterprise[- ]grade|solid)\b/,
      note: 'Quality word without a measurable standard.',
      q: t => 'You wrote ' + t + '. What number or standard does that mean (expected users, uptime, security requirements)?' }
  ];

  const CHECKS = [
    { key: 'success', label: 'Goals / success criteria', pri: 2,
      re: /\b(?:goals?|objectives?|purpose|kpis?|metrics?|success|so that|in order to|aims? to|we want to (?:increase|reduce|grow|boost|improve|sell|attract|get)|increase (?:sales|traffic|conversions?|revenue|bookings|orders|sign-?ups)|reduce (?:costs?|time|churn)|grow our|boost our)\b/i,
      q: 'What outcome should this achieve for you (for example more orders, fewer support calls), and how will we know it worked?' },
    { key: 'audience', label: 'Target audience', pri: 2,
      re: /\b(?:audience|target (?:market|users?|customers?|group)|our (?:users|customers|clients|members|visitors|students|patients|staff|employees)|b2b|b2c|aged? \d+|\d+\s?[-–]\s?\d+ year[- ]olds?)\b/i,
      q: 'Who will use this (customers, staff, a particular age group or region), and roughly how many people?' },
    { key: 'content', label: 'Content and assets', pri: 2,
      re: /(?:\b(?:content|copy|images?|photos?|assets|brand (?:guidelines|kit|colou?rs)|logo|style guide|wireframes?|text)\b[^.\n]{0,40}\b(?:provide|supply|ready|existing|already|have|send|share)\b|\b(?:provide|supply|send|share|have|existing|already)\b[^.\n]{0,40}\b(?:content|copy|images?|photos?|assets|brand (?:guidelines|kit|colou?rs)|logo|style guide|wireframes?|text)\b)/i,
      q: 'Who will supply the content and assets (text, photos, logo, brand guidelines), and by when?' },
    { key: 'approvals', label: 'Approvals and revisions', pri: 2,
      re: /\b(?:approv\w*|sign[- ]?off|decision[- ]?makers?|point of contact|contact person|stakeholders?|final say|feedback (?:process|rounds?)|review (?:rounds?|process)|revisions?|rounds? of (?:changes|feedback|edits)|change requests?|iterations?|amendments?)\b/i,
      q: 'Who gives final approval, and how many rounds of revisions are included?' },
    { key: 'support', label: 'Hosting, support and handover', pri: 3,
      re: /\b(?:maintenance|maintain|support (?:plan|after|period|contract)|hosting|hosted|handover|hand-over|training|warranty|after launch|post[- ]launch|ongoing support)\b/i,
      q: 'What happens after launch: who hosts it, who maintains it, and is training or handover needed?' },
    { key: 'payment', label: 'Payment terms and ownership', pri: 3,
      re: /\b(?:payment terms|invoices?|deposit|advance|upfront|milestone payments?|net ?\d+|ownership|intellectual property|IP|copyright|licen[sc]e|NDA|contract|retainer)\b/i,
      q: 'What are the payment terms (deposit, milestones), and who owns the final work and source files?' }
  ];

  const MISSING = {
    Deliverables: { pri: 1, title: 'Deliverables', q: 'What exactly should we deliver (for example a website, an app or a report), and in what format?' },
    Features: { pri: 2, title: 'Features', q: 'Which features or pages are must-haves for the first version, and which can wait?' },
    Constraints: { pri: 3, title: 'Constraints', q: 'Are there technical, legal or brand rules we must follow (tools, compliance, existing systems)?' },
    Dates: { pri: 1, title: 'Date / deadline', q: 'What is the exact deadline (date and time zone), and are there milestones along the way?' },
    Budget: { pri: 1, title: 'Budget', q: 'What is the budget (a fixed amount or a range), and is it a maximum?' },
    Responsibilities: { pri: 2, title: 'Responsibilities', q: 'Who does what on your side, and who is our day-to-day contact?' }
  };

  const CAT_ORDER = ['Deliverables', 'Features', 'Constraints', 'Dates', 'Budget', 'Responsibilities', 'Other decisions', 'Vague wording'];
  const CAT_LABEL = {
    Deliverables: 'Deliverables', Features: 'Features', Constraints: 'Constraints',
    Dates: 'Dates & deadline', Budget: 'Budget', Responsibilities: 'Responsibilities',
    'Other decisions': 'Other decisions', 'Vague wording': 'Vague wording'
  };
  const ITEM_TITLE = { Deliverables: 'Deliverable', Features: 'Feature', Constraints: 'Constraint', Dates: 'Date', Budget: 'Budget', Responsibilities: 'Responsibility' };

  /* ---------- helpers ---------- */
  const short = (s, n) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const fmtTerms = terms => terms.slice(0, 3).map(t => '“' + t.replace(/\.$/, '') + '”').join(', ');

  function segment(text) {
    const out = [];
    let pos = 0;
    for (const line of text.split('\n')) {
      const lineStart = pos;
      pos += line.length + 1;
      if (!line.trim()) continue;
      const bm = /^\s*(?:[-*•–—]|\d{1,2}[.)])\s+/.exec(line);
      const bulletLen = bm ? bm[0].length : 0;
      const base = lineStart + bulletLen;
      const body = line.slice(bulletLen);
      let s = 0;
      const push = (a, b) => {
        while (a < b && /\s/.test(body[a])) a++;
        while (b > a && /\s/.test(body[b - 1])) b--;
        if (b > a) out.push({ start: base + a, end: base + b, text: body.slice(a, b), bullet: !!bm });
      };
      for (const m of body.matchAll(/[.!?;]+(?=\s|$)/g)) {
        const end = m.index + m[0].length;
        const next = body.slice(end).match(/\S/);
        if (m[0] === '.' && next && /[a-z]/.test(next[0])) continue; // e.g. "e.g. foo"
        push(s, end);
        s = end;
      }
      push(s, body.length);
    }
    return out;
  }

  /* ---------- main analysis ---------- */
  function analyze(raw) {
    const text = String(raw == null ? '' : raw).replace(/\r\n?/g, '\n');
    const clauses = segment(text);
    const findings = [];
    let seq = 0;
    const add = f => { f.id = 'f' + (++seq); f.note = f.note || ''; findings.push(f); return f; };
    const clauseAt = pos => clauses.find(c => pos >= c.start && pos < c.end) || null;
    const trimEnd = (s, e) => { while (e > s && /[\s.,;:!?]/.test(text[e - 1])) e--; return e; };
    const windowAround = (c, a, b, before, after) => {
      let s = Math.max(c.start, a - before);
      while (s > c.start && s < a && /\S/.test(text[s - 1])) s++;
      let e = Math.min(c.end, b + after);
      while (e < c.end && e > b && /\S/.test(text[e])) e--;
      e = trimEnd(s, e);
      const lead = /^(?:and|also|but|plus|so|or)\s+/i.exec(text.slice(s, e));
      if (lead && s + lead[0].length < a) s += lead[0].length;
      return [s, e];
    };
    const ctx = { deadline: null, budgetConfirmed: false };

    /* --- dates --- */
    let hits = [];
    for (const src of CONCRETE_DATES) for (const m of text.matchAll(new RegExp(src, 'gi'))) hits.push({ start: m.index, end: m.index + m[0].length, concrete: true });
    for (const src of RELATIVE_DATES) for (const m of text.matchAll(new RegExp(src, 'gi'))) hits.push({ start: m.index, end: m.index + m[0].length, concrete: false });
    hits.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
    const kept = [];
    for (const h of hits) if (!kept.some(k => h.start < k.end && h.end > k.start)) kept.push(h);
    for (const h of kept) {
      const c = clauseAt(h.start);
      if (!c) continue;
      const dateText = text.slice(h.start, h.end);
      const cue = DATE_CUE.test(c.text);
      const [s, e] = windowAround(c, h.start, h.end, 48, 0);
      let status = 'confirmed', note = '', q = null, pri = 1;
      if (!h.concrete) {
        status = 'unclear'; note = 'Relative date: it needs an exact calendar date and time zone.';
        q = 'You wrote “' + dateText + '”. Can you give the exact date (and time zone) you need this by?';
      } else if (!cue) {
        status = 'unclear'; note = 'A date is given, but not what it is for (deadline, start or milestone).';
        q = 'What does “' + dateText + '” refer to: the deadline, a start date or a milestone?';
      } else if (!ctx.deadline) ctx.deadline = dateText;
      add({ category: 'Dates', status, start: s, end: e, phrase: text.slice(s, e), note, qkey: 'deadline', q, pri, title: ITEM_TITLE.Dates, match: dateText });
    }

    /* --- budget --- */
    const budgetClauses = new Set();
    for (const m of text.matchAll(new RegExp(CURRENCY, 'gi'))) {
      const c = clauseAt(m.index);
      if (!c) continue;
      budgetClauses.add(c);
      const a = m.index, b = a + m[0].length;
      const approx = APPROX_BEFORE.test(text.slice(Math.max(0, a - 15), a));
      const context = BUDGET_CONTEXT.test(c.text);
      const [s, e] = windowAround(c, a, b, 30, 0);
      let status = 'confirmed', note = '', q = null;
      if (!context) {
        status = 'unclear'; note = 'An amount appears, but it is not clear that it is the budget.';
        q = 'You mention “' + m[0] + '”. Is that the total budget?';
      } else if (approx) {
        status = 'unclear'; note = 'Approximate figure: is it fixed, an estimate or a maximum?';
        q = 'You wrote “' + short(text.slice(s, e), 50) + '”. Is that a fixed price, an estimate or a maximum?';
      } else ctx.budgetConfirmed = true;
      add({ category: 'Budget', status, start: s, end: e, phrase: text.slice(s, e), note, qkey: 'budget', q, pri: 1, title: ITEM_TITLE.Budget });
    }
    for (const c of clauses) {
      if (budgetClauses.has(c)) continue;
      const m = /\bbudget\b/i.exec(c.text);
      if (m && !(CURRENCY && new RegExp(CURRENCY, 'i').test(c.text))) {
        const [s, e] = windowAround(c, c.start + m.index, c.start + m.index + m[0].length, 20, 40);
        add({ category: 'Budget', status: 'unclear', start: s, end: e, phrase: text.slice(s, e), note: 'Budget is mentioned, but no figure is given.', qkey: 'budget', q: 'What is the budget (a fixed amount or a range), and is it a maximum?', pri: 1, title: ITEM_TITLE.Budget });
      }
    }

    /* --- vague wording --- */
    const occupied = [];
    const vagueFindings = [];
    for (const g of VAGUE) {
      const occ = [];
      for (const m of text.matchAll(new RegExp(g.re.source, 'gi'))) {
        const a = m.index, b = a + m[0].length;
        if (!m[0].trim() || occupied.some(o => a < o[1] && b > o[0])) continue;
        occ.push({ start: a, end: b, text: m[0] });
      }
      occ.forEach(o => occupied.push([o.start, o.end]));
      if (!occ.length) continue;
      const termMap = new Map(); occ.forEach(o => { const k = o.text.toLowerCase().trim(); if (!termMap.has(k)) termMap.set(k, o.text.trim()); });
      const terms = [...termMap.values()];
      const t = fmtTerms(terms);
      let q = g.q ? g.q(t) : null;
      if (g.key === 'urgent') {
        q = ctx.deadline
          ? 'You wrote ' + t + ' and also gave a date. Is “' + ctx.deadline + '” the firm deadline, or do you need it earlier?'
          : 'You wrote ' + t + '. What is the exact deadline (date and time zone), and what depends on it?';
      }
      if (g.key === 'cheap') q = ctx.budgetConfirmed ? null : 'You described the price as ' + t + '. What is the budget (a fixed amount or a range)?';
      const f = add({
        category: g.cat, status: 'unclear', start: occ[0].start, end: occ[0].end, phrase: occ[0].text, kind: 'vague',
        vkey: g.key, vtype: g.type, terms, occ, note: g.note, title: g.label, qkey: g.qkey || g.key,
        q, pri: (g.key === 'urgent' && ctx.deadline) ? 2 : g.pri
      });
      vagueFindings.push({ f, occ, hedgy: g.key === 'hedge' || g.key === 'qty' });
    }
    const hedgeOcc = vagueFindings.filter(v => v.hedgy).flatMap(v => v.occ.map(o => ({ o, key: v.f.vkey })));
    const consumed = new Set();

    /* --- items per clause --- */
    const seen = new Set();
    const claimed = new Set();
    function addItem(cat, c, s, e, key, extra) {
      const k = cat + '|' + key;
      if (seen.has(k)) return null;
      seen.add(k);
      claimed.add(c);
      const f = { category: cat, status: 'confirmed', start: s, end: e, phrase: text.slice(s, e), note: '', title: ITEM_TITLE[cat], clause: c, pri: 2 };
      Object.assign(f, extra || {});
      const inClause = hedgeOcc.filter(h => h.o.start >= c.start && h.o.end <= c.end);
      if (inClause.length && f.status === 'confirmed') {
        const hedge = inClause.find(h => h.key === 'hedge');
        const first = hedge || inClause[0];
        inClause.forEach(h => consumed.add(h.o));
        f.status = 'unclear';
        if (hedge) {
          f.note = 'Hedged wording (“' + hedge.o.text.toLowerCase() + '”): it is not clear this is required.';
          f.q = 'Is “' + short(f.phrase, 60) + '” in scope for the first version? Please mark it as must-have, nice-to-have or a later phase.';
        } else {
          f.note = 'Open-ended wording (“' + first.o.text.toLowerCase().replace(/\.$/, '') + '”): the full list is not given.';
          f.q = 'You wrote “' + short(f.phrase, 60) + '”. Can you list everything that is meant, including what “' + first.o.text.toLowerCase().replace(/\.$/, '') + '” covers?';
        }
        f.qkey = 'item-' + (findings.length + 1);
      }
      return add(f);
    }

    for (const c of clauses) {
      const t = c.text;

      let m;
      // responsibilities
      const actors = [...t.matchAll(new RegExp(RESP_ACTIVE.source, 'gi'))];
      if (actors.length) {
        actors.forEach((am, i) => {
          let endRel = i + 1 < actors.length ? actors[i + 1].index : t.length;
          const seg = t.slice(am.index, endRel).replace(/[\s,]+(?:and)?\s*$/i, '');
          const s0 = c.start + am.index;
          addItem('Responsibilities', c, s0, trimEnd(s0, s0 + seg.length), am[0].toLowerCase(), {});
        });
      } else if ((m = RESP_PASSIVE.exec(t))) {
        const [s, e] = windowAround(c, c.start + m.index, c.start + m.index + m[0].length, 40, 25);
        addItem('Responsibilities', c, s, e, m[0].toLowerCase(), {
          status: 'unclear', note: 'No owner is named. Who is responsible?',
          q: '“' + short(text.slice(s, e), 60) + '” does not say who is responsible. Who will do this, and by when?', qkey: 'who-' + c.start
        });
      } else if ((m = RESP_OWNER.exec(t))) {
        const [s, e] = windowAround(c, c.start + m.index, c.start + m.index + m[0].length, 40, 40);
        addItem('Responsibilities', c, s, e, m[0].toLowerCase(), {
          status: 'unclear', note: 'A responsibility is mentioned without a clear owner.',
          q: 'Who exactly is “' + short(m[0], 30) + '” in this sentence: ' + short(text.slice(s, e), 70) + '?', qkey: 'who-' + c.start
        });
      }

      // deliverables
      let delivSpan = null;
      for (const vm of t.matchAll(DELIV_VERB_RE)) {
        const vEnd = vm.index + vm[0].length;
        let rest = t.slice(vEnd, vEnd + 60);
        const cut = /[,;]|\band\s+(?:we|you|i|they|our|your)\b|\b(?:which|that)\b/i.exec(rest);
        if (cut) rest = rest.slice(0, cut.index);
        const nm = DELIV_NOUN_RE.exec(rest);
        if (!nm) continue;
        const s = c.start + vm.index, e = trimEnd(s, c.start + vEnd + nm.index + nm[0].length);
        const noun = nm[0].toLowerCase().replace(/(?:s|es)$/, '');
        if (addItem('Deliverables', c, s, e, noun, { pri: 1 })) { delivSpan = [s, e]; break; }
      }

      // features
      let fm = FEAT_A.exec(t) || FEAT_B.exec(t);
      if (fm && !FEAT_SKIP.test(t)) {
        const a = fm.index;
        const s = a <= 40 ? c.start : c.start + a;
        const e = trimEnd(s, c.end);
        if (!RESP_ACTIVE.test(t) || /\b(?:allow|let|enable)/i.test(fm[0])) {
          const f = addItem('Features', c, s, e, text.slice(s, e).toLowerCase(), {});
          if (f && (f.end - f.start) > 140) { const w = windowAround(c, c.start + a, c.start + a + fm[0].length, 60, 60); f.start = w[0]; f.end = w[1]; f.phrase = text.slice(w[0], w[1]); }
        }
      } else if (!FEAT_SKIP.test(t)) {
        const nm = FEAT_NOUN.exec(t);
        const inDeliv = nm && delivSpan && c.start + nm.index >= delivSpan[0] && c.start + nm.index < delivSpan[1];
        if (nm && !inDeliv) {
          const cm = FEAT_CONNECTOR.exec(t);
          const s = cm && cm.index < nm.index ? c.start + cm.index : c.start;
          const e = trimEnd(s, c.end);
          const f = addItem('Features', c, s, e, nm[0].toLowerCase(), {});
          if (f && (f.end - f.start) > 140) { const w = windowAround(c, c.start + nm.index, c.start + nm.index + nm[0].length, 60, 60); f.start = w[0]; f.end = w[1]; f.phrase = text.slice(w[0], w[1]); }
        }
      }

      // constraints
      for (const rule of CONSTRAINTS) {
        const cm = rule.re.exec(t);
        if (!cm) continue;
        if (rule.kind === 'access' && CONSTRAINTS[2].re.test(t)) continue; // a named standard is already present
        const a = c.start + cm.index, b = a + cm[0].length;
        const [s, e] = (rule.kind === 'negative' || rule.kind === 'limit')
          ? [a, trimEnd(a, Math.min(b, c.end))]
          : windowAround(c, a, b, rule.kind === 'platform' ? 16 : 30, 20);
        if (rule.kind === 'negative' && /\b(?:hesitate|worry)\b/i.test(t)) continue;
        const extra = { isPlatform: rule.kind === 'platform' };
        if (rule.kind === 'access') {
          Object.assign(extra, {
            status: 'unclear', note: '“' + cm[0].toLowerCase() + '” has no standard attached (for example WCAG 2.2 AA).',
            q: 'You asked for it to be “' + cm[0].toLowerCase() + '”. Which standard applies (for example WCAG 2.2 AA), or what specific needs must it meet?', qkey: 'access', pri: 2
          });
        } else extra.pri = 3;
        addItem('Constraints', c, s, e, rule.kind + ':' + cm[0].toLowerCase(), extra);
      }

      // bullets that matched nothing else are treated as feature/requirement lines
      if (c.bullet && !claimed.has(c) && t.split(/\s+/).length >= 3 && !kept.some(h => h.start >= c.start && h.end <= c.end) && !budgetClauses.has(c)) {
        addItem('Features', c, c.start, trimEnd(c.start, c.end), 'bullet:' + t.toLowerCase(), {});
      }
    }

    // hedge / open-ended groups fully covered by item questions do not ask again
    for (const v of vagueFindings) if (v.hedgy && v.occ.every(o => consumed.has(o))) v.f.q = null;

    // If nothing named as a deliverable but the writer clearly asks for something
    if (!findings.some(f => f.category === 'Deliverables')) {
      const c = clauses.find(x => NEED_VERB_RE.test(x.text));
      if (c) {
        const m = NEED_VERB_RE.exec(c.text);
        const s = c.start + m.index, e = trimEnd(s, c.end);
        add({ category: 'Deliverables', status: 'unclear', start: s, end: e, phrase: text.slice(s, e), note: 'Something is requested, but the deliverable is not clearly named.', qkey: 'deliverables', q: MISSING.Deliverables.q, pri: 1, title: ITEM_TITLE.Deliverables });
      }
    }

    /* --- missing core categories --- */
    for (const cat of Object.keys(MISSING)) {
      if (findings.some(f => f.category === cat)) continue;
      const mi = MISSING[cat];
      add({ category: cat, status: 'missing', start: null, end: null, phrase: null, note: 'Not mentioned in the request.', qkey: cat === 'Dates' ? 'deadline' : cat === 'Budget' ? 'budget' : 'miss-' + cat, q: mi.q, pri: mi.pri, title: mi.title });
    }

    /* --- other decisions --- */
    const hasPlatform = findings.some(f => f.isPlatform);
    if (!hasPlatform) {
      add({ category: 'Other decisions', status: 'missing', start: null, end: null, phrase: null, note: 'No platform, device, tool or hosting is named.', qkey: 'platform', q: 'Which platforms, devices or tools must it work with (for example mobile, WordPress or Shopify), and who will host it?', pri: 2, title: 'Platform / tech stack', fkey: 'platform' });
    }
    for (const ch of CHECKS) {
      let found = null;
      for (const c of clauses) {
        const m = ch.re.exec(c.text);
        if (m) { found = { c, m }; break; }
      }
      if (found) {
        const a = found.c.start + found.m.index, b = a + found.m[0].length;
        const [s, e] = windowAround(found.c, a, b, 14, 30);
        add({ category: 'Other decisions', status: 'confirmed', start: s, end: e, phrase: text.slice(s, e), note: '', title: ch.label, fkey: ch.key, pri: ch.pri });
      } else {
        add({ category: 'Other decisions', status: 'missing', start: null, end: null, phrase: null, note: 'Not mentioned in the request.', qkey: ch.key, q: ch.q, pri: ch.pri, title: ch.label, fkey: ch.key });
      }
    }

    /* --- order, counts, questions --- */
    findings.sort((a, b) => CAT_ORDER.indexOf(a.category) - CAT_ORDER.indexOf(b.category) ||
      (a.start == null ? 1e9 : a.start) - (b.start == null ? 1e9 : b.start));
    findings.forEach(f => { delete f.clause; });

    const counts = { confirmed: 0, unclear: 0, missing: 0 };
    findings.forEach(f => { counts[f.status]++; });

    const order = { missing: 0, unclear: 1, confirmed: 2 };
    const qs = findings.filter(f => f.q && f.status !== 'confirmed')
      .sort((a, b) => a.pri - b.pri || order[a.status] - order[b.status] || (a.start == null ? 1e9 : a.start) - (b.start == null ? 1e9 : b.start));
    const seenQ = new Set();
    const questions = [];
    for (const f of qs) {
      if (seenQ.has(f.qkey)) continue;
      seenQ.add(f.qkey);
      questions.push({ id: f.id, text: f.q, pri: f.pri, status: f.status, from: f.title, category: f.category });
    }
    const high = questions.filter(q => q.pri === 1).length;
    const readiness = !text.trim() ? '' : high
      ? high + ' high-priority question' + (high > 1 ? 's' : '') + ' to settle before work starts.'
      : questions.length ? 'No high-priority gaps, but ' + questions.length + ' open question' + (questions.length > 1 ? 's' : '') + ' remain.'
        : 'No open questions found. Still read it once yourself.';

    const spans = [];
    findings.forEach(f => {
      if (f.kind === 'vague') f.occ.forEach(o => spans.push({ start: o.start, end: o.end, id: f.id, kind: 'vague', status: 'unclear' }));
      else if (f.start != null) spans.push({ start: f.start, end: f.end, id: f.id, kind: 'item', status: f.status });
    });

    const result = { text, findings, counts, questions, readiness, spans };
    result.brief = buildBrief(result);
    return result;
  }

  /* ---------- brief + checklist (confirmed details only) ---------- */
  const TBC = 'To be confirmed';
  const cleanPhrase = p => {
    let s = String(p || '').replace(/\s+/g, ' ').trim().replace(/[.,;:!?]+$/, '');
    s = s.replace(/^(?:and|also|but|plus|so|or|with|including)\s+/i, '');
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const BRIEF_FIELDS = [
    { key: 'deliverables', label: 'Deliverables', test: f => f.category === 'Deliverables', prefix: 'Deliver' },
    { key: 'features', label: 'Key features', test: f => f.category === 'Features', prefix: 'Build and confirm' },
    { key: 'constraints', label: 'Constraints', test: f => f.category === 'Constraints' && !f.isPlatform, prefix: 'Meet constraint' },
    { key: 'dates', label: 'Dates and deadline', test: f => f.category === 'Dates', prefix: 'Meet date' },
    { key: 'budget', label: 'Budget', test: f => f.category === 'Budget', prefix: 'Stay within' },
    { key: 'responsibilities', label: 'Responsibilities', test: f => f.category === 'Responsibilities', prefix: 'Responsibility' },
    { key: 'audience', label: 'Target audience', test: f => f.fkey === 'audience', prefix: 'Note' },
    { key: 'success', label: 'Goals and success criteria', test: f => f.fkey === 'success', prefix: 'Note' },
    { key: 'platform', label: 'Platform and technology', test: f => f.fkey === 'platform', prefix: 'Note', extra: f => f.isPlatform },
    { key: 'content', label: 'Content and assets', test: f => f.fkey === 'content', prefix: 'Note' },
    { key: 'approvals', label: 'Approvals and revisions', test: f => f.fkey === 'approvals', prefix: 'Note' },
    { key: 'support', label: 'Hosting, support and handover', test: f => f.fkey === 'support', prefix: 'Note' },
    { key: 'payment', label: 'Payment terms and ownership', test: f => f.fkey === 'payment', prefix: 'Note' }
  ];

  function buildBrief(result) {
    const fields = [];
    const checklist = [];
    for (const spec of BRIEF_FIELDS) {
      const mine = result.findings.filter(f => spec.test(f) || (spec.extra && spec.extra(f)));
      const confirmed = mine.filter(f => f.status === 'confirmed');
      const open = mine.filter(f => f.status !== 'confirmed' && f.phrase);
      const vagueExtra = result.findings.filter(f => f.kind === 'vague' && ((spec.key === 'dates' && f.category === 'Dates') || (spec.key === 'budget' && f.category === 'Budget')));
      const hints = [...open, ...vagueExtra.filter(v => !open.includes(v))].map(f => '“' + short(f.phrase, 70) + '” (' + f.status + ')');
      const lines = confirmed.map(f => '- ' + cleanPhrase(f.phrase));
      fields.push({
        key: spec.key, label: spec.label,
        value: lines.length ? lines.join('\n') : TBC,
        resolved: lines.length > 0,
        hint: lines.length
          ? (hints.length ? 'Also raised but not yet clear: ' + hints.join('; ') : '')
          : (hints.length ? 'Raised but not clear enough to use: ' + hints.join('; ') : 'Not mentioned in the request.')
      });
      confirmed.forEach(f => checklist.push({ text: spec.prefix + ': ' + cleanPhrase(f.phrase), checked: false }));
      if (!lines.length) checklist.push({ text: TBC + ': ' + spec.label.toLowerCase(), checked: false });
    }
    return { fields, checklist };
  }

  function briefToMarkdown(title, fields, checklist) {
    const out = ['# ' + (title || 'Project brief'), '', '_Built only from details the client confirmed. Anything unresolved says "' + TBC + '"._', ''];
    fields.forEach(f => { out.push('## ' + f.label, '', f.value.trim() || TBC, ''); });
    out.push('## Checklist', '');
    checklist.forEach(i => out.push('- [' + (i.checked ? 'x' : ' ') + '] ' + i.text));
    return out.join('\n') + '\n';
  }

  function questionsToText(list) {
    if (!list.length) return '';
    return 'Hi, thanks for sending this over. Before we start, could you help with a few quick questions?\n\n' +
      list.map((q, i) => (i + 1) + '. ' + q).join('\n') + '\n\nThanks!';
  }

  return { analyze, buildBrief, briefToMarkdown, questionsToText, CAT_ORDER, CAT_LABEL, TBC };
});
