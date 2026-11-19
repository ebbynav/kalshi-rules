// Milestone 3 report: HTML -> PDF (Chrome headless). Every number comes from results/m3/numbers.json
// or results/m3/b0.json; a missing number stops the build. Run: python3 src/m3_report.py &&
// python3 src/m3_numbers.py && python3 src/m3_baseline.py && python3 src/m3_figure.py && node docs/make_m3_pdf.js
// Writes docs/Milestone3_Report_v2.pdf (the first draft, docs/Milestone3_Progress_Report.pdf, is kept as is).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const N = JSON.parse(fs.readFileSync(path.join(ROOT, 'results', 'm3', 'numbers.json'), 'utf8'));
const B0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'results', 'm3', 'b0.json'), 'utf8')).dev; // always answer NO
const FIG = fs.readFileSync(path.join(__dirname, 'm3_fig_v2.svg'), 'utf8').replace(/^[\s\S]*?(<svg)/, '$1');
const R = N.results, D = N.data, E = N.errors, PL = N.pilot;

const need = (v, what) => { if (v === undefined || v === null) throw new Error('missing ' + what); return v; };
const ov = (key, m) => need(R[key] && R[key].overall[m], `${key} ${m}`);
const pct = x => (100 * need(x, 'pct')).toFixed(1) + '%';
const num = x => (100 * x).toFixed(1);
const sgn = x => (x < 0 ? '−' : '') + Math.abs(100 * x).toFixed(1);
const n0 = x => Number(x).toLocaleString('en-US');
const pairOf = (key, a, b, mode = 'tolerant') => need((R[key].pairs || []).find(q => q.compare === `${a} - ${b}` && q.scoring === mode), `${key} ${a}-${b} ${mode}`);
const cell = (key, m, field, full) => { const o = R[key] && R[key].overall[m]; return o ? pct(o[field]) + (o.n < full ? ` (${o.n})` : '') : '-'; };

const A = 'ALLaM 7B | report', Q = 'Qwen 27B | report', G = 'gpt-oss 20B | report_both';
const a1 = ov(A, 'C1_direct'), a4 = ov(A, 'C4_spec_code'), q1 = ov(Q, 'C1_direct'), g1 = ov(G, 'C1_direct'), qB1 = ov(Q, 'B1_no_evidence');
const ea = E[A], eg = E[G], eab = E['ALLaM 7B | report_both'];
const causes = need(R[A].c4_causes.find(r => r.domain === 'weather'), 'causes');
const cut = causes['format: extractor JSON cut off'], slip = causes['format: spec field slip'], valErr = causes['still wrong: value'];
const nC4err = cut + slip + valErr;
const vf = Object.fromEntries(R[A].c4_value_from.map(r => [r.value_from, r.n]));
const gvf = Object.fromEntries(R[G].c4_value_from.map(r => [r.value_from, r.n]));
const gWrong = Object.values(gvf).reduce((s, x) => s + x, 0);
const rev = D.revisions;
const gT = pairOf(A, 'C4_spec_code', 'C1_direct'), gS = pairOf(A, 'C4_spec_code', 'C1_direct', 'strict');
const ci = p => `${sgn(p.diff)} [${sgn(p.ci_low)}, ${sgn(p.ci_high)}]`;
const diffCell = key => { const s = pairOf(key, 'C4_spec_code', 'C1_direct', 'strict'), t = pairOf(key, 'C4_spec_code', 'C1_direct');
  return `strict ${ci(s)}<br>tolerant ${ci(t)}` + (t.n < R[key].overall.C1_direct.n ? ` (${t.n})` : ''); };
// one cell = strict / tolerant accuracy in %, with (n) when the run is not finished
const both = (key, m, full) => { const o = R[key] && R[key].overall[m]; return o ? `${num(o.acc)} / ${num(o.acc_tol)}` + (o.n < full ? ` (${o.n})` : '') : '-'; };
const row = (name, ev, key, o, b0) => `<tr><td>${name}</td><td>${ev}</td><td class="r">${o.n}</td><td class="r">${num(need(b0, 'B0 ' + key))}</td><td class="r">${both(key, 'C1_direct', o.n)}</td><td class="r">${both(key, 'C2_cot', o.n)}</td><td class="r">${both(key, 'C4_spec_code', o.n)}</td><td class="r">${diffCell(key)}</td></tr>`;
const valueList = Object.entries(vf).map(([k, v]) => `${({ last_year: "last year's value", normal: 'the normal', record: 'the record', other: 'another number' })[k] || k} (${v})`).join(', ');

// B0 (always NO) against ALLaM's C1 and C4 (tolerant) in the item groups of Figure 1B
const b0All = need(B0.all.acc, 'B0 all'), b0W = need(B0.weather.acc, 'B0 weather');
const SL = R[A].slices;
const sliceRow = (col, val) => need(SL[col].find(r => String(r[col]).toLowerCase() === val), `slice ${col} ${val}`);
const GROUPS = [['domain', 'weather', 'weather items'], ['domain', 'fin', 'finance items'], ['domain', 'econ', 'economics items'],
  ['near', 'true', 'items near the threshold'], ['near', 'false', 'items far from the threshold'],
  ['distractor_flip', 'true', 'items with a flipping distractor'], ['distractor_flip', 'false', 'items without one'],
  ['shape', 'between (2 bounds)', 'two-bound rules'], ['shape', 'one-sided', 'one-bound rules']]
  .map(([c, v, label]) => ({ label, c1: sliceRow(c, v).C1_direct, c4: sliceRow(c, v).C4_spec_code, b0: need(B0.slices[c] && B0.slices[c][v], `B0 ${c} ${v}`).acc }));
const listAnd = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
const belowB0 = listAnd(GROUPS.filter(g => g.c1 < g.b0).map(g => `${g.label} (${pct(g.c1)} against ${pct(g.b0)})`));
const c4BeatsAll = GROUPS.every(g => g.c4 > g.c1 && g.c4 > g.b0);

const html = `<!doctype html><html><head><meta charset="utf-8"><title>Milestone 3 Progress Report</title><style>
@page { size: Letter; margin: 0.6in 0.7in; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 9.6pt; line-height: 1.27; color: #000; margin: 0; }
h1 { font-size: 14pt; margin: 0 0 2px; }
.sub { margin: 0 0 1px; }
h2 { font-size: 11pt; margin: 11px 0 3px; break-after: avoid; }
p { margin: 0 0 6px; text-align: left; }
ul, ol { margin: 0 0 6px; padding-left: 20px; }
li { margin: 0 0 2px; }
table { border-collapse: collapse; width: 100%; font-size: 8.7pt; margin: 4px 0 3px; break-inside: avoid; }
th, td { border: 1px solid #999; padding: 2px 5px; vertical-align: top; }
th { background: #e8e8e8; text-align: left; }
.r { text-align: right; }
td.r { white-space: nowrap; }
.cap { font-size: 8.6pt; margin: 0 0 7px; }
figure { margin: 4px 0 2px; break-inside: avoid; }
figure svg { width: 84%; height: auto; display: block; margin: 0 auto; }
figure svg text { font-family: Arial, Helvetica, sans-serif !important; }
</style></head><body>

<h1>Milestone 3: Progress Report</h1>
<p class="sub"><b>When Does Executing Contract Rules Help? LLM Resolution of Real Kalshi Markets</b></p>
<p class="sub">Team: Abhinav Sivakumar (as21153), Devansh Vikram (dv2482), Pranjal Mishra (pm4084)</p>
<p class="sub" style="margin-bottom:8px">Code: https://github.com/pmxlr8/kalshi-rules</p>

<h2>Response to the Milestone 2 feedback</h2>
<p>We got two main comments: focus on when and why structured execution helps rather than on showing that C4 wins, and stop relying on artificial edited contracts. We now evaluate only on real settled Kalshi markets, with official evidence for the settled value and Kalshi's outcome as the label, and break results down by model size and item properties (distance to the threshold, a flipping distractor in the evidence, one or two bounds), tracing each error to a pipeline step.</p>

<h2>1. System implemented so far</h2>
<p><b>Data.</b> We pulled ${n0(D.markets)} settled markets from ${D.series} series through Kalshi's public API (closed between ${D.first_close} and ${D.last_close}). Each market has its rules text, the outcome, a structured threshold and the final value. Applying the threshold to the final value gives back Kalshi's outcome on ${n0(D.gold_agree_numeric)} of the ${n0(D.numeric_value)} markets with a numeric value, so we get exact labels without hand annotation. The one mismatch is a Nasdaq-100 market whose threshold field (26,990) disagrees with its rules text ("above 26,989.99"), which decided it.</p>
<p><b>Evidence.</b> For weather markets we use the NWS daily climate report for the station the rules name (for example CLINYC). The rules give The Weather Company as the official source; we use the NWS report because its value matches Kalshi's settled value on ${D.station_days - D.missing_reports - D.value_mismatch} of ${D.station_days - D.missing_reports} station-days. The report also lists the record, the normal, the departure from normal, last year's value and the other daily extreme, so the model has to pick the right number; on ${Math.round(100 * D.weather_dflip_share)}% of weather items at least one of these would flip the answer. We also built a version with both the preliminary and the final report. For finance and economics the evidence is currently one line with the official value.</p>
<p><b>Study set.</b> ${D.study} markets from ${D.events} events (${D.by_domain.weather} weather, ${D.by_domain.fin} finance, ${D.by_domain.econ} economics), split by event into a dev set of ${D.by_split.dev} items (${D.events_by_split.dev} events) and a test set of ${D.by_split.test} items (${D.events_by_split.test} events). We only change prompts based on dev.</p>
<p><b>Methods.</b> All methods use the same model, evidence and temperature 0. B1 sees the contract but no evidence. C1 answers directly. C2 uses chain of thought. C3 writes a JSON spec of the rule, extracts the value and applies the spec in text. C4 does the same spec and extraction, but Python applies the spec. O1 and O2 are C4 with the gold spec or the gold value plugged in, to locate errors. We run three models through the Groq API: ALLaM 2 7B, Qwen 3.8 27B (reasoning off) and gpt-oss 20B (low reasoning). ALLaM replaces Llama 3.1, which Groq no longer serves.</p>
<p><b>Scoring.</b> Strict scoring requires the exact output format. Tolerant scoring re-reads the same saved outputs with format repairs only (a verdict written as a sentence, bounds in the wrong spec field, a value inside JSON that was cut off) and makes no new calls, so the gap between the two shows how many errors are format failures. Intervals come from a paired bootstrap over events. All calls are cached, a self-test checks the labels and parsers, and a Streamlit demo runs C2 and C4 side by side on any market.</p>

<h2>2. Baseline results</h2>
<p><b>B0, always NO.</b> Most markets resolve NO (only ${pct(1 - b0W)} of dev weather items resolve YES), so answering NO every time gets ${pct(b0All)} on dev and ${pct(b0W)} on dev weather items. Every accuracy below should be read against this floor; balanced accuracy does not reward it. <b>B1, no evidence.</b> Qwen 27B gets ${pct(qB1.acc)}, about the B0 level, but a balanced accuracy of ${qB1.bal_acc.toFixed(2)} on ${qB1.n} dev items, which is chance: the contract alone does not give away the outcome, and the model does not seem to know these outcomes. <b>C1, direct answer,</b> is our main baseline. On dev it gets ${pct(q1.acc)} with Qwen 27B (${q1.n} of ${q1.n}), ${pct(g1.acc_tol)} with gpt-oss 20B given both reports (B0: ${pct(b0W)} on these weather items) and ${pct(a1.acc)} with ALLaM 7B (${pct(a1.acc_tol)} tolerant; balanced accuracy ${a1.bal_acc_tol.toFixed(2)}). Strictly scored, ALLaM's direct answer is only ${num(a1.acc - b0All)} points above B0.</p>

<h2>3. Current results</h2>
<table>
<tr><th>Model</th><th>Evidence</th><th class="r">Items</th><th class="r">B0</th><th class="r">C1</th><th class="r">C2</th><th class="r">C4</th><th class="r">C4 minus C1, points [95% CI]</th></tr>
${row('ALLaM 7B', '1 report', A, a1, b0All)}
${row('Qwen 27B', '1 report', Q, q1, b0All)}
${row('gpt-oss 20B', '2 reports', G, g1, b0W)}
</table>
<p class="cap">Table 1. Dev accuracy in %, strict / tolerant scoring. B0 always answers NO on the same items (gpt-oss: weather items only). A number in brackets is the items run so far, for unfinished runs. Differences are paired on shared items.</p>
<figure>${FIG}</figure>
<p class="cap">Figure 1. (A) Dev accuracy by model; C1 and the filled C4 dot use tolerant scoring, the open circle is C4 under strict scoring. (B) ALLaM 7B, C1 against C4 by item type (tolerant scoring). The grey tick is B0 (always NO) on the same items.</p>
<p>Structure only helps when the direct answer is weak. Qwen 27B's direct answer is right on every dev item, leaving nothing to improve. For ALLaM 7B the sign depends on scoring. Strictly, C4 is ${num(-gS.diff)} points worse than C1 (95% CI ${sgn(gS.ci_low)} to ${sgn(gS.ci_high)}), because the small model often breaks the JSON format in one of C4's two steps. Tolerantly, C4 is ${num(gT.diff)} points better (${num(gT.ci_low)} to ${num(gT.ci_high)}), most of all on weather items, items near the threshold and items with a flipping distractor (Figure 1B). The tolerant number is an upper bound, not a result: its repairs help C4 more than C1 (spec field fixes and values recovered from cut-off JSON, against reading a verdict written as a sentence), and we wrote them after reading these same dev errors. It shows what C4 could reach once the format is fixed inside the pipeline, which we test first.</p>

<h2>4. Experiments and comparisons completed</h2>
<p>We ran B1 and C1, and C1 and C4 on all dev items for ALLaM 7B and Qwen 27B (Qwen's C4 still running); C2 on part of dev; gpt-oss 20B on the weather dev items with both reports; and two spec formats on a 12-item pilot. Every run gets strict and tolerant scores, accuracy by item type next to B0, and paired differences with event-level bootstrap intervals.</p>

<h2>5. What worked</h2>
<ul>
<li><b>Real markets.</b> The labels come straight from Kalshi, and the data has plenty of hard cases: ${D.dev_near} of ${D.by_split.dev} dev items are within one step of the threshold and ${D.dev_dflip} have a distractor that would flip the answer.</li>
<li><b>Handing the comparison to Python.</b> Under tolerant scoring C4 gets ${ea.all.c4_fixes} of ALLaM's ${ea.all.c1_errors} direct-answer errors right${c4BeatsAll ? ' and beats C1 and B0 in every item group of Figure 1B' : ''}; strict scoring on test must confirm this.</li>
<li><b>Tolerant scoring as a diagnostic.</b> ${cut + slip} of ALLaM's ${nC4err} strict C4 errors were format slips, showing exactly what to fix.</li>
</ul>

<h2>6. What failed</h2>
<ul>
<li>Strict C4 on ALLaM 7B is worse than the direct answer (${pct(a4.acc)} against ${pct(a1.acc)}).</li>
<li>ALLaM 7B's direct answer is below always answering NO on ${belowB0}, even under tolerant scoring, because it says YES far too often (Section 7).</li>
<li>With both reports (about 3,300 input tokens, close to its 4,096-token limit), ALLaM 7B started repeating itself or printing blank lines and gave no valid answer on ${eab.c1_invalid_strict} of ${eab.c1_n} items, so we stopped that run.</li>
<li>Qwen 27B is already at 100% on dev, so it cannot show any benefit from structure here, and Groq's free-tier daily limits left C2, the oracle runs and the test set unfinished.</li>
</ul>

<h2>7. Failure analysis and likely causes</h2>
<p><b>ALLaM 7B, direct answers.</b> ${ea.all.c1_errors} of ${ea.c1_n} answers are wrong, and ${ea.all.yes_on_no} of those say YES when the answer is NO. It answers YES ${pct(ea.c1_yes_rate)} of the time while the true rate is ${pct(ea.gold_yes_rate)}. Of the ${ea.weather.c1_errors} wrong weather answers, ${ea.weather.kinds['no value stated']} give only a verdict without a value, ${ea.weather.kinds['wrong value']} cite the wrong value, and ${ea.weather.kinds['right value, wrong comparison']} cite the right value but compare it wrongly at a boundary (for example, it said 70 is not in "69&deg; to 70&deg;"). Under tolerant scoring C4 gets ${ea.all.c4_fixes} of these ${ea.all.c1_errors} right. C4 uses the same model to read the rule and find the value, so this suggests most direct-answer errors come from the final comparison and the YES bias, the step C4 hands to Python; the O1 and O2 swaps will test this directly.</p>
<p><b>ALLaM 7B, C4 under strict scoring.</b> All ${nC4err} errors are on weather. In ${cut} cases the extractor found the right value, but our prompt asked it to copy the source line word for word, and the report's fixed-width lines contain long runs of spaces, so it ran out of tokens before closing the JSON. In ${slip} cases it put both bounds of a "between" rule into the threshold field. Only ${valErr} are real value errors, and all of them are other numbers from the report: ${valueList}.</p>
<p><b>gpt-oss 20B with both reports.</b> C1 abstains on ${eg.c1_abstain} of ${eg.c1_n} items, two of them on the only dev day where the preliminary and final reports disagree (NYC low, 58 against 54). C4 picks a wrong value ${gWrong} times, ${(gvf.record || 0) === gWrong ? 'and each time it is the record high' : `${gvf.record || 0} of them the record high`}, which sits right next to the observed value in the report.</p>
<p><b>Revisions.</b> The two reports differ on only ${rev.dev.differs} of ${rev.dev.n} dev weather items and change the outcome on ${rev.dev.flips} (${rev.test.differs} and ${rev.test.flips} of ${rev.test.n} on test), far rarer than in the edited set we planned in Milestone 2.</p>

<h2>8. Changes attempted and their effects</h2>
<ul>
<li><b>Spec format.</b> In our first version, one-sided rules could put the threshold in "low" or "high", and C4 got only ${PL.C4_spec_code.correct} of ${PL.C4_spec_code.n} pilot items right. After switching to a single "threshold" field it got ${PL.C4_v2_same_items.correct} of ${PL.C4_v2_same_items.n}. Tolerant scoring of the old outputs also gives ${PL.C4_v1_tolerant} of ${PL.C4_spec_code.n}, so all ${PL.C4_spec_code.abstain} errors were formatting. C3, applying the same spec in text, got ${PL.C3_spec_prose.correct} of ${PL.C3_spec_prose.n} even with the old format.</li>
<li><b>B1 prompt.</b> The first version allowed the model to abstain, and it did on ${PL.B1_no_evidence.abstain} of ${PL.B1_no_evidence.n} items. We now force a YES or NO, so B1 is a real chance baseline.</li>
<li><b>Output limit.</b> ALLaM 7B writes some text before its JSON and was getting cut off at 60 tokens. We raised the limit to 320, and strict invalid answers are now ${ea.c1_invalid_strict} of ${ea.c1_n}.</li>
<li><b>Parser fix.</b> Our parser for the report numbers missed times like "11:12 AM" and read only 144 of 384 reports. After the fix it reads all 384, and the dev items with a flipping distractor went from 15 to ${D.dev_dflip}.</li>
</ul>

<h2>9. Remaining gaps relative to our success criteria</h2>
<ul>
<li><b>Main comparison.</b> The Milestone 2 primary metric (C4 minus C2 on edited contracts) went with the edited contracts. Its replacement, C4 minus C1 and minus C2 by model and item type on the ${D.by_split.test} test items under strict scoring, has not run; C2 has only ${ov(A, 'C2_cot').n} (ALLaM) and ${ov(Q, 'C2_cot').n} (Qwen) dev items.</li>
<li><b>Fair compute.</b> C2's output limit was to equal C4's, with a compute-matched C2-SC. The limits are close but not equal (Qwen: 400 tokens for C2, 200 + 150 for C4), and C2-SC has not run.</li>
<li><b>Locating errors.</b> Spec and value are checked against exact gold on every item (replacing the 60 hand-labelled specs we planned), but O1, O2, C3 and B2 have not run on all of dev, and evidence citations are not scored.</li>
<li><b>Uncertainty (H3).</b> Not implemented: C4 outputs no confidence, so spec agreement, risk-coverage and Brier score are not possible yet.</li>
<li><b>Scale and coverage.</b> Largest model 27B (planned: 70B). Finance and economics evidence is one line, so it tests reading the rule but not finding the value. No KalshiBench comparison, since we dropped web search evidence.</li>
</ul>

<h2>10. Prioritized plan for the final two weeks (if we fall behind, we cut from the bottom)</h2>
<ol>
<li><b>P1, Nov 20 to 24 (Abhinav): fix C4's format in the pipeline:</b> short quotes instead of whole report lines (${cut} errors), JSON mode and a schema check with one retry (${slip} field slips); re-check on dev and freeze all prompts by Nov 24. Strict scoring then becomes the main result.</li>
<li><b>P1, Nov 20 to 24 (Devansh): finish dev:</b> C2 on all of dev for ALLaM and Qwen, Qwen's C4 run, and B2.</li>
<li><b>P1, Nov 25 to 27 (Devansh): run the test set once, on the frozen prompts:</b> C1, C2 and C4 on ALLaM 7B and Qwen 27B, C1 and C4 on gpt-oss 20B (paid Groq tier), reported with B0 and balanced accuracy. Test starts only after the freeze, so no prompt is tuned on it.</li>
<li><b>P2, Nov 24 to 28 (Pranjal): explain the result:</b> O1 and O2 swaps to locate the failing step, the event-clustered regression of when C4 helps, C2-SC at matched tokens, and a router picked on dev and scored on test.</li>
<li><b>P2, Nov 22 to 26 (Devansh): real source text for finance and economics</b> (BLS CPI release, AAA gas price page), so these domains also test finding the value.</li>
<li><b>P3, if time (Pranjal): gpt-oss 120B, and spec agreement (H3) on a dev subset.</b> If H3 does not fit, the final report says it was dropped.</li>
<li><b>Nov 28 to Dec 3 (all):</b> hand-label 30 errors per method by stage and cause, then the demo and final report.</li>
</ol>
</body></html>`;

const outHtml = path.join(__dirname, 'm3_report_v2.html');
const outPdf = path.join(__dirname, 'Milestone3_Report_v2.pdf');
fs.writeFileSync(outHtml, html);
execFileSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${outPdf}`, pathToFileURL(outHtml).href],
  { stdio: 'ignore' });
console.log('wrote', outPdf);
