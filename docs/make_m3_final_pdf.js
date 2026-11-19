// Milestone 3 report, final: the first draft (docs/Milestone3_Progress_Report.pdf; v2: docs/m3_report_v2.html), same
// sections and framing, updated with the evaluation loops and the frozen test run. HTML -> PDF (Chrome headless).
// Every number is read from results/loops/<loop>/<model>/<evidence>_<split>/summary.json (src/loop_eval.py), the test
// run records (runs/test/...), or, for the first draft's Groq runs, results/m3/numbers.json and results/m3/b0.json.
// A missing number stops the build. Run from the repo root:
//   cd src && ../.venv/bin/python m3_loops_figure.py && cd .. && node docs/make_m3_final_pdf.js
// Writes docs/Milestone3_Report.pdf (earlier drafts are kept).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const MODEL = 'ollama_llama3.1-8b-8k';
const need = (v, what) => { if (v === undefined || v === null) throw new Error('missing ' + what); return v; };
const readJSON = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const sumPath = (tag, ev, split) => path.join('results', 'loops', tag, MODEL, `${ev}_${split}`, 'summary.json');
const S = (tag, ev, split) => readJSON(sumPath(tag, ev, split));
const has = (tag, ev, split) => fs.existsSync(path.join(ROOT, sumPath(tag, ev, split)));
const ov = (s, m) => need(s.L2_overall.find(r => r.method === m), `${s.tag} ${s.evidence} ${m}`);
const pair = (s, a, b) => need(s.L2_pairs.find(q => q.compare === `${a} - ${b}` && q.scoring === 'strict'), `${s.tag} ${a}-${b}`);
const vs = (s, base, m) => need((s.L2_vs_baseline || []).find(r => r.baseline === base && r.method === m), `${s.tag} vs ${base} ${m}`);
const pct = x => (100 * need(x, 'pct')).toFixed(1) + '%';
const num = x => (100 * need(x, 'num')).toFixed(1);
const sgn = x => (x < 0 ? '−' : x > 0 ? '+' : '') + Math.abs(100 * x).toFixed(1);
const ci = p => `${sgn(p.diff)} [${sgn(p.ci_low).replace('+', '')}, ${sgn(p.ci_high).replace('+', '')}]`;
const fb = r => `${r.fixed} fixed / ${r.broken} broken`;
const sig = p => p.ci_low > 0 || p.ci_high < 0;
const gain = (r, a = 'C4_spec_code', b = 'C1_direct') => sgn(r[a] - r[b]);

// ---- the first draft's Groq runs (draft pipeline) ----
const NUM = readJSON('results/m3/numbers.json'), B0J = readJSON('results/m3/b0.json');
const D = NUM.data, PILOT = NUM.pilot;
const dr = k => need(NUM.results[k], 'draft ' + k);
const allam = dr('ALLaM 7B | report'), qwen = dr('Qwen 27B | report'), gpt = dr('gpt-oss 20B | report_both');
const aErr = need(NUM.errors['ALLaM 7B | report'], 'ALLaM errors');
const aCause = need(allam.c4_causes.find(r => r.domain === 'weather'), 'ALLaM causes');
const aCut = aCause['format: extractor JSON cut off'], aSlip = aCause['format: spec field slip'], aVal = aCause['still wrong: value'];
const aSl = (k, v) => need(allam.slices[k].find(r => r[k] === v), `ALLaM slice ${k}`);
const b0dev = B0J.dev.all.acc, b0devW = B0J.dev.weather.acc;
const aC1 = allam.overall.C1_direct, aC4 = allam.overall.C4_spec_code;
const aPairTol = need(allam.pairs.find(q => q.compare === 'C4_spec_code - C1_direct' && q.scoring === 'tolerant'), 'ALLaM tol pair');
const qB1 = qwen.overall.B1_no_evidence;

// ---- the loops and the test run (Llama 3.1 8B, local) ----
const d0 = S('loop0', 'report', 'dev'), d1 = S('loop1', 'report', 'dev'), d2 = S('loop2', 'report', 'dev');
const d3a = S('loop3', 'report', 'dev'), d3b = S('loop3b', 'report', 'dev'), d3c = S('loop3c', 'report', 'dev');
const d1n = S('loop1_nojson', 'report', 'dev');
const b2d = S('loop3c', 'report_both', 'dev');
const t = S('test', 'report', 'test');
const tb = has('test', 'report_both', 'test') ? S('test', 'report_both', 'test') : null;
const c4 = s => s.L1_components.C4_spec_code;
const B0 = s => ov(s, 'C1_direct').b0;
const tok = s => Math.round(ov(s, 'C4_spec_code').tokens);
const tC1 = ov(t, 'C1_direct'), tC2 = ov(t, 'C2_cot'), tC4 = ov(t, 'C4_spec_code'), tB1 = ov(t, 'B1_no_evidence');
const t41 = pair(t, 'C4_spec_code', 'C1_direct'), t42 = pair(t, 'C4_spec_code', 'C2_cot'), t21 = pair(t, 'C2_cot', 'C1_direct');
const tBias = need(t.L3_direct_bias, 'test bias');
const tSl = (k, v) => need(t.L3_slices[k].find(r => String(r[k]) === v), `test slice ${k} ${v}`);
const b2or = need(b2d.L3_oracle, 'oracle');
const leak1 = 0, leak2 = 11, leak3b = 12; // counted in docs/lab_notebook.md (loop 3): quantities naming a bound

// test error anatomy, counted from the run records; C2's wrong comparisons were read by hand (notebook, test entry)
const recs = m => fs.readFileSync(path.join(ROOT, 'runs', 'test', MODEL, 'report', `${m}.jsonl`), 'utf8')
  .trim().split('\n').map(l => JSON.parse(l));
const tr1 = recs('C1_direct'), tr2 = recs('C2_cot');
const NYC = 'KXLOWTNYC';
const accWhere = (rs, f) => { const g = rs.filter(f); return g.filter(r => r.correct).length / g.length; };
const nycWrong1 = tr1.filter(r => r.series === NYC && !r.correct).length;
const nycAcc1 = accWhere(tr1, r => r.series === NYC), restAcc1 = accWhere(tr1, r => r.series !== NYC);
const rangeEvents = {};
tr1.filter(r => r.strike_type === 'between').forEach(r => { rangeEvents[r.event] = (rangeEvents[r.event] || 0) + (r.verdict === 'YES' ? 1 : 0); });
const nRange = Object.keys(rangeEvents).length, nMultiYes = Object.values(rangeEvents).filter(k => k > 1).length;
const c2WrongVerdicts = tr2.filter(r => !r.correct && (r.verdict === 'YES' || r.verdict === 'NO')).length;
const c2MaxOut = Math.max(...tr2.map(r => r.out_tok));
const c4Fixed = Math.round((tC4.acc - tC4.acc_first) * tC4.n);

// ---- Table 1: every model and run, strict scoring ----
const loopSrc = s => s && ({ n: ov(s, 'C1_direct').n, b0: B0(s),
  acc: m => { const r = s.L2_overall.find(q => q.method === m); return r ? { acc: r.acc, n: r.n } : null; },
  pair: (a, b) => s.L2_pairs.find(q => q.compare === `${a} - ${b}` && q.scoring === 'strict') });
const draftSrc = (r, b0) => ({ n: r.overall.C1_direct.n, b0,
  acc: m => (r.overall[m] ? { acc: r.overall[m].acc, n: r.overall[m].n } : null),
  pair: (a, b) => r.pairs.find(q => q.compare === `${a} - ${b}` && q.scoring === 'strict') });
const accCell = (src, m) => { if (!src) return '<td class="r">running</td>'; const r = src.acc(m); if (!r) return '<td class="r">–</td>';
  return `<td class="r">${num(r.acc)}${r.n < src.n ? ` <span class="g">(${r.n})</span>` : ''}</td>`; };
const pairCell = (src, a, b) => { if (!src) return '<td class="r"></td>'; const p = src.pair(a, b); if (!p) return '<td class="r">–</td>';
  const txt = ci(p) + (p.n < src.n ? ` <span class="g">(${p.n})</span>` : ''); return `<td class="r">${sig(p) ? '<b>' + txt + '</b>' : txt}</td>`; };
const T1 = [
  ['ALLaM 2 7B', 'draft, Groq', '1 report', 'dev', draftSrc(allam, b0dev)],
  ['Qwen 3.8 27B', 'draft, Groq', '1 report', 'dev', draftSrc(qwen, b0dev)],
  ['gpt-oss 20B', 'draft, Groq', '2 reports', 'dev weather', draftSrc(gpt, b0devW)],
  ['Llama 3.1 8B', 'draft (loop 0)', '1 report', 'dev', loopSrc(d0)],
  ['', 'frozen (v3c)', '1 report', 'dev', loopSrc(d3c)],
  ['', 'frozen (v3c)', '1 report', '<b>test, once</b>', loopSrc(t)],
  ['', 'frozen (v3c)', '2 reports', 'dev weather', loopSrc(b2d)],
  ['', 'frozen (v3c)', '2 reports', '<b>test weather, once</b>', loopSrc(tb)],
];
const t1html = T1.map(([mdl, pipe, ev, split, src], i) => `<tr${i === 3 ? ' class="top"' : ''}><td class="nw">${mdl}</td><td class="nw">${pipe}</td><td class="nw">${ev}</td><td class="nw">${split}</td>`
  + `<td class="r">${src ? src.n : 300}</td><td class="r">${src ? num(src.b0) : ''}</td>${accCell(src, 'C1_direct')}${accCell(src, 'C2_cot')}${accCell(src, 'C4_spec_code')}`
  + `${pairCell(src, 'C4_spec_code', 'C1_direct')}${pairCell(src, 'C4_spec_code', 'C2_cot')}</tr>`).join('\n');

// ---- Table 2: the loops ----
const loopRows = [
  ['0', 'The draft\'s prompts, regenerated on Llama 3.1 8B', 'baseline',
    `C1 ${pct(ov(d0, 'C1_direct').acc)}, C2 ${pct(ov(d0, 'C2_cot').acc)}, C4 ${pct(ov(d0, 'C4_spec_code').acc)}; only ${pct(c4(d0).quote_found)} of C4's "word for word" quotes are really in the report`],
  ['1', 'Quote at most 10 words; one schema-checked retry for <i>every</i> method; JSON mode on and off (the draft\'s plan, P1)',
    `${aCut} of ALLaM's ${aCut + aSlip + aVal} strict C4 errors were JSON cut off while copying a whole report line, ${aSlip} were spec field slips`,
    `quotes found ${pct(c4(d0).quote_found)} → ${pct(c4(d1n).quote_found)}; C4 tokens ${tok(d0)} → ${tok(d1n)}; accuracy unchanged. JSON mode: C1 ${ci(vs(d1, 'loop1_nojson', 'C1_direct'))} (${fb(vs(d1, 'loop1_nojson', 'C1_direct'))}), so it was dropped`],
  ['2', 'One shared sentence: the evidence is the settlement source, even if the rules name another publisher',
    '6 of C2\'s 7 abstentions said the NWS report "does not mention The Weather Company"',
    `C2 <b>${ci(vs(d2, 'loop1', 'C2_cot'))}</b> (${fb(vs(d2, 'loop1', 'C2_cot'))}), abstentions 7 → 0; C1 ${ci(vs(d2, 'loop1_nojson', 'C1_direct'))}; but C4 ${ci(vs(d2, 'loop1_nojson', 'C4_spec_code'))} (${fb(vs(d2, 'loop1_nojson', 'C4_spec_code'))})`],
  ['3a', 'C4\'s value must be a number in its own quote, else one retry (no prompt change)',
    'C4\'s 3 new errors returned 4.1 and 4.7 while quoting "…: 3.7"',
    `C4 ${ci(vs(d3a, 'loop2', 'C4_spec_code'))} (${fb(vs(d3a, 'loop2', 'C4_spec_code'))}); exposed 3 answers right by luck, with made-up quotes`],
  ['3b', 'The quote must also be in the evidence; the spec prompt asks for the quantity "without the condition or the threshold"',
    `root cause: the spec's quantity text goes to the extractor, and ${leak2} of 162 now named the threshold (loop 1: ${leak1})`,
    `C4 ${pct(ov(d3b, 'C4_spec_code').acc)}, but for the wrong reason: ${leak3b} of 162 quantities still named it`],
  ['3c', 'Code masks the spec\'s bounds in the quantity before the extractor sees it',
    'the instruction did not hold; our plan says the extractor sees "not thresholds"',
    `C4 ${pct(ov(d3c, 'C4_spec_code').acc)} on the <i>first</i> attempt (${pct(ov(d3c, 'C4_spec_code').acc_first)}), ${pct(ov(d3c, 'C4_spec_code').retried)} retried; the checks become insurance`],
];

// ---- two reports on test ----
need(tb, 'the two-report test run (STEP=test_both)');
const tbOr = need(tb.L3_oracle, 'test two-report oracle'), tbBias = need(tb.L3_direct_bias, 'test two-report bias');
const tbPrelim = need(c4(tb).wrong_value_from['preliminary report'], 'test two-report preliminary values');
const tbC1 = fs.readFileSync(path.join(ROOT, 'runs', 'test', MODEL, 'report_both', 'C1_direct.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const tbC1Nyc = tbC1.filter(r => r.series === NYC && !r.correct).length;
const tbC2WeatherCo = 8; // docs/lab_notebook.md (test, two reports): C2 abstentions asking for a Weather Company value

const FIG = fs.readFileSync(path.join(__dirname, 'm3_fig_loops.svg'), 'utf8').replace(/^[\s\S]*?(<svg)/, '$1');
const stationDays = D.station_days - D.missing_reports;

const html = `<!doctype html><html><head><meta charset="utf-8"><title>Milestone 3 Progress Report</title><style>
@page { size: Letter; margin: 0.5in 0.6in; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 9pt; line-height: 1.22; color: #000; margin: 0; }
h1 { font-size: 14pt; margin: 0 0 2px; }
.sub { margin: 0 0 1px; }
h2 { font-size: 10.5pt; margin: 7px 0 2px; break-after: avoid; }
p { margin: 0 0 4px; }
ul, ol { margin: 0 0 4px; padding-left: 16px; }
li { margin: 0 0 1.5px; }
table { border-collapse: collapse; width: 100%; font-size: 8pt; margin: 3px 0 2px; break-inside: avoid; }
th, td { border: 1px solid #999; padding: 1px 3.5px; vertical-align: top; }
th { background: #e8e8e8; text-align: left; }
tr.top td { border-top: 2px solid #555; }
.r { text-align: right; white-space: nowrap; }
.nw { white-space: nowrap; }
.g { color: #555; }
.cap { font-size: 8pt; margin: 0 0 5px; }
figure { margin: 2px 0 0; break-inside: avoid; }
figure svg { width: 94%; height: auto; display: block; margin: 0 auto; }
figure svg text { font-family: Arial, Helvetica, sans-serif !important; }
</style></head><body>

<h1>Milestone 3: Progress Report</h1>
<p class="sub"><b>When Does Executing Contract Rules Help? LLM Resolution of Real Kalshi Markets</b></p>
<p class="sub">Team: Abhinav Sivakumar (as21153), Devansh Vikram (dv2482), Pranjal Mishra (pm4084)</p>
<p class="sub" style="margin-bottom:5px">Code: https://github.com/pmxlr8/kalshi-rules (branch <code>m3-loops</code>). Every number below is read from the result files; <code>docs/lab_notebook.md</code> records each change, why we made it and what it did.</p>

<h2>Response to the Milestone 2 feedback</h2>
<p>We got two main comments: focus on when and why structured execution helps rather than on showing that C4 wins, and stop relying on artificial edited contracts. We now evaluate only on real settled Kalshi markets, with official evidence for the settled value and Kalshi's outcome as the label, and break results down by model and item properties (distance to the threshold, a flipping distractor in the evidence, one or two bounds), tracing each error to a pipeline step. Since our first draft we have run the planned Llama 3.1 8B locally, improved the pipeline in three evaluate-and-fix loops on dev, and run the frozen pipeline once on the ${tC4.n} test items.</p>

<h2>1. System implemented so far</h2>
<p><b>Data.</b> ${D.markets.toLocaleString('en-US')} settled markets from ${D.series} series through Kalshi's public API (closed ${D.first_close} to ${D.last_close}). Applying each market's structured threshold to its final value gives back Kalshi's outcome on ${D.gold_agree_numeric.toLocaleString('en-US')} of the ${D.numeric_value.toLocaleString('en-US')} markets with a numeric value, so labels are exact without hand annotation. <b>Evidence.</b> For weather, the NWS daily climate report for the station the rules name (the rules cite The Weather Company; the NWS value matches Kalshi's on ${stationDays - D.value_mismatch} of ${stationDays} station-days). The report also lists the record, normal, departure, last year's value and the other daily extreme; on ${Math.round(100 * D.weather_dflip_share)}% of weather items one of these would flip the answer. A harder version gives both the preliminary and the final report. Finance and economics evidence is one line with the official value. <b>Study set.</b> ${D.study} markets from ${D.events} events (${D.by_domain.weather} weather, ${D.by_domain.fin} finance, ${D.by_domain.econ} economics), split by event into dev (${D.by_split.dev} items, ${D.events_by_split.dev} events) and test (${D.by_split.test} items, ${D.events_by_split.test} events). Prompts change only on dev; test was run once, after the freeze.</p>
<p><b>Methods</b> (same model, evidence, system prompt and temperature 0). B0 always NO; B1 the contract without evidence; C1 direct answer; C2 chain of thought; <b>C4 spec + code</b>: (1) the LLM turns the rules alone into a JSON spec (quantity, comparator, threshold or bounds); (2) the LLM extracts the value with a quote of at most 10 words, seeing the quantity with the spec's bounds masked; (3) Python applies the spec. Code checks every answer: unusable JSON gets one retry in <i>every</i> method, and C4's value must be in its quote and the quote in the evidence. O1 and O2 are C4 with the gold spec or the gold value, to locate errors. C3 (the spec applied in prose) is implemented but has only run on a 12-item pilot. <b>Models.</b> Llama 3.1 8B, the small model of our plan, now runs locally through Ollama (4-bit, 8k context), so Groq's free-tier limits, which stopped our first runs, no longer apply. The first draft's dev runs on ALLaM 2 7B, Qwen 3.8 27B (reasoning off) and gpt-oss 20B (Groq, draft pipeline) are kept for comparison.</p>
<p><b>Scoring and evaluation.</b> Strict scoring needs the exact output format; tolerant scoring re-reads the saved outputs with format repairs only, so the gap is pure format failure. On Llama the gap is 0 after loop 1, so strict is our main score. <code>src/loop_eval.py</code> evaluates every run at three levels: <b>L1 components</b> (spec against the gold spec, value against the gold value, quote found in the evidence, retries, answers cut off); <b>L2 end to end</b> (strict and balanced accuracy beside B0, paired differences with a bootstrap over events, between methods and against the same method in earlier loops); <b>L3 behaviour</b> (accuracy by item type, error direction, where a wrong value came from, oracle swaps). All calls are cached, outputs record the pipeline version and prompt hash, and 15 unit tests cover the plumbing.</p>

<h2>2. Baseline results</h2>
<p><b>B0, always NO</b>, gets ${pct(b0dev)} on dev and ${pct(B0(t))} on test (${pct(b0devW)} on dev weather, where few markets resolve YES); balanced accuracy does not reward it. <b>B1, no evidence</b>, is at B0: Qwen 27B ${pct(qB1.acc)} on ${qB1.n} dev items and Llama 8B ${pct(tB1.acc)} on test, balanced accuracy ${qB1.bal_acc.toFixed(2)} and ${tB1.bal_acc.toFixed(2)}. The models do not know these outcomes, so the task measures reading the rules and the evidence. <b>C1, direct answer</b>, is our main baseline: on dev ${pct(aC1.acc)} with ALLaM 7B (only ${num(aC1.acc - b0dev)} points above B0), 100% with Qwen 27B, ${pct(gpt.overall.C1_direct.acc)} with gpt-oss 20B on two reports, and ${pct(ov(d0, 'C1_direct').acc)} with Llama 8B; ${pct(tC1.acc)} on test (balanced ${tC1.bal_acc.toFixed(3)}).</p>

<h2>3. Current results</h2>
<table><tr><th>Model</th><th>Pipeline</th><th>Evidence</th><th>Split</th><th>Items</th><th>B0</th><th>C1</th><th>C2</th><th>C4</th><th>C4 − C1 [95% CI]</th><th>C4 − C2 [95% CI]</th></tr>
${t1html}
</table>
<p class="cap">Table 1. Strict accuracy, %. B0 always answers NO on the same items. A grey number is the items run, for Groq runs the free tier cut short; differences are in points, paired on shared items, with a bootstrap over events (bold: the interval excludes 0). ALLaM's tolerant C4 is ${pct(aC4.acc_tol)} (C4 − C1 ${ci(aPairTol)}); Llama's tolerant scores equal its strict ones.</p>
<figure>${FIG}</figure>
<p class="cap">Figure 1. A: dev accuracy after each loop (Table 2). B: the frozen pipeline once on test, by item type (as the first draft's Figure 1B did for ALLaM 7B); grey tick = always NO on the same items; right: C4 − C1 in points.</p>
<p><b>On held-out test events the frozen pipeline ranks C4 &gt; C2 &gt; C1, and every paired gap excludes 0</b>: C4 − C1 ${ci(t41)}, C4 − C2 ${ci(t42)}, C2 − C1 ${ci(t21)}. C4 makes no error on ${tC4.n} items. <b>When does structure help?</b> As in the first draft, where the direct answer is weak, and on the same item types: weather (C4 − C1 ${gain(tSl('domain', 'weather'))} on test), items near the threshold (${gain(tSl('near', 'True'))} against ${gain(tSl('near', 'False'))} far) and two-bound ranges (${gain(tSl('shape', 'between (2 bounds)'))} against ${gain(tSl('shape', 'one-sided'))} one-sided). On one-line finance and economics evidence C1 is already at ${pct(tSl('domain', 'econ').C1_direct)} to ${pct(tSl('domain', 'fin').C1_direct)}, and Qwen 27B leaves nothing to improve. Unlike ALLaM (C1 ${pct(aSl('distractor_flip', true).C1_direct)} with a flipping distractor against ${pct(aSl('distractor_flip', false).C1_direct)} without), Llama's direct answer is barely affected by distractors (${pct(tSl('distractor_flip', 'True').C1_direct)} against ${pct(tSl('distractor_flip', 'False').C1_direct)}). The draft's strict reversal (ALLaM: C4 ${sgn(aC4.acc - aC1.acc)} points against C1) does not occur on Llama, whose pipeline now handles the format itself; whether it also disappears for ALLaM is plan item 1. The cost is tokens: C4 uses ${Math.round(tC4.tokens)} per item over two calls, C2 ${Math.round(tC2.tokens)}, C1 ${Math.round(tC1.tokens)}.</p>

<h2>4. Experiments and comparisons completed</h2>
<p><b>Since the first draft</b> (Llama 3.1 8B): three evaluate-and-fix loops on dev, six pipeline versions with B1, C1, C2 and C4 (Table 2); JSON mode on and off; the oracle swaps O1 and O2 on dev weather with two reports; the frozen pipeline once on test (${tC4.n} items: B1, C1, C2, C4) and on test weather with two reports (300 items: C1, C2, C4, O1, O2). <b>From the first draft</b> (Groq, draft pipeline): B1 and C1 on ALLaM 7B and Qwen 27B, C4 on ALLaM (all dev) and Qwen (25 items), C2 on part of dev, gpt-oss 20B on dev weather with two reports, and two spec formats on a 12-item pilot.</p>

<h2>5. What worked</h2>
<ul>
<li><b>Executing the spec.</b> Llama never got the rule wrong: C4's specs decide correctly on the gold value for ${pct(c4(d3c).spec_decides)} of dev and ${pct(c4(t).spec_decides)} of test items. On two reports the gold value (O2) fixes ${b2or['fixed by gold value only (finding the value)'] + b2or['fixed by either']} of C4's ${b2or.c4_wrong} dev errors and the gold spec (O1) ${b2or['fixed by gold spec only (reading the rule)']}: every C4 error Llama has made is in <i>finding the value</i>, never in reading or applying the rule.</li>
<li><b>Handling the format inside the pipeline</b>, as the first draft planned (P1): with short quotes and one checked retry, Llama makes no format failure after loop 1, so strict scoring is the result, not tolerant.</li>
<li><b>Grounding checks in code</b> (the value must be in its quote, the quote in the evidence) and masking the spec's bounds before extraction: C4 on dev went from ${pct(ov(d2, 'C4_spec_code').acc)} to ${pct(ov(d3c, 'C4_spec_code').acc)}, right on the first attempt; on test the check fired on ${pct(tC4.retried)} of items and fixed ${c4Fixed} verdict.</li>
<li><b>The three-level evaluation.</b> L1 found a leak that accuracy could not show: the spec was right, but its quantity text carried the threshold to the extractor (Section 7).</li>
<li><b>Real markets</b> give exact labels and hard cases: ${D.dev_near} of 162 dev items are near the threshold and ${D.dev_dflip} have a flipping distractor.</li>
</ul>

<h2>6. What failed</h2>
<ul>
<li><b>JSON mode</b> turned 3 correct C1 answers into YES (${ci(vs(d1, 'loop1_nojson', 'C1_direct'))}), so we dropped it. <b>Prompt instructions across steps:</b> the loop-2 source note changed how the spec writer phrased the quantity and cost C4 ${sgn(ov(d2, 'C4_spec_code').acc - ov(d1n, 'C4_spec_code').acc)} points on dev; telling it to leave the threshold out did not work (${leak3b} of 162 still named it), only code did.</li>
<li><b>C1's YES bias</b> is untouched: on test C1 is ${pct(nycAcc1)} on NYC low temperature. No loop targeted direct answers.</li>
<li><b>From the first draft:</b> strict C4 on ALLaM 7B was below C1 (${pct(aC4.acc)} against ${pct(aC1.acc)}); ALLaM's direct answer was below B0 on weather (${pct(aSl('domain', 'weather').C1_direct)} against ${pct(b0devW)}); with two reports ALLaM looped near its 4,096-token context. We could not re-run the Groq models on the new pipeline (no Groq key where the loops ran).</li>
<li><b>Ceiling.</b> With one clean report, C4 is at 100% on dev and test, so these items can no longer measure improvements to C4.</li>
</ul>

<h2>7. Failure analysis and likely causes</h2>
<p><b>Direct answers apply the rule wrongly, mostly toward YES</b> (Llama 8B, test). C1's ${tBias.C1_direct.errors} errors include ${tBias.C1_direct.yes_on_no} YES on a NO market, and ${nycWrong1} are on NYC low temperature (${pct(nycAcc1)} there, ${pct(restAcc1)} elsewhere). C1 scores ${pct(tSl('shape', 'between (2 bounds)').C1_direct)} on two-bound ranges against ${pct(tSl('shape', 'one-sided').C1_direct)} on one-sided rules, and in ${nMultiYes} of ${nRange} range events it says YES to more than one bucket, which cannot all be true. C2's reasoning shows the cause: all ${c2WrongVerdicts} of its wrong verdicts state the right value and then compare it wrongly ("49°F, which is less than 46°F"; "54°F … within the range of 59-60°F"); its other ${tBias.C2_cot.abstain_or_invalid} errors are abstentions after misreading the rule (3 economics items ask for the previous month's number). This matches ALLaM in the first draft (${aErr.all.yes_on_no} of its ${aErr.all.c1_errors} C1 errors were YES on NO), so the YES bias is not specific to one model. That comparison is the step C4 hands to Python; why NYC low in particular is still open.</p>
<p><b>C4's value step</b> (Llama, dev, loops 2 and 3). After the source note C4 returned values that contradict their own quote (4.1 and 4.7 next to "…: 3.7"). Cause: the spec writer's quantity text, which the extractor sees, now named the threshold in ${leak2} of 162 specs, and the extractor copied it. On ALLaM (first draft) the strict C4 errors were format, not reasoning: ${aCut} ran out of tokens copying fixed-width report lines, ${aSlip} put both bounds in the threshold field, and only ${aVal} were wrong values (last year's value, the normal, another number); gpt-oss 20B's 3 wrong values were the record high.</p>
<p><b>Two reports</b> (test weather, ${ov(tb, 'C4_spec_code').n} items) separate the methods more than one report: C4 − C1 ${ci(pair(tb, 'C4_spec_code', 'C1_direct'))}, C4 − C2 ${ci(pair(tb, 'C4_spec_code', 'C2_cot'))}. Every C4 spec is exact, but on all ${tbPrelim} items where the reports differ the extractor took the <i>preliminary</i> value (its quote is in the evidence, so the checks cannot catch it); ${tbOr.c4_wrong} of them flip the verdict, and the gold value (O2) fixes ${tbOr['fixed by gold value only (finding the value)'] + tbOr['fixed by either']} while the gold spec (O1) fixes ${tbOr['fixed by gold spec only (reading the rule)']}, as on dev. C1's ${tbBias.C1_direct.errors} errors are all YES on a NO market (${tbC1Nyc} on NYC low); C2 abstains ${tbBias.C2_cot.abstain_or_invalid} times, ${tbC2WeatherCo} asking for The Weather Company's value although the source note fixed that on one report. Real revisions are rare: the reports differ on ${D.revisions.dev.differs} of ${D.revisions.dev.n} dev and ${D.revisions.test.differs} of ${D.revisions.test.n} test weather items.</p>

<h2>8. Changes attempted and their effects</h2>
<p><b>Before the loops</b> (first draft): one "threshold" field for one-sided specs (pilot C4 ${PILOT.C4_spec_code.correct} → ${PILOT.C4_v2_same_items.correct} of 12, all 8 errors were format); a forced YES or NO for B1 (it abstained on ${PILOT.B1_no_evidence.abstain} of 12); a 320-token output floor for ALLaM, which wrote text before its JSON; and a report-parser fix (dev items with a flipping distractor 15 → ${D.dev_dflip}). <b>The loops</b> (Llama 8B, dev; each loop changes one thing and is judged against the previous one):</p>
<table><tr><th>Loop</th><th>Change (pipeline version)</th><th>Why (the evidence from the previous loop)</th><th>Effect on dev (paired, points [95% CI])</th></tr>
${loopRows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('\n')}
</table>
<p class="cap">Table 2. 3b changed two things, both aimed at the same leak. C1 and C2 do not change in loop 3 (their prompts are untouched). The pipeline was frozen at 3c (prompt hash 58c7e9fe1a30) before the test split was run.</p>

<h2>9. Remaining gaps relative to our success criteria</h2>
<ul>
<li><b>Main comparison</b> (it replaced Milestone 2's C4 − C2 on edited contracts): C4 − C1 and C4 − C2 by model and item type on test under strict scoring. Done for one model: on Llama 8B both gaps exclude 0. ALLaM 7B, Qwen 27B and gpt-oss 20B have not run on the frozen pipeline or on test, so the "by model" half is open.</li>
<li><b>Ceiling.</b> With one official report C4 is at 100%. Two reports already separate C4 from C2 (${ci(pair(tb, 'C4_spec_code', 'C2_cot'))}), but only for weather; finance and economics need real release text.</li>
<li><b>Fair compute.</b> No answer reached its cap (C2: at most ${c2MaxOut} of 400 output tokens; C4: 320 per call), but the caps are not equal, and the compute-matched C2-SC has not run.</li>
<li><b>Locating errors.</b> Spec and value are checked against exact gold on every item; O1 and O2 ran only on weather with two reports; C3 and B2 have not run; evidence citations of C1 and C2 are not scored. <b>Uncertainty (H3)</b> is not implemented. <b>Scale:</b> the largest model on the frozen pipeline is 8B (planned: 70B); no KalshiBench comparison, since we dropped web search evidence.</li>
</ul>

<h2>10. Prioritized plan for the final two weeks (if we fall behind, we cut from the bottom)</h2>
<ol>
<li><b>P1, Nov 20 to 24 (Devansh): the "by model" half.</b> The frozen pipeline on ALLaM 7B, Qwen 27B and gpt-oss 20B (paid Groq tier), dev and then test once, plus B2: does handling the format in the pipeline remove ALLaM's strict-C4 collapse?</li>
<li><b>P1, Nov 20 to 25 (Devansh): harder evidence.</b> Real release text for finance and economics (BLS CPI release, AAA gas price page), so finding the value is tested beyond weather and C4 is off the ceiling; dev, freeze, test once.</li>
<li><b>P1, Nov 22 to 26 (Pranjal): explain the result.</b> The event-clustered regression of when C4 helps (item type × model); C3, the spec applied in prose, to test whether the gain comes from executing the comparison (C2's errors say it should); C2-SC at matched tokens; a router picked on dev and scored on test, using only features known before answering.</li>
<li><b>P2, Nov 24 to 27 (Abhinav): the two-report error.</b> The spec names which release settles the market and the extractor quotes from that report; a loop on dev, then the two-report test once more.</li>
<li><b>P3, if time (Abhinav, Pranjal):</b> a larger model (gpt-oss 120B or Llama 3.1 70B) and spec agreement (H3) on a dev subset; if they do not fit, the final report says they were dropped.</li>
<li><b>Nov 28 to Dec 3 (all):</b> hand-label 30 errors per method by stage and cause, then the demo and the final report.</li>
</ol>
</body></html>`;

const outHtml = path.join(__dirname, 'm3_report_final.html');
const outPdf = path.join(__dirname, 'Milestone3_Report.pdf');
fs.writeFileSync(outHtml, html);
execFileSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${outPdf}`, pathToFileURL(outHtml).href],
  { stdio: 'ignore' });
console.log('wrote', outPdf);
