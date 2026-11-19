// Milestone 3 report, final version: Pranjal's updated report (docs/make_m3_pdf.js -> Milestone3_Progress_Report.pdf;
// same sections, wording and Groq results) updated with the evaluation loops and the frozen test runs on Llama 3.1 8B.
// HTML -> PDF (Chrome headless). Every number is read from results/loops/<loop>/<model>/<evidence>_<split>/summary.json
// (src/loop_eval.py), the committed run records (runs/...), or, for the Groq runs on the draft pipeline,
// results/m3/numbers.json and results/m3/b0.json. A missing number stops the build. Counts that were read by hand
// are constants below, each pointing to where it is recorded. Run from the repo root:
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
const readJSONL = p => fs.readFileSync(path.join(ROOT, p), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const S = (tag, ev, split) => readJSON(path.join('results', 'loops', tag, MODEL, `${ev}_${split}`, 'summary.json'));
const ov = (s, m) => need(s.L2_overall.find(r => r.method === m), `${s.tag} ${s.evidence} ${m}`);
const pair = (s, a, b) => need(s.L2_pairs.find(q => q.compare === `${a} - ${b}` && q.scoring === 'strict'), `${s.tag} ${a}-${b}`);
const vs = (s, base, m) => need((s.L2_vs_baseline || []).find(r => r.baseline === base && r.method === m), `${s.tag} vs ${base} ${m}`);
const pct = x => (100 * need(x, 'pct')).toFixed(1) + '%';
const num = x => (100 * need(x, 'num')).toFixed(1);
const sgn = x => (x < 0 ? '−' : x > 0 ? '+' : '') + Math.abs(100 * x).toFixed(1);
const noDiff = p => p.diff === 0 && p.ci_low === 0 && p.ci_high === 0;
const ci = p => noDiff(p) ? '0.0, no item differs' : `${sgn(p.diff)} [${sgn(p.ci_low).replace('+', '')}, ${sgn(p.ci_high).replace('+', '')}]`;
const fb = r => `${r.fixed} fixed / ${r.broken} broken`;
const sig = p => p.ci_low > 0 || p.ci_high < 0;
const gain = (r, a = 'C4_spec_code', b = 'C1_direct') => sgn(r[a] - r[b]);

// ---- Groq runs on the draft pipeline (results/m3/numbers.json, rebuilt by src/m3_numbers.py) ----
const NUM = readJSON('results/m3/numbers.json'), B0J = readJSON('results/m3/b0.json');
const D = NUM.data, PILOT = NUM.pilot, HAND = need(NUM.hand, 'hand labels'), NB1 = need(NUM.b1, 'B1 detail');
const dr = k => need(NUM.results[k], 'draft ' + k);
const allam = dr('ALLaM 7B | report'), qwen = dr('Qwen 27B | report');
const gpt1 = dr('gpt-oss 20B | report'), gpt2 = dr('gpt-oss 20B | report_both');
const dpair = (r, c) => need(r.pairs.find(q => q.compare === c && q.scoring === 'strict'), 'draft pair ' + c);
const dpairTol = (r, c) => need(r.pairs.find(q => q.compare === c && q.scoring === 'tolerant'), 'draft pair ' + c);
const aErr = need(NUM.errors['ALLaM 7B | report'], 'ALLaM errors'), gErr = need(NUM.errors['gpt-oss 20B | report'], 'gpt-oss errors');
const rep = need(HAND.c4_allam_repairs, 'C4 audit'), hl = need(HAND.c1_allam_weather, 'C1 hand labels');
const hlWrongValue = hl.labels['wrong value: rule bound'] + hl.labels['wrong value: in neither'] + hl.labels['wrong value: report distractor'];
const aSl = (k, v) => need(allam.slices[k].find(r => r[k] === v), `ALLaM slice ${k}`);
const b0dev = B0J.dev.all.acc, b0devW = B0J.dev.weather.acc;
const aC1 = allam.overall.C1_direct, aC3 = allam.overall.C3_spec_prose, aC4 = allam.overall.C4_spec_code;
const aO1 = allam.overall.O1_C4_gold_spec, aO2 = allam.overall.O2_C4_gold_value;
const qB1 = qwen.overall.B1_no_evidence;
const gptRuns = readJSONL('runs/openai_gpt-oss-20b/report/C1_direct.jsonl');
const b0gpt1 = gptRuns.filter(r => r.gold === 'NO').length / gptRuns.length;
const gFrom = k => (gpt1.c4_value_from.find(r => r.value_from === k) || {}).n || 0;

// ---- the loops and the test runs (Llama 3.1 8B, local) ----
const d0 = S('loop0', 'report', 'dev'), d1 = S('loop1', 'report', 'dev'), d2 = S('loop2', 'report', 'dev');
const d3a = S('loop3', 'report', 'dev'), d3b = S('loop3b', 'report', 'dev'), d3c = S('loop3c', 'report', 'dev');
const d1n = S('loop1_nojson', 'report', 'dev');
const b2d = S('loop3c', 'report_both', 'dev');
const t = S('test', 'report', 'test'), tb = S('test', 'report_both', 'test');
const c4 = s => s.L1_components.C4_spec_code;
const B0 = s => ov(s, 'C1_direct').b0;
const tok = s => Math.round(ov(s, 'C4_spec_code').tokens);
const tC1 = ov(t, 'C1_direct'), tC2 = ov(t, 'C2_cot'), tC4 = ov(t, 'C4_spec_code'), tB1 = ov(t, 'B1_no_evidence');
const t41 = pair(t, 'C4_spec_code', 'C1_direct'), t42 = pair(t, 'C4_spec_code', 'C2_cot'), t21 = pair(t, 'C2_cot', 'C1_direct');
const tb41 = pair(tb, 'C4_spec_code', 'C1_direct'), tb42 = pair(tb, 'C4_spec_code', 'C2_cot');
const tBias = need(t.L3_direct_bias, 'test bias'), tbBias = need(tb.L3_direct_bias, 'test two-report bias');
const tSl = (k, v) => need(t.L3_slices[k].find(r => String(r[k]) === v), `test slice ${k} ${v}`);
const tbOr = need(tb.L3_oracle, 'test two-report oracle');
const tbPrelim = need(c4(tb).wrong_value_from['preliminary report'], 'test two-report preliminary values');
const leak1 = 0, leak2 = 11, leak3b = 12; // docs/lab_notebook.md (loop 3): spec quantities naming a bound
const tbC2Ab = { final: 6, dated: 3, weatherCo: 2 }; // docs/lab_notebook.md (test, two reports): all 11 read by hand

// test error anatomy, counted from the run records; C2's wrong comparisons were read by hand (notebook, test entry)
const tr1 = readJSONL(`runs/test/${MODEL}/report/C1_direct.jsonl`), tr2 = readJSONL(`runs/test/${MODEL}/report/C2_cot.jsonl`);
const tbr1 = readJSONL(`runs/test/${MODEL}/report_both/C1_direct.jsonl`);
const NYC = 'KXLOWTNYC';
const accWhere = (rs, f) => { const g = rs.filter(f); return g.filter(r => r.correct).length / g.length; };
const nycWrong1 = tr1.filter(r => r.series === NYC && !r.correct).length, tbNyc1 = tbr1.filter(r => r.series === NYC && !r.correct).length;
const nycAcc1 = accWhere(tr1, r => r.series === NYC), restAcc1 = accWhere(tr1, r => r.series !== NYC);
const rangeEvents = {};
tr1.filter(r => r.strike_type === 'between').forEach(r => { rangeEvents[r.event] = (rangeEvents[r.event] || 0) + (r.verdict === 'YES' ? 1 : 0); });
const nRange = Object.keys(rangeEvents).length, nMultiYes = Object.values(rangeEvents).filter(k => k > 1).length;
const c2WrongVerdicts = tr2.filter(r => !r.correct && (r.verdict === 'YES' || r.verdict === 'NO')).length;
const c2MaxOut = Math.max(...tr2.map(r => r.out_tok));
const c4Fixed = Math.round((tC4.acc - tC4.acc_first) * tC4.n);

// ---- Table 1: every model and run, strict scoring ----
const loopSrc = s => ({ n: ov(s, 'C1_direct').n, b0: B0(s),
  acc: m => { const r = s.L2_overall.find(q => q.method === m); return r ? { acc: r.acc, n: r.n } : null; },
  pair: (a, b) => s.L2_pairs.find(q => q.compare === `${a} - ${b}` && q.scoring === 'strict') });
const draftSrc = (r, b0) => ({ n: r.overall.C1_direct.n, b0,
  acc: m => (r.overall[m] ? { acc: r.overall[m].acc, n: r.overall[m].n } : null),
  pair: (a, b) => r.pairs.find(q => q.compare === `${a} - ${b}` && q.scoring === 'strict') });
const accCell = (src, m) => { const r = src.acc(m); if (!r) return '<td class="r">–</td>';
  return `<td class="r">${num(r.acc)}${r.n < src.n ? ` <span class="g">(${r.n})</span>` : ''}</td>`; };
const pairCell = (src, a, b) => { const p = src.pair(a, b); if (!p) return '<td class="r">–</td>';
  const txt = ci(p) + (p.n < src.n ? ` <span class="g">(${p.n})</span>` : ''); return `<td class="r">${sig(p) ? '<b>' + txt + '</b>' : txt}</td>`; };
const T1 = [
  ['ALLaM 2 7B', 'draft, Groq', '1 report', 'dev', draftSrc(allam, b0dev)],
  ['Qwen 3.8 27B', 'draft, Groq', '1 report', 'dev', draftSrc(qwen, b0dev)],
  ['gpt-oss 20B', 'draft, Groq', '1 report', 'dev', draftSrc(gpt1, b0gpt1)],
  ['', 'draft, Groq', '2 reports', 'dev weather', draftSrc(gpt2, b0devW)],
  ['Llama 3.1 8B', 'draft (loop 0)', '1 report', 'dev', loopSrc(d0)],
  ['', 'frozen (v3c)', '1 report', 'dev', loopSrc(d3c)],
  ['', 'frozen (v3c)', '1 report', '<b>test, once</b>', loopSrc(t)],
  ['', 'frozen (v3c)', '2 reports', 'dev weather', loopSrc(b2d)],
  ['', 'frozen (v3c)', '2 reports', '<b>test weather, once</b>', loopSrc(tb)],
];
const t1html = T1.map(([mdl, pipe, ev, split, src], i) => `<tr${i === 4 ? ' class="top"' : ''}><td class="nw">${mdl}</td><td class="nw">${pipe}</td><td class="nw">${ev}</td><td class="nw">${split}</td>`
  + `<td class="r">${src.n}</td><td class="r">${num(src.b0)}</td>${accCell(src, 'C1_direct')}${accCell(src, 'C2_cot')}${accCell(src, 'C4_spec_code')}`
  + `${pairCell(src, 'C4_spec_code', 'C1_direct')}${pairCell(src, 'C4_spec_code', 'C2_cot')}</tr>`).join('\n');

// ---- Table 2: the loops ----
const loopRows = [
  ['0', 'The draft\'s prompts, regenerated on Llama 3.1 8B', 'baseline',
    `C1 ${pct(ov(d0, 'C1_direct').acc)}, C2 ${pct(ov(d0, 'C2_cot').acc)}, C4 ${pct(ov(d0, 'C4_spec_code').acc)}; only ${pct(c4(d0).quote_found)} of C4's "word for word" quotes are really in the report`],
  ['1', 'Quote at most 10 words; one schema-checked retry for <i>every</i> method; JSON mode on and off',
    `ALLaM's audit: ${rep.json_cut} of ${rep.strict_errors} strict C4 errors were cut off copying a whole report line, ${rep.spec_slip} wrote a range's bounds as a list`,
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

const FIG = fs.readFileSync(path.join(__dirname, 'm3_fig_loops.svg'), 'utf8').replace(/^[\s\S]*?(<svg)/, '$1');
const withReport = D.station_date_measure_values - D.missing_reports;

const html = `<!doctype html><html><head><meta charset="utf-8"><title>Milestone 3 Progress Report</title><style>
@page { size: Letter; margin: 0.5in 0.6in; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 9pt; line-height: 1.22; color: #000; margin: 0; }
h1 { font-size: 14pt; margin: 0 0 2px; }
.sub { margin: 0 0 1px; }
h2 { font-size: 10.5pt; margin: 6px 0 2px; break-after: avoid; }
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
.cap { font-size: 8pt; margin: 0 0 4px; }
figure { margin: 2px 0 0; break-inside: avoid; }
figure svg { width: 94%; height: auto; display: block; margin: 0 auto; }
figure svg text { font-family: Arial, Helvetica, sans-serif !important; }
</style></head><body>

<h1>Milestone 3: Progress Report</h1>
<p class="sub"><b>When Does Executing Contract Rules Help? LLM Resolution of Real Kalshi Markets</b></p>
<p class="sub">Team: Abhinav Sivakumar (as21153), Devansh Vikram (dv2482), Pranjal Mishra (pm4084)</p>
<p class="sub" style="margin-bottom:5px">Code: https://github.com/pmxlr8/kalshi-rules (branch <code>m3-loops</code>). The repository has every per-item output, the model-call caches, Parquet data and pinned package versions, so every number below rebuilds without model calls; <code>docs/lab_notebook.md</code> records each change, why we made it and what it did.</p>

<h2>Response to the Milestone 2 feedback</h2>
<p>We were asked to focus on when and why structured execution helps, not on showing that C4 wins, and we were told that our edited contracts were artificial. We dropped the edited contracts. We now use only real settled Kalshi markets, with the evidence source that the rules name and Kalshi's outcome as the label. We break results down by model and by item properties (distance to the threshold, a number in the evidence that would flip the answer, one or two bounds), and we use oracle runs and item-level audits to find which pipeline step causes each error. Our answer to "when" so far: with our draft pipeline, strict C4 did not beat the direct answer for any of three Groq models: its extra steps broke on output format (ALLaM) or picked the wrong number (gpt-oss). After three evaluate-and-fix loops that moved format handling and grounding checks into the pipeline, strict C4 beats both the direct answer and chain of thought on held-out test markets with Llama 3.1 8B, mostly where the direct answer has to apply a range or a close comparison.</p>

<h2>1. System implemented so far</h2>
<p><b>Data.</b> We pulled ${D.markets.toLocaleString('en-US')} settled markets from ${D.series} series through Kalshi's public API (closed between ${D.first_close} and ${D.last_close}). Applying each market's structured threshold to its final value gives back Kalshi's outcome on ${D.gold_agree_numeric.toLocaleString('en-US')} of the ${D.numeric_value.toLocaleString('en-US')} markets with a numeric value, so we get labels without hand annotation. <b>Evidence.</b> For weather we use the NWS daily climate report for the station in the rules. The weather markets use ${D.station_date_measure_values} values (one per station, date and daily high or low); we found the report for ${withReport}, and it matches Kalshi's value on ${withReport - D.value_mismatch}. The report also lists the record, the normal, the departure from normal, last year's value and the other daily extreme, so the model has to pick the right number; on ${Math.round(100 * D.weather_dflip_share)}% of weather items one of these would flip the answer. A second version has both the preliminary and the final report. Finance and economics evidence is one line with the official value. <b>Study set.</b> ${D.study} markets from ${D.events} events (${D.by_domain.weather} weather, ${D.by_domain.fin} finance, ${D.by_domain.econ} economics), split by event into dev (${D.by_split.dev} items, ${D.events_by_split.dev} events) and test (${D.by_split.test} items, ${D.events_by_split.test} events). Prompts change only on dev; the test split was run once, after the prompts were frozen.</p>
<p><b>Methods</b> (same model, evidence, system prompt and temperature 0). B0 always answers NO; B1 sees the contract but no evidence; C1 answers directly; C2 uses chain of thought; C3 writes a JSON spec of the rule, extracts the value and applies the spec in text; <b>C4</b> does the same spec and extraction, but Python applies the spec. O1 and O2 are C4 with the gold spec or the gold value, to locate errors. In the frozen pipeline (v3c) the extractor quotes at most 10 words and sees the spec's quantity with its bounds masked, every method's JSON answer gets one schema-checked retry, and C4's value must appear in its quote and the quote in the evidence. <b>Models.</b> Through the Groq API (draft pipeline): ALLaM 2 7B, Qwen 3.8 27B (reasoning off) and gpt-oss 20B (low reasoning). Llama 3.1 8B, the small model of our plan and no longer on Groq, now runs locally through Ollama (4-bit, 8k context); free of daily limits, it carries the loops and the test runs.</p>
<p><b>Scoring and evaluation.</b> Strict scoring requires the exact output format and is our main result, because it is what a deployed system would get. Tolerant scoring estimates performance after deterministic post-processing of common schema and serialization errors (a verdict written as a sentence, a value read from a cut-off extractor reply, a range's two bounds written as a list), with no new calls; a repair can also change an answer that was wrong for other reasons, so the gap is not a pure count of format errors (<code>results/m3/c4_repairs.csv</code> lists every repaired C4 item). On Llama after loop 1 the two scores are equal. <code>src/loop_eval.py</code> evaluates every run at three levels: <b>L1 components</b> (spec against the gold spec, value against the gold value, quote found in the evidence, retries, cut-off answers); <b>L2 end to end</b> (strict and balanced accuracy beside B0; paired differences with a bootstrap over events, between methods and against earlier loops); <b>L3 behaviour</b> (accuracy by item type, error direction, the source of wrong values, oracle swaps). 15 unit tests cover the plumbing.</p>

<h2>2. Baseline results</h2>
<p><b>B0, always NO,</b> gets ${pct(b0dev)} on dev and ${pct(B0(t))} on test (${pct(b0devW)} on dev weather); balanced accuracy does not reward it. <b>B1, no evidence:</b> Qwen 27B was run on ${NB1.n} of 162 dev items before the daily limit; it gets ${pct(qB1.acc)}, but ${pct(NB1.gold_no_share)} of these items resolve NO and it answers NO on ${pct(NB1.pred_no_share)}, so its balanced accuracy is ${qB1.bal_acc.toFixed(2)}. Llama 8B on all ${tB1.n} test items gets ${pct(tB1.acc)} and answers NO on ${pct(1 - tB1.yes_rate)} (balanced ${tB1.bal_acc.toFixed(2)}). This fits the outcome not being inferable from the contract alone, but it cannot rule out that a model knows some outcomes. <b>The direct answer (C1)</b> is our main baseline (Table 1).</p>

<h2>3. Current results</h2>
<table><tr><th>Model</th><th>Pipeline</th><th>Evidence</th><th>Split</th><th>Items</th><th>B0</th><th>C1</th><th>C2</th><th>C4</th><th>C4 − C1 [95% CI]</th><th>C4 − C2 [95% CI]</th></tr>
${t1html}
</table>
<p class="cap">Table 1. Strict accuracy, %. B0 always answers NO on the same items. Grey (n): items run so far, for Groq runs the free tier cut short; gpt-oss with one report ran on the 84 weather dev items and 2 others. Differences in points, paired on shared items, 95% CI from a bootstrap over events (bold: the interval excludes 0). With tolerant scoring ALLaM's C4 is ${pct(aC4.acc_tol)} (C4 − C1 ${ci(dpairTol(allam, 'C4_spec_code - C1_direct'))}); Llama's tolerant scores equal its strict ones.</p>
<figure>${FIG}</figure>
<p class="cap">Figure 1. A: Llama 3.1 8B dev accuracy after each loop (Table 2). B: the frozen pipeline once on test, by item type; grey tick = always NO on the same items; right: C4 − C1 in points.</p>
<p><b>Draft pipeline (Groq): under strict scoring, C4 did not beat the direct answer for any model.</b> For ALLaM 7B, C4 is ${sgn(-dpair(allam, 'C4_spec_code - C1_direct').diff).replace('+', '')} points worse than C1 (${ci(dpair(allam, 'C4_spec_code - C1_direct'))}); for gpt-oss 20B the difference is ${ci(dpair(gpt1, 'C4_spec_code - C1_direct'))} with one report and ${ci(dpair(gpt2, 'C4_spec_code - C1_direct'))} with two; on the ${qwen.shared_c1_c4.n} Qwen 27B items completed, C1 and C4 are both correct on every item, so the run shows no advantage for C4. After format repair, C4 helps the small model (ALLaM ${ci(dpairTol(allam, 'C4_spec_code - C1_direct'))}, tolerant), most on weather, near the threshold and with a flipping distractor. <b>Frozen pipeline (Llama 8B, test, run once): C4 &gt; C2 &gt; C1, and every paired gap excludes 0:</b> C4 − C1 ${ci(t41)}, C4 − C2 ${ci(t42)}, C2 − C1 ${ci(t21)}. C4 makes no error on ${tC4.n} items, and with two reports the gaps widen (C4 − C1 ${ci(tb41)}, C4 − C2 ${ci(tb42)}). <b>When does structure help?</b> Where the direct answer must apply a comparison, on the same item types as ALLaM after repair: weather (C4 − C1 ${gain(tSl('domain', 'weather'))} on test), near the threshold (${gain(tSl('near', 'True'))} against ${gain(tSl('near', 'False'))} far) and two-bound ranges (${gain(tSl('shape', 'between (2 bounds)'))} against ${gain(tSl('shape', 'one-sided'))} one-sided); on one-line finance and economics evidence C1 is already at ${pct(tSl('domain', 'econ').C1_direct)} to ${pct(tSl('domain', 'fin').C1_direct)}. Unlike ALLaM's (${pct(aSl('distractor_flip', true).C1_direct)} with a flipping distractor against ${pct(aSl('distractor_flip', false).C1_direct)} without, tolerant), Llama's direct answer is barely affected by distractors (${pct(tSl('distractor_flip', 'True').C1_direct)} against ${pct(tSl('distractor_flip', 'False').C1_direct)}). The cost is tokens: C4 uses ${Math.round(tC4.tokens)} per item over two calls, C2 ${Math.round(tC2.tokens)}, C1 ${Math.round(tC1.tokens)}.</p>

<h2>4. Experiments and comparisons completed</h2>
<p><b>Groq, draft pipeline:</b> ALLaM 7B: C1, C2, C3, C4, O1 and O2 on all 162 dev items. Qwen 27B: C1 on all dev items, C4 on ${qwen.overall.C4_spec_code.n} (1 item failed on an empty API reply), C2 on ${qwen.overall.C2_cot.n} so far, B1 on ${qB1.n}. gpt-oss 20B: C1 and C4 on the weather dev items with one and with two reports. A 12-item pilot compared two spec formats. We hand-checked all ${hl.n} wrong ALLaM C1 answers on weather and audited all ${rep.strict_errors} strict C4 errors. <b>Llama 3.1 8B, local:</b> three evaluate-and-fix loops on dev, six pipeline versions with B1, C1, C2 and C4 (Table 2); JSON mode on and off; O1 and O2 on dev weather with two reports; the frozen pipeline once on test (${tC4.n} items: B1, C1, C2, C4) and on test weather with two reports (${ov(tb, 'C4_spec_code').n} items: C1, C2, C4, O1, O2).</p>

<h2>5. What worked</h2>
<ul>
<li><b>Real markets:</b> exact labels from Kalshi and many hard cases (${D.dev_near} of 162 dev items within one step of the threshold, ${D.dev_dflip} with a flipping distractor).</li>
<li><b>Oracle runs, item audits and the three-level evaluation:</b> they separate spec meaning, value extraction and output format, the "why" part of our question. L1 also found a leak that accuracy could not show (the spec was right, but its quantity text carried the threshold to the extractor; Section 7).</li>
<li><b>Moving the comparison to code:</b> the comparison is where direct answers fail (Section 7). Llama's specs decide correctly on the gold value for ${pct(c4(d3c).spec_decides)} of dev and ${pct(c4(t).spec_decides)} of test items; every C4 error Llama made is in <i>finding the value</i>.</li>
<li><b>Format handling and grounding inside the pipeline</b> (short quotes, one checked retry, value-in-quote and quote-in-evidence checks, masked bounds): Llama makes no format failure after loop 1, and C4 on dev went from ${pct(ov(d2, 'C4_spec_code').acc)} to ${pct(ov(d3c, 'C4_spec_code').acc)}, right on the first attempt; on test the check fired on ${pct(tC4.retried)} of items and fixed ${c4Fixed} verdict.</li>
</ul>

<h2>6. What failed</h2>
<ul>
<li><b>Strict C4 on ALLaM 7B</b> is worse than the direct answer (${pct(aC4.acc)} against ${pct(aC1.acc)}). C3, which applies the spec in text, is no better (${pct(aC3.acc)}, ${ci(dpair(allam, 'C3_spec_prose - C4_spec_code'))} against C4) and gets only ${pct(aSl('domain', 'weather').C3_spec_prose)} on weather: it gives no answer on ${pct(aC3.no_answer)} of items, all of them items where the extractor returned no usable value.</li>
<li>With both reports (about 3,300 input tokens, close to its 4,096-token limit), ALLaM 7B repeated itself or printed blank lines on 7 of 7 items, so we stopped that run.</li>
<li><b>JSON mode</b> turned 3 correct C1 answers of Llama into YES (${ci(vs(d1, 'loop1_nojson', 'C1_direct'))}), so we dropped it. <b>Instructions across steps:</b> the loop-2 source note changed how the spec writer phrased the quantity and cost C4 ${sgn(ov(d2, 'C4_spec_code').acc - ov(d1n, 'C4_spec_code').acc)} points; telling it to leave the threshold out did not work (${leak3b} of 162 still named it); only code did.</li>
<li><b>Direct answers' YES bias</b> is untouched: on test Llama's C1 is ${pct(nycAcc1)} on NYC low temperature. Groq's free-tier limits stopped the Groq test runs, and we could not re-run the Groq models on the frozen pipeline.</li>
<li><b>Ceiling.</b> With one clean report Llama's C4 is at 100% on dev and test, and Qwen 27B is at or near 100% on dev, so these items can no longer measure improvements.</li>
</ul>

<h2>7. Failure analysis and likely causes</h2>
<p><b>Direct answers fail at the comparison and are biased toward YES.</b> ALLaM 7B: ${aErr.all.c1_errors} of 162 answers are wrong (tolerant), ${aErr.all.yes_on_no} of them YES on a NO market; it answers YES ${pct(aErr.c1_yes_rate)} of the time against a true rate of ${pct(aErr.gold_yes_rate)}. We read all ${hl.n} wrong weather answers: ${hl.labels['verdict only']} give only a verdict, all YES on Chicago (on ${hl.all_yes_days.length} days it said YES to all 6 buckets, though only one can be true); ${hl.labels['right value wrong comparison']} state the right value but compare it wrongly (70 is "not" in "69° to 70°"); ${hlWrongValue} state a wrong value, ${hl.labels['wrong value: rule bound']} of them the number from the rule itself and only ${hl.labels['wrong value: report distractor']} a report distractor. Llama 8B on test shows the same pattern: C1's ${tBias.C1_direct.errors} errors include ${tBias.C1_direct.yes_on_no} YES on NO, ${nycWrong1} are on NYC low temperature (${pct(nycAcc1)} there, ${pct(restAcc1)} elsewhere), it scores ${pct(tSl('shape', 'between (2 bounds)').C1_direct)} on two-bound ranges against ${pct(tSl('shape', 'one-sided').C1_direct)}, and in ${nMultiYes} of ${nRange} range events it says YES to more than one bucket. C2's reasoning shows the cause: all ${c2WrongVerdicts} of its wrong verdicts (read by hand) state the right value and then compare it wrongly ("49°F, which is less than 46°F"); its other ${tBias.C2_cot.abstain_or_invalid} errors are abstentions after misreading the rule.</p>
<p><b>C4's errors were format, then value.</b> ALLaM 7B, strict: all ${rep.strict_errors} errors are on weather. In ${rep.json_cut} the extractor reply was cut off before the JSON closed (the prompt asked for the whole fixed-width report line; the value already written was right in ${rep.json_cut_value_right}); in ${rep.spec_slip} the two bounds of a "between" rule were written as a list in the threshold field; ${rep.both} had both. After the two repairs ${rep.fixed_by_repairs} of ${rep.strict_errors} are right; ${rep.still_wrong} are wrong values. With the gold value (O2) its own spec gives ${pct(aO2.acc_tol)} after repair, so it reads the rule correctly. gpt-oss 20B, one report: all ${gErr.all.c1_errors} C1 errors are abstentions and C4 gets all of them right, but C4 makes ${gpt1.c4_causes[0]['still wrong: value']} errors of its own (${gFrom('no value')} no value, ${gFrom('record')} the record high, next to the observed value in the report): for a strong model the extra extraction step adds errors about as often as it removes them. Llama 8B: after the loop-2 source note, C4 returned values that contradict their own quote (4.1 and 4.7 next to "…: 3.7") because the spec's quantity text, which the extractor sees, named the threshold in ${leak2} of 162 specs; loop 3 fixed it in code.</p>
<p><b>Two reports</b> (Llama, test weather): every C4 spec is exact, but on all ${tbPrelim} items where the reports differ the extractor took the <i>preliminary</i> value (its quote is in the evidence, so the checks cannot catch it); ${tbOr.c4_wrong} flip the verdict, and the gold value (O2) fixes ${tbOr['fixed by gold value only (finding the value)'] + tbOr['fixed by either']} while the gold spec (O1) fixes ${tbOr['fixed by gold spec only (reading the rule)']}. C1's ${tbBias.C1_direct.errors} errors are all YES on a NO market (${tbNyc1} on NYC low); C2 abstains ${tbBias.C2_cot.abstain_or_invalid} times (read by hand: ${tbC2Ab.final} take the final report for a preliminary one, ${tbC2Ab.dated} object to its date, ${tbC2Ab.weatherCo} ask for The Weather Company). Real revisions are rare: the reports differ on ${D.revisions.dev.differs} of ${D.revisions.dev.n} dev and ${D.revisions.test.differs} of ${D.revisions.test.n} test weather items.</p>

<h2>8. Changes attempted and their effects</h2>
<p><b>Draft pipeline:</b> a single "threshold" field for one-sided specs (pilot C4 ${PILOT.C4_spec_code.correct} → ${PILOT.C4_v2_same_items.correct} of 12); a forced YES or NO for B1 (it abstained on ${PILOT.B1_no_evidence.abstain} of 12); a 320-token output limit for ALLaM (strict invalid C1 answers: 8 of 162); a report-parser fix (dev items with a flipping distractor 15 → ${D.dev_dflip}). <b>The loops</b> (Llama 8B, dev; each loop changes one thing and is judged against the previous one):</p>
<table><tr><th>Loop</th><th>Change (pipeline version)</th><th>Why (the evidence from the previous loop)</th><th>Effect on dev (paired, points [95% CI])</th></tr>
${loopRows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('\n')}
</table>
<p class="cap">Table 2. 3b changed two things, both aimed at the same leak. C1 and C2 do not change in loop 3 (their prompts are untouched). The pipeline was frozen at 3c (prompt hash 58c7e9fe1a30) before the test split was run.</p>

<h2>9. Remaining gaps relative to our success criteria</h2>
<p>Our Milestone 2 metric was C4 minus C2 on edited contracts, which we dropped. The new main result is C4 minus C1 and C4 minus C2 under strict scoring, by model and item type, on the test set. It now exists for one model (Llama 8B, frozen pipeline: both gaps exclude 0). The Groq models ran only the draft pipeline and only on dev, so the "by model" part is open, and whether the pipeline fixes remove ALLaM's strict loss is untested. With one official report C4 is at the ceiling; two reports separate C4 from C2, but only for weather, and finance and economics evidence is one line, so it tests reading the rule but not finding the value. No answer reached its output cap (C2: at most ${c2MaxOut} of 400 tokens; C4: 320 per call), but the caps are not equal and C2-SC has not run. We still need C2 and oracle runs for the larger models, C3 on the frozen pipeline, B2 and the spec-agreement measure (H3); our largest model is 27B (planned: 70B).</p>

<h2>10. Plan for the final two weeks (prioritized; if we fall behind, we cut from the bottom)</h2>
<ol>
<li><b>Nov 20 to 25 (Devansh):</b> run the frozen pipeline on all three Groq models on a paid tier, dev and then the test set (504 items) once with C1, C2 and C4; rerun the failed Qwen item, and finish B1 and B2. Add real source text for finance and economics (BLS CPI release, AAA gas prices), so C4 is tested on finding the value beyond weather.</li>
<li><b>Nov 24 to 28 (Pranjal):</b> C2-SC at matched tokens, a logistic regression of when C4 helps (clustered by event), a router chosen on dev and scored on test (same items for every method, ties broken by mean tokens per item), and gpt-oss 120B.</li>
<li><b>Nov 21 to 26 (Abhinav):</b> C3 on the frozen pipeline (does C4's gain come from executing the comparison?), and the two-report error: the spec names which release settles the market; a loop on dev, then the two-report test once more. If time: spec agreement (H3) on a dev subset.</li>
<li><b>Nov 28 to Dec 1 (all):</b> hand-label 30 errors per method and model by stage and cause.</li>
<li><b>Dec 1 to 3 (all):</b> demo and final report.</li>
</ol>
</body></html>`;

const outHtml = path.join(__dirname, 'm3_report_final.html');
const outPdf = path.join(__dirname, 'Milestone3_Report.pdf');
fs.writeFileSync(outHtml, html);
execFileSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${outPdf}`, pathToFileURL(outHtml).href],
  { stdio: 'ignore' });
console.log('wrote', outPdf);
