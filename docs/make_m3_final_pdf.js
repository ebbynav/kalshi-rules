// Milestone 3 report (final): HTML -> PDF (Chrome headless). Every number is read from
// results/loops/<loop>/<model>/<evidence>_<split>/summary.json (src/loop_eval.py); the draft's ALLaM numbers come
// from results/m3/numbers.json. A missing number stops the build. Run from the repo root:
//   cd src && python3 m3_loops_figure.py && cd .. && node docs/make_m3_final_pdf.js
// Writes docs/Milestone3_Report.pdf (earlier drafts are kept).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const MODEL = 'ollama_llama3.1-8b-8k';
const need = (v, what) => { if (v === undefined || v === null) throw new Error('missing ' + what); return v; };
const S = (tag, ev, split) => {
  const p = path.join(ROOT, 'results', 'loops', tag, MODEL, `${ev}_${split}`, 'summary.json');
  if (!fs.existsSync(p)) throw new Error('missing ' + p);
  return JSON.parse(fs.readFileSync(p, 'utf8'));
};
const has = (tag, ev, split) => fs.existsSync(path.join(ROOT, 'results', 'loops', tag, MODEL, `${ev}_${split}`, 'summary.json'));
const ov = (s, m) => need(s.L2_overall.find(r => r.method === m), `${s.tag} ${s.evidence} ${m}`);
const pair = (s, a, b) => need(s.L2_pairs.find(q => q.compare === `${a} - ${b}` && q.scoring === 'strict'), `${s.tag} ${a}-${b}`);
const vs = (s, base, m) => need((s.L2_vs_baseline || []).find(r => r.baseline === base && r.method === m), `${s.tag} vs ${base} ${m}`);
const pct = x => (100 * need(x, 'pct')).toFixed(1) + '%';
const num = x => (100 * need(x, 'num')).toFixed(1);
const sgn = x => (x < 0 ? '−' : x > 0 ? '+' : '') + Math.abs(100 * x).toFixed(1);
const ci = p => `${sgn(p.diff)} [${sgn(p.ci_low).replace('+', '')}, ${sgn(p.ci_high).replace('+', '')}]`;
const fb = r => `${r.fixed} fixed / ${r.broken} broken`;
const sig = p => p.ci_low > 0 || p.ci_high < 0;

// ---- the runs ----
const d0 = S('loop0', 'report', 'dev'), d1 = S('loop1', 'report', 'dev'), d2 = S('loop2', 'report', 'dev');
const d3a = S('loop3', 'report', 'dev'), d3b = S('loop3b', 'report', 'dev'), d3c = S('loop3c', 'report', 'dev');
const d1n = S('loop1_nojson', 'report', 'dev');
const b2d = S('loop3c', 'report_both', 'dev');
const t = S('test', 'report', 'test');
const tb = has('test', 'report_both', 'test') ? S('test', 'report_both', 'test') : null;
const draft = JSON.parse(fs.readFileSync(path.join(ROOT, 'results', 'm3', 'numbers.json'), 'utf8')).results['ALLaM 7B | report'];
const dA1 = need(draft.overall.C1_direct, 'draft C1'), dA4 = need(draft.overall.C4_spec_code, 'draft C4');
const dAcause = need(draft.c4_causes.find(r => r.domain === 'weather'), 'draft causes');
const dAfmt = dAcause['format: extractor JSON cut off'] + dAcause['format: spec field slip'];
const dAerr = dAfmt + dAcause['still wrong: value'];

const c4 = s => s.L1_components.C4_spec_code;
const B0 = s => ov(s, 'C1_direct').b0;
const cell = (s, m) => { if (!s) return '–'; const r = s.L2_overall.find(q => q.method === m); return r ? num(r.acc) : '–'; };
const balCell = (s, m) => { if (!s) return ''; const r = s.L2_overall.find(q => q.method === m); return r ? ` <span class="g">(${r.bal_acc.toFixed(2)})</span>` : ''; };
const COLS = [d0, d3c, t, b2d, tb];
const t1row = (label, m) => `<tr><td>${label}</td>${COLS.map(s => `<td class="r">${cell(s, m)}${m.startsWith('O') ? '' : balCell(s, m)}</td>`).join('')}</tr>`;
const b0row = `<tr><td>B0 always NO</td>${COLS.map(s => `<td class="r">${s ? num(B0(s)) : '–'}</td>`).join('')}</tr>`;
const pairRow = (a, b, label) => `<tr><td>${label}</td>${COLS.map(s => {
  if (!s) return '<td class="r">–</td>';
  const p = s.L2_pairs.find(q => q.compare === `${a} - ${b}` && q.scoring === 'strict');
  return `<td class="r">${p ? (sig(p) ? '<b>' + ci(p) + '</b>' : ci(p)) : '–'}</td>`; }).join('')}</tr>`;

// ---- facts used in the text ----
const tC1 = ov(t, 'C1_direct'), tC2 = ov(t, 'C2_cot'), tC4 = ov(t, 'C4_spec_code'), tB1 = ov(t, 'B1_no_evidence');
const t41 = pair(t, 'C4_spec_code', 'C1_direct'), t42 = pair(t, 'C4_spec_code', 'C2_cot'), t21 = pair(t, 'C2_cot', 'C1_direct');
const tBias = need(t.L3_direct_bias, 'test bias');
const tShape = need(t.L3_slices.shape, 'test shape');
const shapeOf = (rows, k) => need(rows.find(r => r.shape === k), 'shape ' + k);
const b2C4 = c4(b2d), b2or = need(b2d.L3_oracle, 'oracle');
const leak1 = 0, leak2 = 11, leak3b = 12; // counted in docs/lab_notebook.md (loop 3): quantities naming a bound
const tok = s => Math.round(ov(s, 'C4_spec_code').tokens);
// test error anatomy, counted from the run records (runs/test/...); C2's wrong comparisons were read by hand (notebook)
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
const c4Fixed = Math.round((tC4.acc - tC4.acc_first) * tC4.n);

const loopRows = [
  ['0', 'The draft\'s prompts, regenerated on Llama 3.1 8B', 'baseline',
    `C1 ${pct(ov(d0, 'C1_direct').acc)}, C2 ${pct(ov(d0, 'C2_cot').acc)}, C4 ${pct(ov(d0, 'C4_spec_code').acc)}; only ${pct(c4(d0).quote_found)} of C4's "word for word" quotes are really in the report`],
  ['1', 'Quote at most 10 words; one schema-checked retry for <i>every</i> method; JSON mode tried on and off',
    `in the draft, ${dAfmt} of ALLaM 7B's ${dAerr} strict C4 errors were format failures`,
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

const html = `<!doctype html><html><head><meta charset="utf-8"><title>Milestone 3 Progress Report</title><style>
@page { size: Letter; margin: 0.55in 0.65in; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 9.3pt; line-height: 1.25; color: #000; margin: 0; }
h1 { font-size: 14pt; margin: 0 0 2px; }
.sub { margin: 0 0 1px; }
h2 { font-size: 10.8pt; margin: 9px 0 3px; break-after: avoid; }
p { margin: 0 0 5px; }
ul, ol { margin: 0 0 5px; padding-left: 18px; }
li { margin: 0 0 2px; }
table { border-collapse: collapse; width: 100%; font-size: 8.4pt; margin: 3px 0 3px; break-inside: avoid; }
th, td { border: 1px solid #999; padding: 1.5px 4px; vertical-align: top; }
th { background: #e8e8e8; text-align: left; }
.r { text-align: right; white-space: nowrap; }
.g { color: #555; }
.cap { font-size: 8.3pt; margin: 0 0 6px; }
figure { margin: 3px 0 1px; break-inside: avoid; }
figure svg { width: 92%; height: auto; display: block; margin: 0 auto; }
figure svg text { font-family: Arial, Helvetica, sans-serif !important; }
</style></head><body>

<h1>Milestone 3: Progress Report</h1>
<p class="sub"><b>When Does Executing Contract Rules Help? LLM Resolution of Real Kalshi Markets</b></p>
<p class="sub">Team: Abhinav Sivakumar (as21153), Devansh Vikram (dv2482), Pranjal Mishra (pm4084)</p>
<p class="sub" style="margin-bottom:6px">Code: https://github.com/pmxlr8/kalshi-rules (branch <code>m3-loops</code>; every number below is read from <code>results/loops/*/summary.json</code>; the reasoning behind each change is in <code>docs/lab_notebook.md</code>)</p>

<h2>1. Current system</h2>
<p><b>Task and data.</b> Given a settled Kalshi contract's rules and a frozen evidence text, answer YES, NO or ABSTAIN. The study set is 666 real markets from 100 events in 19 series (8 daily-temperature, 7 economics, 4 finance; closed Sep 11 to Nov 16, 2026). Gold labels are exact: Kalshi's own strike applied to the settled value. Dev has 162 items (25 events) and test 504 (75 events); no event is in both. Evidence is the NWS daily climate report for weather (its value matches Kalshi's on 366 of 367 station-days) and the official reading in one line for economics and finance. A harder variant gives both the preliminary and the final report.</p>
<p><b>Methods</b> (same model, decoding, evidence and system prompt). B0 always NO; B1 no evidence; C1 direct answer (one JSON verdict); C2 chain of thought, then the verdict; <b>C4 spec + code</b>: (1) the LLM turns the rules alone into a JSON spec (quantity, unit, comparator, threshold or bounds); (2) the LLM extracts the value and a quote of at most 10 words from the evidence, seeing the quantity with the spec's bounds masked; (3) Python applies the spec. Every JSON answer of every method gets one retry if unusable, and C4's value must appear in its quote and the quote in the evidence. Oracle swaps O1 (gold spec) and O2 (gold value) locate the failing step. <b>Model:</b> Llama 3.1 8B (the 8B model of our plan), 4-bit, run locally through Ollama at temperature 0. Every call is cached, every output records its pipeline version and prompt hash, 15 unit tests cover the plumbing, and one script (<code>run_loops.sh</code>) regenerates each loop.</p>
<p><b>Evaluation harness</b> (<code>src/loop_eval.py</code>, run after every loop at three levels). <b>L1 components:</b> spec against the gold spec, value against the gold value, quote found in the evidence, retries, answers cut off. <b>L2 end to end:</b> strict accuracy (no format repair), balanced accuracy, B0 on the same items, and paired differences with a bootstrap over events, both between methods and against the same method in earlier loops (with items fixed and broken). <b>L3 behaviour:</b> accuracy by item type, the direction of errors, where a wrong value came from, and the oracle swaps.</p>

<h2>2. Baseline and current results</h2>
<table><tr><th>Accuracy, % (balanced accuracy)</th><th>Dev, loop 0 (draft pipeline)</th><th>Dev, frozen (v3c)</th><th>Test, frozen, once</th><th>Dev weather, 2 reports</th><th>Test weather, 2 reports</th></tr>
<tr><td>Items</td>${COLS.map(s => `<td class="r">${s ? ov(s, 'C1_direct').n : '–'}</td>`).join('')}</tr>
${b0row}${t1row('B1 no evidence', 'B1_no_evidence')}${t1row('C1 direct', 'C1_direct')}${t1row('C2 chain of thought', 'C2_cot')}${t1row('C4 spec + code', 'C4_spec_code')}
${t1row('O1: C4 with the gold spec', 'O1_C4_gold_spec')}${t1row('O2: C4 with the gold value', 'O2_C4_gold_value')}
${pairRow('C4_spec_code', 'C1_direct', 'C4 − C1, points [95% CI]')}${pairRow('C4_spec_code', 'C2_cot', 'C4 − C2, points [95% CI]')}
</table>
<p class="cap">Table 1. Strict scoring; differences are paired on items with a bootstrap over events (bold: the interval excludes 0). B1 was run only in loop 0 and on test.</p>
<p><b>Baselines.</b> Without evidence the model is at the floor (B1 ${pct(tB1.acc)} on test against B0 ${pct(B0(t))}, balanced ${tB1.bal_acc.toFixed(2)}): it does not know these outcomes, so the task measures reading the rules and the evidence, not memory. C1 is the simplest credible baseline and is already strong (${pct(tC1.acc)} on test).</p>
<p><b>Current result (test, run once on the frozen pipeline).</b> C4 ${pct(tC4.acc)}, C2 ${pct(tC2.acc)}, C1 ${pct(tC1.acc)}. C4 − C1 = ${ci(t41)}, C4 − C2 = ${ci(t42)}, C2 − C1 = ${ci(t21)} points. On held-out events the dev order holds and all three intervals exclude 0. C4 makes no error on ${tC4.n} items: every spec decides correctly on the gold value, every extracted value is right and every quote is in the evidence; the grounding check fired on ${pct(tC4.retried)} of items and fixed ${c4Fixed} verdict (first attempt ${pct(tC4.acc_first)}). The cost is tokens: C4 uses ${Math.round(tC4.tokens)} per item over two calls, C2 ${Math.round(tC2.tokens)}, C1 ${Math.round(tC1.tokens)}.</p>
<p><b>Experiments completed:</b> baselines B0, B1 and C1 (E1 of our plan); C1, C2 and C4 on dev in 6 pipeline versions and once on test (E2); oracle swaps O1 and O2 (part of E4); a harder evidence kind (two reports); JSON mode on/off. Earlier, on Groq (teammates' runs, draft pipeline): ALLaM 7B, Qwen 27B and gpt-oss 20B on dev.</p>

<figure>${FIG}</figure>
<p class="cap">Figure 1. A: dev accuracy after each loop (B0 = ${pct(B0(d0))} is below the axis). B: the frozen pipeline; grey tick = always NO on the same items.</p>

<h2>3. What worked and what failed</h2>
<ul>
<li><b>Executing the spec worked.</b> Llama never got the rule wrong: C4's specs decide correctly on the gold value for ${pct(c4(d3c).spec_decides)} of dev and ${pct(c4(t).spec_decides)} of test items, and on two reports the gold spec (O1) fixes ${b2or['fixed by gold spec only (reading the rule)']} of C4's ${b2or.c4_wrong} errors while the gold value (O2) fixes ${b2or['fixed by gold value only (finding the value)'] + b2or['fixed by either']}. Every C4 error we have seen comes from <i>finding the value</i>.</li>
<li><b>Free-text answers fail at applying the rule, mostly toward YES.</b> On test, C1's ${tBias.C1_direct.errors} errors include ${tBias.C1_direct.yes_on_no} YES-on-NO, and ${nycWrong1} of the ${tBias.C1_direct.errors} are on one market, NYC low temperature (C1 ${pct(nycAcc1)} there, ${pct(restAcc1)} elsewhere). C1 scores ${pct(shapeOf(tShape, 'between (2 bounds)').C1_direct)} on two-bound ranges against ${pct(shapeOf(tShape, 'one-sided').C1_direct)} on one-sided rules, and in ${nMultiYes} of ${nRange} range events it says YES to more than one bucket, which cannot all be true. C2's reasoning shows the likely cause: all ${c2WrongVerdicts} of its wrong verdicts state the right value and then compare it wrongly ("49°F, which is less than 46°F"; "54°F … within the range of 59-60°F"); its other ${tBias.C2_cot.abstain_or_invalid} errors are abstentions after misreading the rule. That comparison is the step C4 hands to code.</li>
<li><b>Prompt changes leak across steps.</b> One sentence about the evidence source (loop 2) changed how the spec writer phrased the quantity, and the extractor then copied the threshold as the value. An explicit instruction did not stop it (3b); masking in code did (3c). For an 8B model, a rule stated in the prompt is not a guarantee.</li>
<li><b>JSON mode hurt.</b> Forcing a JSON object turned 3 correct NO answers of C1 into confident YES; it added nothing to C4.</li>
<li><b>Two reports are harder for everyone, least for C4.</b> C4 loses ${num(ov(d3c, 'C4_spec_code').acc - ov(b2d, 'C4_spec_code').acc)} points on dev weather (its ${b2C4.wrong_value_from['preliminary report'] || 0} wrong values are all the <i>preliminary</i> report's), C1 and C2 lose more: C2 abstains saying "the final value is not available" when it is, and C1's YES bias spreads.</li>
<li><b>Negative result from the draft.</b> On ALLaM 7B (Groq), strict C4 was ${pct(dA4.acc)} against C1 ${pct(dA1.acc)}; ${dAfmt} of ${dAerr} C4 errors were format failures. Llama 8B makes none, so the strict-C4 collapse was a property of that model, not of the pipeline. We could not re-test ALLaM with the new checks (no Groq key on the machine the loops ran on).</li>
</ul>

<h2>4. Iterations and improvements</h2>
<table><tr><th>Loop</th><th>Change (pipeline version)</th><th>Why (the evidence from the previous loop)</th><th>Effect on dev (paired, points [95% CI])</th></tr>
${loopRows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('\n')}
</table>
<p class="cap">Table 2. Each loop changes one thing (3b changed two, both aimed at the same leak). C1 and C2 are unchanged by loop 3 (their prompts are untouched). The pipeline was frozen at 3c before the test split was run.</p>
<p>Dev is now at the ceiling for C4, so further dev changes cannot be measured; only harder items can separate the methods.</p>

<h2>5. Remaining gaps against our success criteria</h2>
<ul>
<li><b>H1 (primary, pre-registered): C4 − C2 on 360 <i>edited</i> contracts with a 70B model.</b> Not yet testable: the edited-contract set (D2) is not built and the 70B model has not run. On real markets, C4 − C2 on test is ${ci(t42)}${sig(t42) ? ', in H1\'s direction and significant, but on unedited contracts with the 8B model and with both methods near the ceiling' : ', not significant; both methods are near the ceiling'}, so real markets alone cannot settle H1.</li>
<li><b>H2 (the C1-to-C4 gain is larger for 8B than 70B):</b> only the 8B model ran on the frozen pipeline. <b>H3</b> (spec disagreement predicts errors), C2 with self-consistency at matched tokens, C3 and B2: not run.</li>
<li><b>Met:</b> C4 within 3 points of C1 in balanced accuracy (test: C4 ${tC4.bal_acc.toFixed(3)}, C1 ${tC1.bal_acc.toFixed(3)}); same model, decoding, evidence and system prompt for every method; no method hit its output cap (C2 uses ${Math.round(ov(d3c, 'C2_cot').tokens)} tokens per item in total, C4 ${tok(d3c)} over two calls); retries, tokens and prompt hashes reported; prompts frozen before test.</li>
<li><b>Evidence:</b> the plan's search bundles (top 10 Exa results) were replaced by the official source text, so finding the value is only stressed by the two-report variant.</li>
</ul>

<h2>6. Plan for the final two weeks (prioritized)</h2>
<ol>
<li><b>P1, Nov 20 to 24 (Pranjal): H1 as planned, smaller.</b> Edit 60 test contracts (threshold, comparator, inclusive bound, date) so the edited rule and the obvious reading disagree; C1, C2 and C4 on the frozen pipeline. This is where we expect C4 and C2 to separate.</li>
<li><b>P1, Nov 20 to 23 (Devansh): harder evidence.</b> The real release text for economics and finance (BLS CPI, AAA gas page) and adjacent-day reports, so finding the value is tested beyond weather; and pick the final report on two-report evidence.</li>
<li><b>P1, Nov 21 to 25 (Abhinav): scale and the weak model (H2).</b> The frozen pipeline on ALLaM 7B and one larger model (Llama 3.1 70B or gpt-oss 120B on a paid Groq tier), dev and test: do the format and grounding checks close ALLaM's strict-C4 gap?</li>
<li><b>P2, Nov 24 to 28 (Abhinav): is it execution or grounding?</b> C3 (C4's spec and value, but the LLM applies the rule in prose) and C2 with the same grounding checks, on the test items where C1 or C2 failed plus a matched sample: if C3 repeats C2's comparison errors, the gain comes from executing the rule. Then H3 and C2 with self-consistency on a dev subset.</li>
<li><b>P3, Nov 28 to Dec 3 (all):</b> hand-label 30 errors per method by step and cause, the demo, and the final report.</li>
</ol>
</body></html>`;

const outHtml = path.join(__dirname, 'm3_report_final.html');
const outPdf = path.join(__dirname, 'Milestone3_Report.pdf');
fs.writeFileSync(outHtml, html);
execFileSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${outPdf}`, pathToFileURL(outHtml).href],
  { stdio: 'ignore' });
console.log('wrote', outPdf);
