// Final report: HTML -> PDF (Chrome headless). Every number comes from results/final/numbers.json (this project's
// final runs) or results/m3/numbers.json (data description and Milestone 3 baseline numbers).
// A missing number stops the build. DRAFT=1 prints [pending] instead, for builds while runs are still going.
// Run: python3 src/final_report.py && python3 src/final_fig.py && node docs/make_final_pdf.js
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const DRAFT = process.env.DRAFT === '1';
const F = JSON.parse(fs.readFileSync(path.join(ROOT, 'results', 'final', 'numbers.json'), 'utf8'));
const M3 = JSON.parse(fs.readFileSync(path.join(ROOT, 'results', 'm3', 'numbers.json'), 'utf8'));
const svg = name => {
  const p = path.join(__dirname, name + '.svg');
  if (!fs.existsSync(p)) { if (DRAFT) return `<p>[figure ${name} pending]</p>`; throw new Error('missing ' + name); }
  return fs.readFileSync(p, 'utf8').replace(/^[\s\S]*?(<svg)/, '$1');
};

let pending = 0;
const get = (o, keys) => keys.reduce((x, k) => (x === undefined || x === null ? undefined : x[k]), o);
const need = (o, ...keys) => {
  const v = get(o, keys);
  if (v === undefined || v === null) {
    if (DRAFT) { pending++; return null; }
    throw new Error('missing ' + keys.join('.'));
  }
  return v;
};
const PEND = '<span class="pend">[pending]</span>';
const miss = () => { if (!DRAFT) throw new Error('missing number (run with DRAFT=1 to see where)'); pending++; return PEND; };
const P = DRAFT ? PEND : '';
const v = x => (x === null || x === undefined ? miss() : x);
const pct = x => (x === null || x === undefined ? miss() : (100 * x).toFixed(1) + '%');
const pts = x => (x === null || x === undefined ? miss() : (x < 0 ? '−' : x > 0 ? '+' : '') + Math.abs(100 * x).toFixed(1));
const n0 = x => (x === null || x === undefined ? miss() : Number(x).toLocaleString('en-US'));
const f1 = x => (x === null || x === undefined ? miss() : Number(x).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const f2 = x => (x === null || x === undefined ? miss() : Number(x).toFixed(2));
const usd = x => (x === null || x === undefined ? 'n/a' : '$' + Number(x).toFixed(x < 0.1 ? 3 : 2));
const ci = p => (!p ? miss() : `${pts(p.diff)} [${pts(p.lo)}, ${pts(p.hi)}]`);
// wording that follows the confidence interval, so the text can never claim more than the data show
const d2 = (p, a, b) => (!p ? miss() : `${a} minus ${b} is ${ci(p)} points, and the 95% interval ${p.lo > 0 || p.hi < 0 ? 'excludes' : 'includes'} zero`);
const sig = (p, than) => (!p ? miss() : p.lo > 0 ? `higher than ${than}, and the 95% interval excludes zero` : p.hi < 0 ? `lower than ${than}, and the 95% interval excludes zero` :
  (p.diff === 0 && p.lo === 0 && p.hi === 0) ? `the same as ${than}: no item differs` : `not clearly different from ${than} (the 95% interval includes zero)`);

const D = M3.data, DF = F._data;
const A = F['ALLaM 7B'], Q = F['Qwen 27B'], G = F['gpt-oss 20B'], GM = F['Gemma 4 31B'];
const MODELS = [['ALLaM 2 7B', A], ['Qwen 3.8 27B', Q], ['gpt-oss 20B', G], ['Gemma 4 31B', GM]].filter(([, M]) => M);
const LAB = { C1_direct_r: 'C1 direct', C2_cot_r: 'C2 chain of thought', C4_spec_code_r: 'C4 spec + code', C4_spec_code_r0: 'C4, first extractor prompt',
  E1_direct: 'E1 direct', E2_cot: 'E2 chain of thought', E4_spec_code: 'E4 spec + code' };
const meth = (M, k) => get(M, ['test', 'methods', k]);
const pair = (M, a, b, where = 'test') => (get(M, [where, 'pairs']) || []).find(p => p.a === a && p.b === b);
const ev = (M, k) => get(M, ['events', 'methods', k]);
const evPair = M => (get(M, ['events', 'pairs']) || [])[0];
const dv = (M, k) => get(M, ['dev_validation', k]);
const accCell = x => (!x ? '-' : `${pct(x.acc)}${x.lo !== null && x.lo !== undefined ? ` <span class="ci">[${(100 * x.lo).toFixed(0)}, ${(100 * x.hi).toFixed(0)}]</span>` : ''}`);
const nItems = M => (meth(M, 'C1_direct_r') || {}).n;

// ---------- tables ----------
const devRows = [['ALLaM 2 7B', A, 'C1_direct_r'], ['ALLaM 2 7B', A, 'C2_cot_r'], ['ALLaM 2 7B', A, 'C4_spec_code_r'],
  ['gpt-oss 20B', G, 'C1_direct_r'], ['gpt-oss 20B', G, 'C4_spec_code_r'], ['gpt-oss 20B', G, 'C4_spec_code_r0'],
  ['Gemma 4 31B', GM, 'C1_direct_r'], ['Gemma 4 31B', GM, 'C4_spec_code_r']]
  .filter(([, M, k]) => M && dv(M, k)).map(([name, M, k]) => {
    const x = dv(M, k), rep = x.new.repairs || {};
    const top = Object.entries(rep).sort((a, b) => b[1] - a[1]).map(([r, c]) => `${r} (${c})`).join(', ') || 'none';
    return `<tr><td>${name}</td><td>${LAB[k]}</td><td class="r">${x.n}</td><td class="r">${pct(x.old_strict)}</td><td class="r">${pct(x.old_tolerant)}</td><td class="r"><b>${pct(x.new_strict)}</b></td><td>${top}</td></tr>`;
  }).join('\n');

const testRows = MODELS.map(([name, M]) => {
  const t = M.test || {};
  return `<tr><td>${name}</td><td class="r">${n0(t.shared_items)} (${n0(t.shared_events)})</td><td class="r">${pct(t.majority_no)}</td>
  <td class="r">${accCell(meth(M, 'C1_direct_r'))}</td><td class="r">${accCell(meth(M, 'C2_cot_r'))}</td><td class="r">${accCell(meth(M, 'C4_spec_code_r'))}</td>
  <td class="r">${ci(pair(M, 'C4_spec_code_r', 'C1_direct_r'))}</td><td class="r">${ci(pair(M, 'C4_spec_code_r', 'C2_cot_r'))}</td><td class="r">${ci(pair(M, 'C2_cot_r', 'C1_direct_r'))}</td></tr>`;
}).join('\n');

const balRows = MODELS.map(([name, M]) => `<td class="r">${['C1_direct_r', 'C2_cot_r', 'C4_spec_code_r'].map(k => (meth(M, k) ? f2(meth(M, k).bal_acc) : '-')).join(' / ')}</td>`);

const SL = { domain: 'Domain', near: 'Within one ladder step of the threshold', distractor_flip: 'A report number would flip the answer', shape: 'Rule shape' };
const SLK = { weather: 'weather (NWS report)', fin: 'finance (1 line)', econ: 'economics (1 line)', true: 'yes', false: 'no', 'two bounds': 'two bounds (range)', 'one bound': 'one bound' };
const sliceRows = (M) => Object.entries(get(M, ['test', 'slices']) || {}).map(([col, rows]) => rows.map((r, i) => {
  const g = (r.C4_spec_code_r ?? null) !== null && (r.C1_direct_r ?? null) !== null ? r.C4_spec_code_r - r.C1_direct_r : null;
  return `<tr>${i === 0 ? `<td rowspan="${rows.length}">${SL[col]}</td>` : ''}<td>${SLK[r.key] || r.key}</td><td class="r">${r.n}</td><td class="r">${pct(r.C1_direct_r)}</td><td class="r">${r.C2_cot_r === undefined ? '-' : pct(r.C2_cot_r)}</td><td class="r">${pct(r.C4_spec_code_r)}</td><td class="r">${pts(g)}</td></tr>`;
}).join('\n')).join('\n');

const evRows = MODELS.map(([name, M]) => {
  const ms = Object.keys(get(M, ['events', 'methods']) || {});
  if (!ms.length) return `<tr><td>${name}</td><td colspan="8">${miss()}</td></tr>`;
  return ms.map((k, i) => {
    const x = ev(M, k);
    return `<tr>${i === 0 ? `<td rowspan="${ms.length}">${name}<br><span class="ci">${need(M, 'events', 'shared_events')} of ${need(M, 'events', 'planned_events')} events</span></td>` : ''}<td>${LAB[k]}</td><td class="r">${n0(x.contracts)}</td><td class="r">${pct(x.acc)}</td><td class="r">${pct(x.all_correct)}</td><td class="r">${pct(x.coherent)}</td><td class="r">${f1(x.tok_per_contract)}</td><td class="r">${f2(x.calls_per_event)}</td><td class="r">${usd(x.usd_per_1k_contracts)}</td></tr>`;
  }).join('\n');
}).join('\n');

const sizeRows = MODELS.map(([name, M]) => {
  const bs = get(M, ['events', 'by_size']);
  if (!bs || !bs.E1_direct || !bs.E4_spec_code) return '';
  return ['6 (weather)', '7 to 30', '31 to 70'].filter(s => bs.E1_direct[s] && bs.E4_spec_code[s]).map((s, i, arr) =>
    `<tr>${i === 0 ? `<td rowspan="${arr.length}">${name}</td>` : ''}<td>${s}</td><td class="r">${bs.E1_direct[s].events} / ${n0(bs.E1_direct[s].contracts)}</td><td class="r">${pct(1 - bs.E1_direct[s].acc)}</td><td class="r">${pct(1 - bs.E4_spec_code[s].acc)}</td><td class="r">${pct(1 - bs.E1_direct[s].all_correct)}</td><td class="r">${pct(1 - bs.E4_spec_code[s].all_correct)}</td></tr>`).join('\n');
}).join('\n');

// short method names keep each row of Table 6 on one line (C = one contract, E = whole event)
const SHORT = { C1_direct_r: 'C1 direct', C2_cot_r: 'C2 chain of thought', C4_spec_code_r: 'C4 spec + code', E1_direct: 'E1 direct', E2_cot: 'E2 chain of thought', E4_spec_code: 'E4 spec + code' };
const costRows = MODELS.map(([name, M]) => {
  const rows = [];
  for (const k of ['C1_direct_r', 'C2_cot_r', 'C4_spec_code_r']) {
    const x = meth(M, k); if (!x) continue;
    rows.push([SHORT[k], 'one contract', x.tok_in + x.tok_out, x.calls, x.latency_median, x.usd_per_1k_items, x.acc]);
  }
  for (const k of ['E1_direct', 'E2_cot', 'E4_spec_code']) {
    const x = ev(M, k); if (!x) continue;
    rows.push([SHORT[k], 'whole event', x.tok_per_contract, x.calls_per_event, null, x.usd_per_1k_contracts, x.acc]);
  }
  return rows.map((r, i) => `<tr>${i === 0 ? `<td rowspan="${rows.length}">${name}</td>` : ''}<td class="nw">${r[0]}</td><td class="r">${f1(r[2])}</td><td class="r nw">${f2(r[3])}${r[1] === 'whole event' ? ' per event' : ''}</td><td class="r">${r[4] === null ? '-' : f2(r[4]) + ' s'}</td><td class="r">${usd(r[5])}</td><td class="r">${pct(r[6])}</td></tr>`).join('\n');
}).join('\n');

// ---------- numbers used in the text ----------
const aD1 = dv(A, 'C1_direct_r') || {}, aD2 = dv(A, 'C2_cot_r') || {}, aD4 = dv(A, 'C4_spec_code_r') || {};
const gD4 = dv(G, 'C4_spec_code_r') || {}, gD0 = dv(G, 'C4_spec_code_r0') || {}, gD1 = dv(G, 'C1_direct_r') || {};
const st = (M) => get(M, ['c4_stages']) || {};
const c1e = (M) => get(M, ['c1_errors']) || {};
const es = (M, k) => get(M, ['events', 'stages', k]) || {};
// E4 events whose one extracted value was wrong, and the report number it matches (record, normal, ...)
const wve = (M, from) => (es(M, 'E4_spec_code').wrong_value_events || []).filter(x => !from || x.from === from);
const ed = (M, k) => get(M, ['events', 'error_distance', k]) || {};
const q42 = (get(Q, ['events', 'pairs']) || []).find(p => p.a === 'E4_spec_code' && p.b === 'E2_cot');
const qP = evPair(Q), gP = evPair(G), aP = evPair(A), mP = evPair(GM);
const th = k => get(GM, ['thinking', k]) || {};
const bsz = (M, k, size) => get(M, ['events', 'by_size', k, size]);
const wrongAt = (M, k, size) => { const x = bsz(M, k, size); return x ? pct(1 - x.acc) : miss(); };
const slice = (M, col, key, k) => ((get(M, ['test', 'slices', col]) || []).find(r => String(r.key) === key) || {})[k];
const evDiff = (name, p) => `${ci(p)} for ${name} (${p ? p.events : miss()} events; E4 better on ${p ? p.events_e4_better : miss()}, E1 better on ${p ? p.events_e1_better : miss()})`;
const b1 = M3.results['Qwen 27B | report'].overall.B1_no_evidence;

const html = `<!doctype html><html><head><meta charset="utf-8"><title>Final Report: When Does Executing Contract Rules Help?</title><style>
@page { size: Letter; margin: 0.65in 0.75in; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 9.8pt; line-height: 1.36; color: #000; margin: 0; }
h1 { font-size: 15pt; margin: 0 0 3px; }
.sub { margin: 0 0 1px; }
h2 { font-size: 11.6pt; margin: 14px 0 4px; break-after: avoid; }
h3 { font-size: 10.2pt; margin: 9px 0 3px; break-after: avoid; }
p { margin: 0 0 6px; }
ul, ol { margin: 0 0 6px; padding-left: 20px; }
li { margin: 0 0 3px; }
table { border-collapse: collapse; width: 100%; font-size: 8.5pt; margin: 5px 0 3px; break-inside: avoid; }
th, td { border: 1px solid #999; padding: 2px 4px; vertical-align: top; }
th { background: #ececec; text-align: left; }
.r { text-align: right; }
.ci { color: #444; font-size: 7.6pt; }
.cap { font-size: 8.6pt; margin: 0 0 9px; }
.abs { border: 1px solid #999; padding: 6px 9px; margin: 8px 0 6px; background: #f6f6f4; }
.pend { background: #ffe9a8; }
figure { margin: 8px 0 2px; break-inside: avoid; }
figure svg { width: 100%; height: auto; display: block; }
figure svg text { font-family: Arial, Helvetica, sans-serif !important; }
.keep { break-inside: avoid; }
.nw { white-space: nowrap; }
code { font-size: 8.8pt; }
</style></head><body>

<h1>When Does Executing Contract Rules Help? LLM Resolution of Real Kalshi Markets</h1>
<p class="sub"><b>Final Report</b>, Generative AI Engineering, Fall 2026</p>
<p class="sub">Team: Abhinav Sivakumar (as21153), Devansh Vikram (dv2482), Pranjal Mishra (pm4084)</p>
<p class="sub">Code, data and every model output: https://github.com/pmxlr8/kalshi-rules (tag <code>final</code>)</p>

<div class="abs"><b>Summary.</b> A prediction market must settle each contract from its written rules and an official source. We ask when it helps to let a language model turn the rule into a small spec and let code apply it (C4), instead of asking the model for the answer directly (C1) or with chain of thought (C2). We use ${n0(D.study)} real settled Kalshi markets with Kalshi's own outcome as the label, and the NWS climate report that the weather rules name as evidence. In Milestone 3, strict C4 lost to the direct answer, and we found that its losses were output-format failures. In the final system, a robust input/output layer (deterministic parsing, schema checks, one retry) is part of the pipeline, and strict C4 on dev rose from ${pct(aD4.old_strict)} to ${pct(aD4.new_strict)} for ALLaM 2 7B. On the held-out test split, C4 minus C1 is ${ci(pair(A, 'C4_spec_code_r', 'C1_direct_r'))} points for ALLaM 2 7B (${n0(nItems(A))} items). The three larger models are near the ceiling on single contracts (Gemma 4 31B with C1: ${pct((meth(GM, 'C1_direct_r') || {}).acc)} of ${n0(nItems(GM))} items), so we also settle whole events at once (6 to 70 sibling contracts that share one value). There, a strong model that answers without reasoning (Qwen 3.8 27B) makes errors in the direct batch answer and gets only ${pct(get(ev(Q, 'E1_direct') || {}, ['all_correct']))} of events fully right; code execution removes these errors: E4 minus E1 is ${ci(qP)} points of contract accuracy. Asking it to reason first (E2) does not do the same: E4 minus E2 is ${ci(q42)} points, because some of its long answers were cut off at the output limit or refused. Models that reason before they answer are near or at 100% with the direct batch answer too, so code adds nothing for them (E4 minus E1: ${ci(gP)} for gpt-oss 20B, whose value step took the record high on ${wve(G, 'record').length} weather events, and ${ci(mP)} for Gemma 4 31B), but Gemma spends ${f1(th('E1_direct').think_per_unit)} hidden thinking tokens per contract, which nobody can check. For the small model (ALLaM 2 7B), E4 ${aP && aP.hi < 0 ? 'hurts' : 'does not help'} on whole events (E4 minus E1: ${ci(aP)} points). On events with 7 to 30 contracts it is ${ci(get(A, ['events', 'pairs_by_size', '7 to 30']))} points, because the model cannot write many spec lines in order, although C4 is its best method on single contracts. So execution helps when the comparisons are the weak step and the model can still write each spec correctly. Code and hidden thinking are two ways to get the comparisons right; only code leaves an auditable record.</div>

<h2>1. Problem, users and what success means</h2>
<p><b>Task.</b> Kalshi lists contracts such as "Will the maximum temperature in Central Park be above 76°F on Oct 30, 2026?". Each contract has rules text that names the measured quantity, the source and the YES condition. After the event, the exchange settles every contract YES or NO. Input to our system: the rules and the YES label of a contract, and the evidence document (for weather, the NWS daily climate report that the rules name). Output: YES or NO, and for the structured methods a trace (spec and extracted value) that a person can check.</p>
<p><b>Users.</b> The settlement team of an exchange, and traders or auditors who check settlements. For them, a wrong settlement costs money and trust, an answer in the wrong format is a failure, and an answer they cannot check is worth less than one they can.</p>
<p><b>Why GenAI, and why this question.</b> Rules are written in natural language with many variants ("greater than", "77° or above", "between 70° and 71°", ranges with 0.9999 ends), and the evidence is a semi-structured report with many numbers. A language model can read both. But the final step is a numeric comparison, which language models are known to get wrong. So we ask: <b>when does it help to let code do the comparison?</b></p>
<p><b>Success criteria (fixed before the test runs).</b> (1) Strict accuracy on held-out events: an answer must be in the required format, because that is what a deployed system gets. (2) Balanced accuracy, because ${pct(DF.test_no_share)} of test items resolve NO. (3) Differences between methods are paired on the same items, with a 95% interval from a bootstrap over events. (4) Cost: tokens, calls and latency per contract. (5) For whole events, all sibling verdicts must be consistent with one value. A strong system is right, cheap and checkable; a weak one is right only after we fix its output by hand.</p>

<h2>2. Data</h2>
<p><b>Markets and labels.</b> We pulled ${n0(D.markets)} settled markets from ${D.series} series through Kalshi's public API (closed ${D.first_close} to ${D.last_close}). Applying each market's structured threshold to its final value gives back Kalshi's outcome on ${n0(D.gold_agree_numeric)} of ${n0(D.numeric_value)} markets, so labels need no hand annotation. Our study set has ${D.study} markets from ${D.events} events (${D.by_domain.weather} weather, ${D.by_domain.fin} finance, ${D.by_domain.econ} economics), split by event into dev (${D.by_split.dev} items, ${D.events_by_split.dev} events) and test (${D.by_split.test} items, ${D.events_by_split.test} events). We changed prompts only on dev and froze them before the test runs.</p>
<p><b>Evidence.</b> Weather evidence is the NWS climate report for the station and date in the rules. It also lists the record, the normal, the departure from normal and last year's value, so the model has to pick the right number. On ${Math.round(100 * D.weather_dflip_share)}% of weather items, at least one of these numbers would flip the answer. The weather rules name the NWS station report (for example CLINYC) but say the value is "according to The Weather Company". We give the NWS report: its observed value equals Kalshi's settled value on all 384 weather items (checked in the self-test). Finance and economics evidence is one line with the official value, so it tests reading the rule more than finding the value.</p>
<p><b>Test sets.</b> (a) Gemma 4 31B runs all ${DF.test_items} test items. (b) ALLaM 2 7B, Qwen 3.8 27B and gpt-oss 20B run a fixed subset because of Groq free-tier daily token limits: a quarter of the test events in each domain (at least 2), seed 2026, ${DF.subset_items} items from ${DF.subset_events} events (${DF.subset_by_domain.weather} weather, ${DF.subset_by_domain.econ} economics, ${DF.subset_by_domain.fin} finance). ALLaM ran further test items as its daily budget allowed; Table 2 gives each model's item count. (c) For whole-event resolution we use every settled contract of the ${DF.event_set.events} test events: ${n0(DF.event_set.contracts)} contracts, ${DF.event_set.min} to ${DF.event_set.max} per event (${DF.event_set.by_size['6 (weather)']} weather events with 6, ${DF.event_set.by_size['7 to 30']} with 7 to 30, ${DF.event_set.by_size['31 to 70']} S&P 500 hourly events with 60 or 70). ALLaM's 4,096-token window limits it to the ${DF.event_set.le30_events} events with at most 30 contracts.</p>

<h2>3. System design</h2>
<figure>${svg('final_system')}</figure>
<p class="cap">Figure 1. The methods. All share the model, the evidence and the robust I/O layer (grey). In C4 and E4 the model never compares numbers: it writes the rule as a spec and reads one value, and Python decides.</p>
<p><b>Baselines.</b> Majority class (always NO), B1 (the model sees the contract but no evidence), C1 (direct answer as JSON) and C2 (chain of thought in at most 150 words, then JSON). C1 is the main baseline: it is the simplest credible system.</p>
<p><b>C4, spec + code.</b> Call 1: the model writes a JSON spec (quantity, unit, comparator, threshold, or low and high for a range). Call 2: the model reads the evidence and returns the measured value and a short label of the line it used. Python applies the spec to the value. Each part answers an observed problem: the model compares numbers wrongly (Milestone 3 hand labels), so code compares; the evidence has distractors, so extraction is a separate, checkable step.</p>
<p><b>Robust I/O layer (new in the final system).</b> In Milestone 3 most strict C4 errors were output-format errors, not reasoning errors. We now handle them inside the pipeline, not in scoring: (1) a deterministic parser that reads JSON, then a "verdict is X" phrase, then the value from a JSON reply that was cut off; (2) a schema check and canonical form for specs (for example, a range given as a list in the threshold field becomes low and high); (3) one retry with the exact error message if the reply still has no valid answer; (4) a shorter extractor reply (a label, not a word-for-word quote, which made ALLaM run out of tokens on fixed-width report lines) and one sentence that asks for the observed value, not the record or the normal. Every repair is saved with the item, so we can count how often each one fires.</p>
<p><b>Whole-event resolution (E1, E2, E4).</b> A real resolver settles all contracts of an event together, and they share one evidence document and one value. E1 returns a JSON map of verdicts for all contracts in one call. E2 reasons first. E4 writes one spec line per contract in a small text format (<code>C07: between 7350 7374.9999</code>), extracts the value once, and Python applies every spec. A missing contract ID or spec line triggers one retry that names the missing IDs. This setting tests what we could not test on single contracts with strong models: doing many comparisons at once.</p>
<p><b>Models and serving.</b> ALLaM 2 7B, Qwen 3.8 27B (reasoning off) and gpt-oss 20B (low reasoning effort) on the Groq API, and Gemma 4 31B on the Gemini API, all on free tiers at temperature 0. The Gemini API returns Gemma's thinking between thought tags; we remove it before parsing. Every call is cached by its full request, so all tables rebuild without API calls, and a client-side token limiter keeps us under the free-tier rate limits.</p>

<h2>4. Evaluation protocol</h2>
<ul>
<li><b>Outcome metrics:</b> strict accuracy (main), balanced accuracy, share of items with no valid answer. For events: contract accuracy, share of events with every contract right, and coherence (one value of the quantity explains all verdicts; every gold answer set passes this check).</li>
<li><b>Process metrics:</b> for C4 and E4 we score each stage against the gold data: is the spec right for the true value, and is the extracted value the true value. We also count every repair and retry of the I/O layer.</li>
<li><b>Statistics:</b> paired differences on shared items; 95% intervals from 2,000 bootstrap samples over events, because items of one event share evidence and their errors are correlated (Section 8 shows a case where one extraction error is repeated on 6 contracts).</li>
<li><b>Cost and reliability:</b> input and output tokens, calls per contract, median API latency, and cost at Groq list prices (Qwen 3.8 27B: $0.80 / $4.00 per million input / output tokens; gpt-oss 20B: $0.075 / $0.30; ALLaM 2 7B has no listed price). Gemma 4 31B ran on the Gemini API free tier, so we report its tokens but no price.</li>
<li><b>Protocol:</b> dev for every prompt change; the test split once, with frozen prompts. Each method sees the same items, and tables use only items (or events) that every compared method has.</li>
</ul>

<h2>5. How the system evolved: baseline, diagnosis, fix</h2>
<p><b>Baseline.</b> Without evidence, Qwen 3.8 27B scores ${pct(b1.acc)} on ${b1.n} dev items, but its balanced accuracy is ${f2(b1.bal_acc)}: it answers NO on ${pct(M3.b1.pred_no_share)} of items, close to the majority rate. The outcome cannot be read from the contract alone. With evidence, the direct answer C1 is strong for the large models and weaker for ALLaM 2 7B (Table 1).</p>
<p><b>Diagnosis (Milestone 3).</b> Under strict scoring, C4 lost to C1 for every model. For ALLaM 2 7B, strict C4 on dev was ${pct(aD4.old_strict)}, and ${pct(aD4.old_no_answer)} of items had no valid answer. An audit of every strict error showed two causes: extractor replies cut off before the JSON closed, and ranges written as a list. A tolerant re-scoring of the same outputs gave ${pct(aD4.old_tolerant)}. The idea worked; the plumbing did not.</p>
<p><b>Fix and validation on dev.</b> We built the fixes into the pipeline (Section 3) and reran dev. Table 1 shows that strict accuracy with the robust layer reaches or passes the old tolerant estimate for C1 and C2, and comes close to it for C4. For ALLaM C4, strict accuracy rose by ${pts(aD4.new_strict - aD4.old_strict)} points, and ${aD4.new ? aD4.new.items_with_repair : miss()} of ${aD4.n} items needed at least one repair. A second dev finding: gpt-oss 20B's extractor took the record high, which sits next to the observed value in the report. Adding one sentence ("give the observed value ..., not a record, normal, departure ...") moved strict C4 on its dev weather items from ${pct(gD0.new_strict)} to ${pct(gD4.new_strict)} (Table 1, last two rows; the first prompt is kept as an ablation, run on ${gD0.n} items).</p>
<div class="keep"><table>
<tr><th>Model</th><th>Method</th><th class="r">Dev items</th><th class="r">Old, strict</th><th class="r">Old, tolerant</th><th class="r">Robust layer, strict</th><th>Repairs that fired (items)</th></tr>
${devRows}
</table>
<p class="cap">Table 1. Dev accuracy before and after the robust I/O layer, on the same items. "Old, tolerant" re-scores the Milestone 3 outputs after the repairs we used in scoring; it is an estimate, not a deployable system. gpt-oss 20B dev runs cover the weather items (and 2 others for C1). The C4 rows for gpt-oss compare the final extractor prompt with the first one.</p></div>
<figure>${svg('final_fig1')}</figure>
<p class="cap">Figure 2. (A) Dev accuracy before (open) and after (filled) the robust I/O layer; same data as Table 1. (B) Held-out test accuracy with 95% intervals from a bootstrap over events; same data as Table 2.</p>

<h2>6. Held-out results: one contract at a time</h2>
<div class="keep"><table>
<tr><th>Model</th><th class="r">Items (events)</th><th class="r">Always NO</th><th class="r">C1 direct</th><th class="r">C2 chain of thought</th><th class="r">C4 spec + code</th><th class="r">C4 − C1</th><th class="r">C4 − C2</th><th class="r">C2 − C1</th></tr>
${testRows}
</table>
<p class="cap">Table 2. Held-out test, strict scoring. Accuracy with a 95% interval over events; differences in points with 95% intervals, paired on the same items. Gemma 4 31B runs the full test split; the other models run the fixed subset (Section 2). Balanced accuracy (C1 / C2 / C4): ${MODELS.map(([name], i) => name + ' ' + balRows[i].replace(/<\/?td[^>]*>/g, '')).join('; ')}.</p></div>
<p><b>ALLaM 2 7B.</b> C4 is ${sig(pair(A, 'C4_spec_code_r', 'C1_direct_r'), 'C1')} (${ci(pair(A, 'C4_spec_code_r', 'C1_direct_r'))} points). It is also ${sig(pair(A, 'C4_spec_code_r', 'C2_cot_r'), 'C2')} (${ci(pair(A, 'C4_spec_code_r', 'C2_cot_r'))}). Chain of thought alone is ${sig(pair(A, 'C2_cot_r', 'C1_direct_r'), 'the direct answer')} (${ci(pair(A, 'C2_cot_r', 'C1_direct_r'))}). So for the small model, the gain comes from moving the comparison to code, not from asking the model to reason more.</p>
<p><b>The larger models.</b> On the subset, C4 minus C1 is ${ci(pair(Q, 'C4_spec_code_r', 'C1_direct_r'))} for Qwen and ${ci(pair(G, 'C4_spec_code_r', 'C1_direct_r'))} for gpt-oss. On all ${n0((get(GM, ['test', 'shared_items'])))} test items, it is ${ci(pair(GM, 'C4_spec_code_r', 'C1_direct_r'))} for Gemma 4 31B. Single contracts are easy for these models: one value, one comparison. The one difference with an interval that excludes zero is gpt-oss C4 against chain of thought: C4 is ${sig(pair(G, 'C4_spec_code_r', 'C2_cot_r'), 'C2')} (${ci(pair(G, 'C4_spec_code_r', 'C2_cot_r'))} points), because with chain of thought gpt-oss abstains more often (Section 8). To find where structure helps a strong model on accuracy, we moved to whole events (Section 7).</p>
<div class="keep"><table>
<tr><th>Item type</th><th></th><th class="r">Items</th><th class="r">C1</th><th class="r">C2</th><th class="r">C4</th><th class="r">C4 − C1</th></tr>
${sliceRows(A)}
</table>
<p class="cap">Table 3. ALLaM 2 7B on the held-out test split, by item type (strict).</p></div>

<h2>7. When does structure help? Whole events</h2>
<p>For the three larger models, single contracts leave little room to show a benefit. A real resolver, however, settles all contracts of an event, and the S&P 500 hourly events have 60 or 70 thresholds 5 or 25 points apart. Deciding all of them in one answer means many comparisons, and one slip makes the set inconsistent. Code does these comparisons for free once the specs and the value are right. We also run the small model, on the events that fit its context window.</p>
<div class="keep"><table>
<tr><th>Model</th><th>Method</th><th class="r">Contracts</th><th class="r">Contract accuracy</th><th class="r">Events all correct</th><th class="r">Coherent</th><th class="r">Tokens per contract</th><th class="r">Calls per event</th><th class="r">Cost per 1,000 contracts</th></tr>
${evRows}
</table>
<p class="cap">Table 4. Whole-event resolution on the held-out test events (strict). "Coherent": one value of the quantity explains all verdicts of the event. Events: those that every listed method finished.</p></div>
<p><b>Result.</b> E4 minus E1 in contract accuracy is ${evDiff('Qwen', qP)}, ${evDiff('gpt-oss', gP)}, ${evDiff('Gemma', mP)} and ${evDiff('ALLaM', aP)} points. Table 5 and Figure 3 break this down by ladder size.</p>
<p><b>Where the errors are.</b> Qwen's E1 errors are not limited to long ladders: it gets ${wrongAt(Q, 'E1_direct', '6 (weather)')} of contracts wrong on 6-contract weather events, ${wrongAt(Q, 'E1_direct', '7 to 30')} on 7 to 30 and ${wrongAt(Q, 'E1_direct', '31 to 70')} on 31 to 70, while one at a time it gets ${pct(slice(Q, 'domain', 'weather', 'C1_direct_r'))} of the weather items of the subset right (C1). Deciding several comparisons in one answer causes the errors, not the length of the ladder. E4 makes no error at any size for Qwen.</p>
<figure>${svg('final_fig2')}</figure>
<p class="cap">Figure 3. Whole events: share of wrong contracts (top) and of events with at least one wrong contract (bottom), by ladder size. Same data as Table 5.</p>
<p><b>Reasoning closes the gap, at a hidden cost.</b> gpt-oss 20B (low reasoning effort) gets ${pct(get(ev(G, 'E1_direct') || {}, ['acc']))} of contracts right with E1, and Gemma 4 31B, which thinks before it answers, gets ${pct(get(ev(GM, 'E1_direct') || {}, ['acc']))}. A repeat run that recorded Gemma's hidden thinking (Section 9, Table 7) shows ${f1(th('E1_direct').think_per_unit)} hidden tokens per contract on top of ${f1(th('E1_direct').visible_per_unit)} visible ones. So a strong model gets the ladder right either by letting code do the comparisons (E4) or by thinking; only E4 leaves a spec and a value that a person can check.${gP && gP.diff < 0 ? ` For gpt-oss, E4 is even slightly lower than E1 (${ci(gP)} points): its spec lines were all right, but its value step took the record high on ${wve(G, 'record').length} weather events, and E1 got those events right (Section 8).` : ''}</p>
${(() => {
  const e1 = ev(A, 'E1_direct'), e4 = ev(A, 'E4_spec_code'), st4 = es(A, 'E4_spec_code'), L = get(A, ['lenient_e4']);
  const ps = get(A, ['events', 'pairs_by_size']) || {}, s6 = ps['6 (weather)'], s30 = ps['7 to 30'];
  const b1 = bsz(A, 'E1_direct', '7 to 30'), b4 = bsz(A, 'E4_spec_code', '7 to 30'), w1 = bsz(A, 'E1_direct', '6 (weather)'), w4 = bsz(A, 'E4_spec_code', '6 (weather)');
  if (!e1 || !e4 || !L || !s6 || !s30 || !b1 || !b4 || !w1 || !w4) return `<p><b>The small model: the spec step breaks on longer ladders.</b> ${miss()}</p>`;
  const Ls = L.stale ? null : (L.by_size || {})['7 to 30'];
  const lenTxt = !Ls ? miss() : `${pct(Ls.lenient_acc)} of contracts right on the events with 7 to 30 contracts, ${Math.abs(Ls.lenient_acc - Ls.e1_acc) < 0.02 ? 'about the same as' : Ls.lenient_acc > Ls.e1_acc ? 'above' : 'still below'} E1 (${pct(Ls.e1_acc)})`;
  return `<p><b>The small model: the spec step breaks on longer ladders.</b> Over its ${need(A, 'events', 'shared_events')} events, ALLaM 2 7B gets ${pct(e1.acc)} of contracts right with E1 and ${pct(e4.acc)} with E4: E4 is ${sig(aP, 'E1')} (${ci(aP)} points). The size of the event decides it. On the 6-contract weather events, E4 gets ${pct(w4.acc)} against ${pct(w1.acc)} for E1 (${ci(s6)} points; ${s6.events} events). On the events with 7 to 30 contracts, E4 gets ${pct(b4.acc)} against ${pct(b1.acc)} (${ci(s30)} points; ${s30.events} events). The value step mostly works: E4 read the settled value in ${v(st4.value_right_events)} of ${v(st4.events)} events, and only ${n0(st4.value + st4['spec + value'])} of the ${n0(st4.wrong)} wrong E4 contracts have a wrong value. The spec step fails: ${n0(st4.spec + st4['spec + value'])} wrong contracts have a spec line that gives the wrong outcome even for the true value, and ${n0(st4.missing)} have no spec line that our parser accepts after the retry (${n0(st4['spec + value'])} contracts have both a wrong spec and a wrong value, so these counts overlap). Reading the replies, ALLaM shifts the thresholds by one rung, repeats one line for every contract, invents a regular ladder that is not in the rules, or writes words before the comparator ("C01: Average regular gas prices &lt;= $4.09" for the contract "Above 4.10"). The last form breaks our format, so we also scored E4 with a lenient parser that skips such words (<code>src/lenient_e4.py</code>, from the cache, no new calls): ${lenTxt}. So the result does not come from strict parsing: the small model cannot copy a long list of rules into specs in order. On single contracts, where each call writes one spec from one rule, C4 is its best method (Section 6). Structure helps the small model only when the spec step is short.</p>`;
})()}
${(() => {
  // Chain of thought on whole events (E2). It is in the tables when it finished every shared event; otherwise it is
  // reported here, paired with E1 and E4 on the events it finished.
  const rows = [['ALLaM 2 7B', A], ['Qwen 3.8 27B', Q], ['gpt-oss 20B', G], ['Gemma 4 31B', GM]].map(([name, M]) => {
    const kept = ev(M, 'E2_cot'), pm = get(M, ['events', 'partial_methods', 'E2_cot']);
    if (!kept && !pm) return null;
    const prs = kept ? (get(M, ['events', 'pairs']) || []) : (pm.pairs || []);
    return { name, M, kept, shared: get(M, ['events', 'shared_events']), n: kept ? kept.events : pm.events,
      a2: kept ? kept.acc : pm.acc, a1: kept ? ev(M, 'E1_direct').acc : pm.e1_acc_same_events,
      a4: kept ? ev(M, 'E4_spec_code').acc : pm.e4_acc_same_events, sizes: kept ? null : pm.events_by_size, tok: kept ? kept.tok_per_contract : pm.tok_per_contract,
      p21: prs.find(p => p.a === 'E2_cot' && p.b === 'E1_direct'), p42: prs.find(p => p.a === 'E4_spec_code' && p.b === 'E2_cot') };
  }).filter(Boolean);
  if (!rows.length) return '';
  const why = r => {
    if (!r.p21 || !r.p42) return '';
    if (r.M === A && r.p21.lo > 0 && r.p42.hi < 0) return ' So for the small model, reasoning helps on whole events where code hurts: with its steps written out it can still compare, but it cannot write a long list of spec lines in order.' + ((c => c && c.lo <= 0 && c.hi >= 0)(pair(A, 'C2_cot_r', 'C1_direct_r')) ? ' On single contracts, chain of thought did not help it (Section 6); one long answer is where the written steps pay off.' : '');
    if (r.M !== A && r.p42.lo > 0) return ` So for ${r.name}, code beats visible reasoning on the same events, at about the same token cost (${f1(r.tok)} tokens per contract for E2, ${f1((ev(r.M, 'E4_spec_code') || {}).tok_per_contract)} for E4, ${f1((ev(r.M, 'E1_direct') || {}).tok_per_contract)} for E1).`;
    if (r.M !== A && r.p21.lo > 0) return ` So for ${r.name}, visible reasoning also removes most E1 errors, at ${f1(r.tok)} tokens per contract against ${f1((ev(r.M, 'E4_spec_code') || {}).tok_per_contract)} for E4, and only E4 leaves a record that a person can check.`;
    return '';
  };
  const one = r => `${r.name} ${r.kept ? `finished all ${r.shared} events` : `finished ${r.n} of its ${r.shared} events in time for this report (${Object.entries(r.sizes || {}).sort((x, y) => parseInt(x[0]) - parseInt(y[0])).map(([k, v]) => `${v} with ${k.replace(' (weather)', '')} contracts`).join(', ')}; the free tier allows few calls per day)`}. On ${r.kept ? 'them' : 'those events'}, E2 gets ${pct(r.a2)} of contracts right, against ${pct(r.a1)} for E1 and ${pct(r.a4)} for E4. ${d2(r.p21, 'E2', 'E1')}; ${d2(r.p42, 'E4', 'E2')}.${why(r)}${cut(r)}`;
  const cut = r => {
    const c = get(r.M, ['events', 'e2_check']);
    if (!c || !c.events_invalid) return '';
    if (r.M === Q) return ` E2 lost contracts on ${v((ev(Q, 'E2_cot') || {}).events_with_error)} events. On the two 13-contract payroll events and one Los Angeles event, Qwen wrote one line of reasoning per contract, far more than 150 words, and the reply stopped at our output limit before the JSON map. On the payroll events the retry did the same; on the Los Angeles event the retry returned a bare map with the YES/NO boundary one rung off, the E1 error. On one Miami event it refused every contract because the rules cite The Weather Company and the report is from the NWS, the reason gpt-oss gave with C2 (Section 8). On the ${c.full_events} events where E2 gave a verdict for every contract (a choice that favors E2), it gets ${pct(c.acc.E2_cot)}, against ${pct(c.acc.E1_direct)} for E1 and ${pct(c.acc.E4_spec_code)} for E4. So the reasoning itself mostly works; a long free-text answer is the new way to fail.`;
    const how = r.M === A ? ` (${c.invalid_series.KXINX || 0} of them are 30-contract S&P 500 events, where the model repeated blank lines or contract IDs until the output limit)` : '';
    return ` E2 left contracts without a verdict on ${c.events_invalid} of these events${how}. On the other ${c.full_events} events, where E2 answered fully (a choice that favors E2), E2 gets ${pct(c.acc.E2_cot)}, E1 ${pct(c.acc.E1_direct)} and E4 ${pct(c.acc.E4_spec_code)}: when its answer is complete, reasoning ${Math.abs(c.acc.E2_cot - c.acc.E4_spec_code) <= 0.005 ? 'does as well as code' : c.acc.E2_cot > c.acc.E4_spec_code && c.acc.E2_cot > c.acc.E1_direct ? 'beats both the direct answer and code' : c.acc.E2_cot > c.acc.E1_direct ? 'beats the direct answer but not code' : 'does not beat the direct answer'}, but a long free-text answer is itself a new way to fail.`;
  };
  return `<p><b>Reasoning on whole events (E2).</b> E2 asks for step-by-step reasoning (at most 150 words) before the verdict map. ${rows.map(one).join(' ')}</p>`;
})()}
<div class="keep"><table>
<tr><th>Model</th><th>Contracts per event</th><th class="r">Events / contracts</th><th class="r">E1 wrong contracts</th><th class="r">E4 wrong contracts</th><th class="r">E1 events with an error</th><th class="r">E4 events with an error</th></tr>
${sizeRows}
</table>
<p class="cap">Table 5. Whole events by ladder size.</p></div>

<h2>8. Failure analysis</h2>
<p><b>Direct answers of the small model (C1, ALLaM 2 7B, test).</b> ${v(c1e(A).errors)} errors: ${v(c1e(A).yes_on_no)} say YES when the answer is NO, ${v(c1e(A).no_on_yes)} say NO when it is YES, and ${v(c1e(A).no_answer)} give no valid answer. In Milestone 3 we read every wrong dev answer on weather: most stated the right value but compared it wrongly (for example, 70 is "not" in "69° to 70°"), or anchored on the number in the rule. Distractors in the report were rarely the cause. This is the error that code execution removes.</p>
<p><b>Remaining C4 errors (test).</b> ALLaM 2 7B: ${v(st(A).errors)} errors; by stage ${JSON.stringify(st(A).by_stage || {}).replace(/[{}"]/g, '').replace(/,/g, ', ').replace(/:/g, ': ')}; where the wrong value came from: ${JSON.stringify(st(A).wrong_value_from || {}).replace(/[{}"]/g, '').replace(/,/g, ', ').replace(/:/g, ': ')}. Qwen: ${v(st(Q).errors)}; gpt-oss: ${v(st(G).errors)}; Gemma: ${v(st(GM).errors)}. A "spec" error means the spec gives the wrong outcome even for the true value; a "value" error means the extracted value is not the settled value. On dev, ALLaM's ${need(A, 'c4_stages_dev', 'errors')} C4 errors were all value errors (${need(A, 'c4_stages_dev', 'by_stage', 'value')}), and ${need(A, 'c4_stages_dev', 'max_one_event')} of them came from one Los Angeles report (a 102°F day, one degree below the record): the extractor said the value was missing, and that one mistake was copied to every contract of the day. C4 errors are correlated within an event, which is why we bootstrap over events.</p>
<p><b>Whole events.</b> Qwen's wrong E1 contracts sit close to the settled value: ${pct(ed(Q, 'E1_direct').le1)} are within one ladder step of it (against ${pct(ed(Q, 'all_contracts').le1)} of all contracts), and ${pct(ed(Q, 'E1_direct').gt5)} are more than 5 steps away. In ${v(get(ev(Q, 'E1_direct') || {}, ['coherent_when_wrong']))} of the ${v(get(ev(Q, 'E1_direct') || {}, ['events_with_error']))} Qwen events with an E1 error, the wrong answer set is still coherent: the model puts the YES/NO boundary of the ladder at the wrong rung. So the batch errors are the same near-threshold comparisons that the small model gets wrong on single contracts, now made inside one long answer. E4 contract errors split into spec-line errors (Qwen ${v(es(Q, 'E4_spec_code').spec)}, gpt-oss ${v(es(G, 'E4_spec_code').spec)}, Gemma ${v(es(GM, 'E4_spec_code').spec)}) and value errors (Qwen ${v(es(Q, 'E4_spec_code').value)}, gpt-oss ${v(es(G, 'E4_spec_code').value)}, Gemma ${v(es(GM, 'E4_spec_code').value)}); the value was right in ${v(es(Q, 'E4_spec_code').value_right_events)} of ${v(es(Q, 'E4_spec_code').events)} Qwen events, ${v(es(G, 'E4_spec_code').value_right_events)} of ${v(es(G, 'E4_spec_code').events)} gpt-oss events and ${v(es(GM, 'E4_spec_code').value_right_events)} of ${v(es(GM, 'E4_spec_code').events)} Gemma events. ${(() => {
  const all = wve(G), rec = wve(G, 'record'), nw = (bsz(G, 'E4_spec_code', '6 (weather)') || {}).events;
  if (!all.length) return '';
  const cities = Object.entries(rec.reduce((o, x) => { const c = { AUS: 'Austin', LAX: 'Los Angeles', PHIL: 'Philadelphia', CHI: 'Chicago', DEN: 'Denver', MIA: 'Miami', NY: 'New York' }[x.event.replace(/^KX(HIGH|LOWT)/, '').split('-')[0]] || 'other'; o[c] = (o[c] || 0) + 1; return o; }, {})).map(([c, k]) => `${k} in ${c}`).join(', ');
  const lead = rec.length === all.length ? `Every gpt-oss value error is the record high again` : `${rec.length} of the ${all.length} gpt-oss value errors are the record high again`;
  return `${lead}: on ${rec.length} of its ${v(nw)} weather events (${cities}), the extractor took the third number of a line such as "MAXIMUM 75 5:11 PM 87 2015" (the record, 87) instead of the first (the observed value, 75), although the prompt says "not a record". Every weather report has this layout, and the same prompt read the right number on the other weather events, so the dev fix made this error rare but did not remove it. With E1, gpt-oss got all ${rec.length} of these events right. In E4 one value serves every contract of the event, so one wrong value turns every contract between the two numbers wrong (${rec.map(x => x.wrong).join(', ')} contracts here).`;
})()} When E4 is wrong it is wrong in a checkable way: the spec line or the value is visible.</p>
<p><b>Format failures that remain.</b> After one retry, ALLaM still had no valid answer on ${pct(get(A, ['test', 'methods', 'C1_direct_r', 'no_answer']))} (C1), ${pct(get(A, ['test', 'methods', 'C2_cot_r', 'no_answer']))} (C2) and ${pct(get(A, ['test', 'methods', 'C4_spec_code_r', 'no_answer']))} (C4) of test items. gpt-oss 20B abstains on direct questions it finds ambiguous (${pct(gD1.old_no_answer)} of dev C1 items), and the retry does not change that, because the reply is valid JSON. Gemma 4 31B's hidden thinking counts toward the output limit. With our first limit of ${n0(need(GM, 'output_limit_cut', 'limit'))} tokens, ${v(need(GM, 'output_limit_cut', 'events_cut'))} of its ${v(need(GM, 'output_limit_cut', 'events'))} E1 answers stopped before the JSON ended (all on events with ${v(need(GM, 'output_limit_cut', 'smallest_event_cut'))} or more contracts; ${n0(need(GM, 'output_limit_cut', 'contracts_invalid'))} contracts without a verdict, and contract accuracy fell to ${pct(need(GM, 'output_limit_cut', 'acc'))}). We raised Gemma's limit to ${n0(need(GM, 'output_limit_cut', 'new_limit'))} tokens and reran all its events; Table 4 uses the rerun. Its single-contract C1 and C4 replies were not cut: no reply needed a repair (${v(need(GM, 'test', 'methods', 'C1_direct_r', 'items_with_repair'))} and ${v(need(GM, 'test', 'methods', 'C4_spec_code_r', 'items_with_repair'))} items with a repair).</p>
${(() => {
  const ab = need(G, 'test', 'abstain'), n = need(G, 'test', 'shared_items');
  if (!ab || !ab.C1_direct_r || !ab.C2_cot_r || !ab.C4_spec_code_r) return `<p><b>Abstentions of gpt-oss 20B.</b> ${miss()}</p>`;
  const k = ['C1_direct_r', 'C2_cot_r', 'C4_spec_code_r'], c2 = ab.C2_cot_r;
  const allAb = k.every(m => ab[m].wrong === ab[m].abstain);
  const lead = allAb ? `Every single-contract error of gpt-oss 20B on the subset is an abstention, not a wrong YES or NO`
    : `Most single-contract errors of gpt-oss 20B on the subset are abstentions (wrong: ${k.map(m => ab[m].wrong).join(', ')} for C1, C2, C4)`;
  return `<p><b>Abstentions of gpt-oss 20B (test subset, ${n} items).</b> ${lead}: C1 abstains on ${ab.C1_direct_r.abstain}, C2 on ${c2.abstain} and C4 on ${ab.C4_spec_code_r.abstain} items. We read every C2 reply. In ${c2.source_name}, it refuses because the rules say "according to The Weather Company" and the evidence is an NWS report; the NWS value is the settled value (Section 2). In ${c2.issue_date}, it reads the issue date of the report (the next morning) as the observation date, although the report says "summary for October 14". ${c2.other ? `${c2.other} have another reason. ` : ''}C1 replies give no reason, but ${ab.C1_on_C2_abstain_events} of its ${ab.C1_direct_r.abstain} abstentions fall on the same events. C4 asks the model only for the value and leaves the rule to code, so neither the source line nor the date stops it; its one abstention is an extractor reply that names the right line but gives no value. For a resolver an abstention is safer than a wrong verdict, but each one still needs a person.</p>`;
})()}
<p><b>A parser bug, found on test.</b> On ${v(need(G, 'parser_fix', 'events_hit'))} of gpt-oss 20B's first ${v(need(G, 'parser_fix', 'weather_events'))} weather events, E4 had no verdict for 4 of the 6 contracts (${v(need(G, 'parser_fix', 'contracts_invalid'))} contracts in all), and its E4 accuracy on these events was ${pct(need(G, 'parser_fix', 'weather_acc_before'))}, below E1. The model was not wrong. It wrote its range lines with a degree sign ("C02: between 81° and 82°"), and our spec-line pattern expected the second number right after the first, so every range contract was dropped. The retry could not help (it failed on ${v(need(G, 'parser_fix', 'retries_failed'))} of ${v(need(G, 'parser_fix', 'events_hit'))} events), because the model wrote the same, correct line again. We changed the pattern to accept unit marks (°, °F, %, $) within one line, added the case to the self-test, and re-scored the finished events from the cache without new calls (<code>src/rescore_events.py</code>): ${pct(need(G, 'parser_fix', 'acc_before'))} → ${pct(need(G, 'parser_fix', 'acc_after'))} on the ${v(need(G, 'parser_fix', 'events'))} events finished at that time. No other model's events changed. Every E4 number in this report uses the fixed parser; the old records are in <code>runs/openai_gpt-oss-20b/events_parser_v1/</code>.</p>

<h2>9. Trade-offs</h2>
<div class="keep"><table>
<tr><th>Model</th><th>Method</th><th class="r">Tokens per contract</th><th class="r">Calls per contract or event</th><th class="r">Median latency per call</th><th class="r">Cost per 1,000 contracts</th><th class="r">Accuracy</th></tr>
${costRows}
</table>
<p class="cap">Table 6. Cost and reliability on the held-out test sets. C rows settle one contract per run; E rows settle a whole event. Latency is API time per call on the free tiers (it varies with load and excludes our rate-limit waits).</p></div>
<figure>${svg('final_fig3')}</figure>
<p class="cap">Figure 4. Accuracy against tokens per contract for every method and model (same data as Tables 2, 4 and 6). Gemma's hidden thinking is not included here; see Table 7.</p>
<ul>
<li><b>Quality against cost.</b> On single contracts, C4 makes 2 calls and uses more tokens than C1. For the small model it buys accuracy; for the large models it buys almost nothing. On whole events, E4 extracts the value once for the whole ladder, so for Qwen it uses ${f1(get(ev(Q, 'E4_spec_code') || {}, ['tok_per_contract']))} tokens per contract, far below C4 on single contracts (${f1((meth(Q, 'C4_spec_code_r') || {}).tok_in + (meth(Q, 'C4_spec_code_r') || {}).tok_out)} per item) but above E1 (${f1(get(ev(Q, 'E1_direct') || {}, ['tok_per_contract']))}), and it keeps the ladder consistent.</li>
<li><b>Code or thinking.</b> For a model that does not reason (Qwen), E4 removes every batch error for ${f1(get(ev(Q, 'E4_spec_code') || {}, ['tok_per_contract']))} tokens per contract, against ${f1(get(ev(Q, 'E1_direct') || {}, ['tok_per_contract']))} for E1. Visible reasoning (E2) costs about as much as E4 (${f1(get(ev(Q, 'E2_cot') || {}, ['tok_per_contract']))} tokens per contract) and is less accurate (${pct(get(ev(Q, 'E2_cot') || {}, ['acc']))}). Gemma reaches the same accuracy with E1 at ${f1(th('E1_direct').visible_per_unit)} visible plus ${f1(th('E1_direct').think_per_unit)} hidden tokens per contract; E4 on Gemma costs more (${f1(th('E4_spec_code').visible_per_unit)} plus ${f1(th('E4_spec_code').think_per_unit)}) and adds no accuracy. A thinking model also thinks on easy single contracts: ${f1(th('C1_direct_r').think_per_unit)} hidden tokens per C1 item.</li>
<li><b>Latency.</b> Two sequential calls double the waiting time per contract. For settlement, which runs once after the event, this matters less than accuracy.</li>
<li><b>Auditability.</b> C4 and E4 leave a spec and a value that a person can check in seconds; a wrong settlement can be traced to one line. C1 and C2 leave a verdict and, at best, free text.</li>
<li><b>Complexity and reliability.</b> The structured methods need a parser, a schema, canonical forms and retries. This code is small, but it is where most of our Milestone 3 failures were. Without it, the structured method is worse than the simple one.</li>
</ul>
<div class="keep"><table>
<tr><th>Gemma 4 31B, method</th><th>Unit</th><th class="r">Records</th><th class="r">Visible tokens per unit</th><th class="r">Hidden thinking per unit</th><th class="r">Calls per record</th><th class="r">Accuracy (repeat run)</th></tr>
${['C1_direct_r', 'C2_cot_r', 'C4_spec_code_r', 'E1_direct', 'E4_spec_code'].map(k => { const x = th(k); return `<tr><td>${LAB[k]}</td><td>${k.startsWith('E') ? 'contract' : 'item'}</td><td class="r">${v(x.records)}</td><td class="r">${f1(x.visible_per_unit)}</td><td class="r">${f1(x.think_per_unit)}</td><td class="r">${f2(x.calls_per_record)}</td><td class="r">${pct(x.acc)}</td></tr>`; }).join('\n')}
</table>
<p class="cap">Table 7. Hidden thinking of Gemma 4 31B. The Gemini API counts it only in the total token count, so the main runs did not record it; we repeated E1 and E4 on all test events and C1, C2 and C4 on 60 test items with a fresh cache (src/thinking_probe.py). The repeat run gives the same accuracy as the main run.</p></div>

<h2>10. Lessons learned</h2>
<ul>
<li><b>Interfaces decide the result.</b> Strict C4 for the small model went from the worst method to the best one without any change to the idea, only to the input/output handling. A method comparison that ignores format failures measures the plumbing.</li>
<li><b>Tolerant scoring is an estimate, not a result.</b> Our tolerant score was close, but not equal, to what the real fixed pipeline gets (Table 1).</li>
<li><b>Strong models need a harder setting, not a harder metric.</b> At the single-contract level the larger models are near 100%, and the only clear gain from execution there is fewer refusals (gpt-oss, C4 against C2). The accuracy benefit appears when one answer must hold many comparisons, and only for the model that answers without reasoning (Qwen); a thinking model gets there too, at a hidden token cost. Visible chain of thought gets there only when its long answer is complete (Qwen: E4 minus E2 is ${ci(q42)} points).</li>
<li><b>Structure moves the hard step; it does not remove it.</b> Execution takes the comparisons away from the model but asks it to translate each rule into a spec. For the small model, one translation per call is easy (C4 is its best method), but 7 to 30 translations in one answer are not (there E4 is far below E1). The value step also stays with the model, and in E4 one wrong value hits every contract of the event (gpt-oss, Section 8). The right unit of work depends on the model.</li>
<li><b>Check every model for cut answers.</b> An output limit that is safe for one model can cut another: Gemma's hidden thinking used up the budget, and a large E1 answer looked like a model failure until we read the raw reply.</li>
<li><b>A retry repairs the model, not the parser.</b> When gpt-oss wrote "between 81° and 82°", the retry asked again and got the same correct line. The parser must accept every form that the prompt's own examples allow (our prompt shows "70° to 71°"), and the self-test must hold one real reply per form.</li>
<li><b>Look at the outputs, and test the fix on new data.</b> The record-high error and the "missing value" error were each one pattern, found by reading items. One prompt sentence fixed the first on dev, but on test gpt-oss still took the record on ${wve(G, 'record').length} weather events. A prompt makes such an error rare; a check in code (the observed value is the first number on its line) would remove it.</li>
<li><b>Assumptions that were wrong.</b> Our Milestone 2 plan used edited contracts; they were artificial and real revisions are rare (${M3.data.revisions.test.flips} outcome flips in ${M3.data.revisions.test.n} test weather items). We expected distractors to drive errors; for the small model, comparisons did. We expected long ladders to cause the batch errors; for Qwen, short ladders had them too. We expected E4 to help every model on whole events; for the small model it hurt on the longer ones. We planned to use a paid tier and Llama 3.1, which is no longer on Groq.</li>
</ul>

<h2>11. Limitations</h2>
<ul>
<li>Free-tier limits: the three Groq models run a ${DF.subset_items}-item subset (${DF.subset_events} events) on single contracts (${(() => { const f = get(A, ['test_full']), x = get(A, ['test_extension_partial']);
  return f ? `ALLaM also finished all ${n0(f.shared_items)} test items, where C4 minus C1 is ${ci((f.pairs || []).find(p => p.a === 'C4_spec_code_r' && p.b === 'C1_direct_r'))} points`
    : x ? `ALLaM's run on the other ${n0(x.planned_items - DF.subset_items)} test items did not finish by the deadline, so we do not use it` : 'the small model ran the same subset'; })()}), and intervals are wide. Results for them are evidence, not proof.</li>
<li>Finance and economics evidence is one line with the official value; we do not test finding the value in a long release (no retrieval).</li>
<li>One run per item at temperature 0; no self-consistency or sampling.</li>
<li>Only 4 models from two providers; served models may change. ALLaM cannot run events with more than 30 contracts.</li>
<li>Labels come from Kalshi's structured fields, which agree with Kalshi's outcome on all but one market.</li>
</ul>

<h2>12. Future directions</h2>
<ul>
<li><b>A router:</b> use C1 for easy items and C4 or E4 when the event has many contracts or the item is near the threshold; choose the rule on dev, score on test.</li>
<li><b>Per-contract specs for small models:</b> write one spec per call (as in C4) but extract the value once per event (as in E4). This keeps what works for the small model and avoids its whole-event spec errors.</li>
<li><b>Real source documents</b> for finance and economics (BLS CPI release, exchange closing data), with retrieval and value extraction from long text.</li>
<li><b>Value checks:</b> for reports with a fixed layout, such as the NWS climate report, read the observed value with a small parser and compare it with the model's value; flag a mismatch for a person. This would have caught every gpt-oss record-high error.</li>
<li><b>Spec checks:</b> compare the spec with the YES label automatically (for example, the range in "70° to 71°" must match the spec bounds), and sample two specs and flag disagreement for a person.</li>
<li><b>Constrained decoding</b> (JSON mode or a grammar) to remove the remaining format failures at the source.</li>
<li><b>Other rule types:</b> rules with text outcomes, multiple conditions or rounding clauses, where the spec format must grow.</li>
</ul>

<h2>13. Reproducibility and team contributions</h2>
<p>The repository has the data (Parquet), every per-item and per-event output, the model-call cache (all tables and figures rebuild without API calls), pinned package versions, and the scripts: <code>run_final.sh</code> and <code>run_final2.sh</code> (all final runs), <code>src/final_report.py</code> (numbers), <code>src/final_fig.py</code> (figures), <code>docs/make_final_pdf.js</code> (this report) and <code>src/app.py</code> (demo). Every number in this report is read from <code>results/final/numbers.json</code>.</p>
<p><b>Contributions.</b> Abhinav Sivakumar: robust I/O layer (parser, schema checks, retries) and its dev validation. Devansh Vikram: test runs, run scripts and cost accounting on the free tier. Pranjal Mishra: whole-event resolution, analysis, figures and the demo. All: failure analysis, report and demo video.</p>
</body></html>`;

// ---------- claim checks: wording that is fixed in the text must still match the data ----------
const CLAIMS = [];
const claim = (name, f) => { let ok; try { ok = !!f(); } catch (e) { ok = null; } CLAIMS.push([name, ok]); };
const s30 = () => get(A, ['events', 'pairs_by_size', '7 to 30']);
claim('summary: ALLaM E4 does not help on whole events (E4 - E1 interval not above zero)', () => aP.lo <= 0);
claim('summary, ALLaM paragraph, lessons: on 7 to 30 contracts E4 is clearly below E1', () => s30().hi < 0);
claim('ALLaM paragraph: the value step mostly works (right value in at least 80% of events; value errors at most 10% of wrong contracts)', () => { const x = es(A, 'E4_spec_code'); return x.value_right_events >= 0.8 * x.events && x.value + x['spec + value'] <= 0.1 * x.wrong; });
claim('ALLaM paragraph: lenient parser does not lift E4 above E1 on 7 to 30', () => { const L = get(A, ['lenient_e4']); const b = L.by_size['7 to 30']; return !L.stale && b.lenient_acc <= b.e1_acc + 0.02; });
claim('summary: Qwen E4 - E1 interval above zero', () => qP.lo > 0);
claim('section 7: E4 makes no error at any size for Qwen', () => ev(Q, 'E4_spec_code').acc === 1);
claim('summary, section 7: gpt-oss and Gemma E1 at least 99%', () => ev(G, 'E1_direct').acc >= 0.99 && ev(GM, 'E1_direct').acc >= 0.99);
claim('section 6: the only single-contract pair of Qwen, gpt-oss, Gemma that excludes zero is gpt-oss C4 - C2', () =>
  [Q, G, GM].every(M => (get(M, ['test', 'pairs']) || []).every(p => (p.lo > 0 || p.hi < 0) === (M === G && p.a === 'C4_spec_code_r' && p.b === 'C2_cot_r'))));
claim('section 8: gpt-oss abstains more with C2 than with C1 and C4', () => { const a = get(G, ['test', 'abstain']); return a.C2_cot_r.abstain > a.C1_direct_r.abstain && a.C2_cot_r.abstain > a.C4_spec_code_r.abstain; });
claim('section 6: ALLaM C4 above C1 and C2, C2 - C1 interval includes zero', () => { const a = pair(A, 'C4_spec_code_r', 'C1_direct_r'), b = pair(A, 'C4_spec_code_r', 'C2_cot_r'), c = pair(A, 'C2_cot_r', 'C1_direct_r'); return a.lo > 0 && b.lo > 0 && c.lo <= 0 && c.hi >= 0; });
claim('summary, lessons: Qwen E4 - E2 interval above zero', () => !!q42 && q42.lo > 0);
claim('section 7, E2: Qwen E2 errors are the 4 events we read (2 payroll cut in every call, 1 Los Angeles, 1 Miami refusal)', () => {
  const c = get(Q, ['events', 'e2_check']), e = ev(Q, 'E2_cot');
  return !!c && !!e && c.events_invalid === 3 && c.cut_every_call === 2 && c.invalid_series.KXPAYROLLS === 2 && c.invalid_series.KXHIGHMIA === 1 && e.events_with_error === 4; });
claim('section 7, E2: ALLaM has exactly the 5 S&P 500 E2 events we read (blank lines or repeated IDs)', () => {
  const c = get(A, ['events', 'e2_check']); return !c || (c.invalid_series.KXINX || 0) === 5; });
claim('sections 7, 8: every gpt-oss E4 error is a record-high value error on weather, with no spec error, and E1 got those events right', () => {
  const x = es(G, 'E4_spec_code'), r = wve(G, 'record');
  return r.length > 0 && r.length === wve(G).length && r.every(e => e.domain === 'weather') && x.spec === 0 && x['spec + value'] === 0 && x.missing === 0
    && x.value === r.reduce((a, e) => a + e.wrong, 0) && x.events - x.value_right_events === r.length && gP.events_e1_better === r.length; });
const bad = CLAIMS.filter(([, ok]) => ok !== true);
for (const [n, ok] of CLAIMS) console.log(`${ok === true ? 'ok  ' : ok === null ? 'n/a ' : 'FAIL'} ${n}`);
if (bad.length && !DRAFT) throw new Error(`${bad.length} claim(s) do not hold; fix the text`);

const outHtml = path.join(__dirname, 'final_report.html');
const outPdf = path.join(__dirname, 'Final_Report.pdf');
fs.writeFileSync(outHtml, html);
execFileSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${outPdf}`, pathToFileURL(outHtml).href],
  { stdio: 'ignore' });
console.log('wrote', outPdf, DRAFT ? `(draft, ${pending} pending numbers)` : '');
