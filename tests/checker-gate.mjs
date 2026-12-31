// Pre-deploy checker gate for Sid's Geometry Training.
// Run BEFORE every deploy:  node tests/checker-gate.mjs
// Exit code 1 = do not deploy. Optional arg: path to geometry/index.html
// (defaults to ../geometry/index.html relative to this file; pass a downloaded
// live file to verify production bytes with the same corpus).
//
// Why this exists: v6 shipped after tests verified the generator's own
// canonical answer passed. Sid then wrote correct equivalent forms
// (10+5sqrt(2)) that the checker rejected — twice. This gate tests the
// forms a student actually writes, replays every historical correct-but-
// rejected answer from telemetry, and audits the generated bank.
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = process.argv[2] || path.join(here, '..', 'geometry', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const store = {};
const ctx = { console, Math, JSON, Date, setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: { getItem: k => store[k] ?? null, setItem: (k,v)=>{store[k]=v}, removeItem: k=>{delete store[k]} },
  document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, body: {} },
  location: { search: '', pathname: '/geometry/', href: 'https://math.srivatsan.me/geometry/' },
  navigator: {}, history: { replaceState: () => {} }, fetch: () => Promise.reject(new Error('gate: no network')) };
ctx.window = ctx; ctx.globalThis = ctx; ctx.addEventListener = () => {};
vm.createContext(ctx);
for (const s of scripts) { try { vm.runInContext(s, ctx); } catch (e) { /* UI init needs a DOM; core must load */ } }
const V = ctx.validateAnswer, hardBank = ctx.hardBank;
if (typeof V !== 'function' || typeof hardBank !== 'function') { console.error('GATE FAIL: core did not load'); process.exit(1); }

let pass = 0, fail = 0; const failures = [];
function check(section, name, cond) { if (cond) pass++; else { fail++; failures.push(section + ': ' + name); } }
const num = (expected, raw) => V({ type:'number', numericAnswer: expected }, { kind:'number', number: raw }).correct;
const fill = (blanks, values, extra={}) => V({ type:'fill', fillBlanks: blanks, ...extra }, { kind:'fill', values }).correct;
const text = (id, answer, groups=[]) => V({ type:'text', id, keywordGroups: groups }, { kind:'text', text: answer });

// ---- 1. Numeric equivalence corpus: forms a student writes ----
const corpus = [
  [12.5, ['25/2','50/4','12.5','12.50','12 1/2',' 25 / 2 ','Area = 25/2','area: 12.5'], ['25/3','12','-12.5','not 12.5','12.6','']],
  [1.5, ['3/2','6/4','1.5','150%','3:2'], ['2/3','1.4','-3/2']],
  [5*Math.sqrt(2), ['sqrt(50)','5sqrt(2)','5√2','sqrt50','5*sqrt2','7.07','7.1','Hypotenuse: 5sqrt(2)','√50'], ['sqrt(49)','5sqrt(3)','-5sqrt(2)','7.2','50']],
  [10+5*Math.sqrt(2), ['10+sqrt(50)','10+5sqrt(2)','10+5√2','10 + sqrt50','17.07','17.1','Perimeter: 10+5sqrt(2)','(20+10sqrt2)/2'], ['11+5sqrt(2)','10+4sqrt(2)','17.2','10-5sqrt(2)','10+']],
  [25*Math.sqrt(3)/2, ['(25sqrt3)/2','25√3/2','25sqrt(3)/2','21.65','21.7'], ['25sqrt3','(25sqrt2)/2','21.5']],
  [Math.sqrt(90), ['sqrt(90)','3sqrt(10)','√90','9.49','9.5'], ['sqrt(89)','9.4','90']],
  [6*Math.sqrt(3), ['6sqrt3','6√3','sqrt(108)','10.39','10.4'], ['6sqrt2','10.5']],
  [2*Math.sqrt(13), ['2sqrt(13)','sqrt(52)','7.21','7.2'], ['2sqrt(12)','7.3']],
  [0.4, ['2/5','4/10','0.4','40%'], ['5/2','0.5']],
  [96, ['96','96.0','192/2','Area: 96'], ['95','14','-96']],
];
for (const [expected, good, bad] of corpus) {
  for (const g of good) check('numeric-equivalence', `${g} == ${expected}`, num(expected, g));
  for (const b of bad) check('numeric-reject', `${b} != ${expected}`, !num(expected, b));
}

// ---- 2. Multi-field fill: label/order/spacing variants + ratio pairs ----
const iso = [{id:'hyp',correct:[String(5*Math.sqrt(2))]},{id:'area',correct:['12.5']},{id:'perim',correct:[String(10+5*Math.sqrt(2))]}];
for (const vals of [
  {hyp:'sqrt(50)',area:'25/2',perim:'10+sqrt(50)'},
  {perim:'10+5sqrt(2)',area:'12.5',hyp:'5sqrt(2)'},           // blank order shuffled
  {hyp:' Hypotenuse: 5√2 ',area:' Area = 25/2',perim:'Perimeter: 17.07'},
  {hyp:'7.07',area:'12.50',perim:'17.1'},
]) check('fill-multifield', JSON.stringify(vals), fill(iso, vals));
check('fill-multifield-reject', 'perim 11+5sqrt2', !fill(iso, {hyp:'5sqrt(2)',area:'25/2',perim:'11+5sqrt(2)'}));
const ratioDef = [{id:'n',correct:['3']},{id:'d',correct:['2']},{id:'a',correct:['45']}];
const ratioExtra = { ratioPairs: [{numId:'n',denId:'d',value:1.5}] };
for (const vals of [{n:'3',d:'2',a:'45'},{n:'6',d:'4',a:'45.0'},{n:'1.5',d:'1',a:'90/2'}])
  check('ratio-pairs', JSON.stringify(vals), fill(ratioDef, vals, ratioExtra));
check('ratio-pairs-reject', 'inverted 2/3', !fill(ratioDef, {n:'2',d:'3',a:'45'}, ratioExtra));

// ---- 3. Choice / matching: position-independent, blank never passes ----
check('choice', 'correct id any position', V({type:'choice',correctOptionIds:['b']},{kind:'choice',optionId:'b'}).correct);
check('choice-reject', 'wrong id', !V({type:'choice',correctOptionIds:['b']},{kind:'choice',optionId:'a'}).correct);
const matchDef = { type:'matching', matchingRows:[{id:'r1',correctOptionId:'alt'},{id:'r2',correctOptionId:'mid'}] };
check('matching', 'all correct', V(matchDef,{kind:'matching',selections:{r1:'alt',r2:'mid'}}).correct);
check('matching-reject', 'blank', !V(matchDef,{kind:'matching',selections:{}}).correct);
check('matching-reject', 'one wrong', !V(matchDef,{kind:'matching',selections:{r1:'alt',r2:'alt'}}).correct);

// ---- 4. Historical replay: every correct-but-rejected Sid answer in telemetry ----
// Source: Supabase telemetry_events, reviewed Dec 31, 2026. IDs are event ids.
// Expectation: correct now, or precision-incomplete (concept right, nudge,
// no wrong-attempt charge) where the sentence genuinely lacked precision.
const hist = [
  // trapezoid-why (v1): correct explanation rejected for phrasing
  [91, () => text('trapezoid-why','Lengths scale by 2, so areas scale by  4.  trapizoid= big - small= 4-1=3 this means the trapizoid is 3x the small triangle').correct],
  // transfer-conclusion (v1): "side BD equals side DC" + midpoint, missing "of BC" -> precision nudge, not wrong
  [120, () => { const r=text('transfer-conclusion','By CPCTC, triangle ABD and ADC are congruent via HL this means that side BD equals side DC  which means they share a length which means that D is a midpoint'); return r.correct || r.precisionIncomplete; }],
  [123, () => { const r=text('transfer-conclusion','By CPCTC, triangle ABD and ADC are congruent via HL this means that side BD equals side DC  which means they share a length which means that D is a equal distance from point B and point C making point D a midpoint.'); return r.correct || r.precisionIncomplete; }],
  // angle-bisector-conclusion (v1): equidistant from points E/F -> precision nudge
  [70, () => { const r=text('angle-bisector-conclusion','P is an equal distance from point E and point F'); return r.correct || r.precisionIncomplete; }],
  // area-probe (v2): reduced fractions 3/2, 9/4, larger area 45 (lengths 4->6, small area 20)
  [211, () => fill([{id:'ln',correct:['3']},{id:'ld',correct:['2']},{id:'an',correct:['9']},{id:'ad',correct:['4']},{id:'big',correct:['45']}],
      {ln:'3',ld:'2',an:'9',ad:'4',big:'45'},
      {ratioPairs:[{numId:'ln',denId:'ld',value:1.5},{numId:'an',denId:'ad',value:2.25}]})],
  [216, () => fill([{id:'ln',correct:['6']},{id:'ld',correct:['4']},{id:'an',correct:['36']},{id:'ad',correct:['16']},{id:'big',correct:['45']}],
      {ln:'3',ld:'2',an:'9',ad:'4',big:'45'},
      {ratioPairs:[{numId:'ln',denId:'ld',value:1.5},{numId:'an',denId:'ad',value:2.25}]})],
  // altitude-probe (v2): pieces written swapped 9,4 product 36 CD 6
  [255, () => fill([{id:'f',correct:['4','9']},{id:'s',correct:['9','4']},{id:'p',correct:['36']},{id:'cd',correct:['6']}],
      {f:'9',s:'4',p:'36',cd:'6'})],
  // precision-midpoint (v4): "midpoint of of PQ" typo'd but precise
  [403, () => text('precision-midpoint','M is a midpoint of of PQ').correct],
  [404, () => text('precision-midpoint','M is a midpoint of of PQ because it is the same distance from points P and Q.').correct],
  // gen-right-isosceles (v6): the Dec 31 bug, all correct forms he tried
  [479, () => fill(iso,{hyp:'sqrt(50)',area:'25/2',perim:'10+sqrt(50)'})],
  [482, () => fill(iso,{hyp:'5sqrt(2)',area:'25/2',perim:'10+5sqrt(2)'})],
  [486, () => fill(iso,{hyp:'sqrt(50)',area:'25/2',perim:'10+sqrt(50)'})],
  [498, () => fill(iso,{hyp:'5sqrt(2)',area:'12.5',perim:'10+5sqrt(2)'})],
  [502, () => fill(iso,{hyp:'5sqrt(2)',area:'25/2',perim:'10+5sqrt(2)'})],
  // and his genuinely wrong variant must still fail
  [484, () => !fill(iso,{hyp:'5sqrt(2)',area:'25/2',perim:'11+5sqrt(2)'})],
];
for (const [id, fn] of hist) { let ok=false; try { ok = fn(); } catch(e) {} check('historical-replay', 'telemetry event '+id, ok); }

// ---- 5. Generated bank audit: exact, decimal-2dp, mutated-reject ----
let audited = 0;
for (let seed = 1; seed <= 30; seed++) for (const tier of [0,1,2]) {
  for (const item of hardBank(seed*137, tier)) {
    const q = item.question || item;
    if (q.type === 'fill') {
      const exact={}, dec={}, bad={}; let hasNumeric=false;
      for (const b of q.fillBlanks) {
        if (b.inputMode === 'text' || isNaN(Number(b.correct[0]))) { exact[b.id]=dec[b.id]=bad[b.id]=b.correct[0]; continue; }
        hasNumeric=true; const v=Number(b.correct[0]);
        exact[b.id]=String(v); dec[b.id]=v.toFixed(2); bad[b.id]=String(v+1.37);
      }
      check('generated-audit', q.id+' exact', fill(q.fillBlanks, exact, {ratioPairs:q.ratioPairs}));
      check('generated-audit', q.id+' decimal2dp', fill(q.fillBlanks, dec, {ratioPairs:q.ratioPairs}));
      if (hasNumeric) check('generated-audit-reject', q.id+' mutated', !fill(q.fillBlanks, bad, {ratioPairs:q.ratioPairs}));
      audited++;
    } else if (q.type === 'number' && typeof q.numericAnswer === 'number') {
      check('generated-audit', q.id+' exact', num(q.numericAnswer, String(q.numericAnswer)));
      check('generated-audit', q.id+' decimal2dp', num(q.numericAnswer, q.numericAnswer.toFixed(2)));
      check('generated-audit-reject', q.id+' mutated', !num(q.numericAnswer, String(q.numericAnswer+1.37)));
      audited++;
    }
  }
}

// ---- 6. XP credit + changelog present (v7 apology must ship with fix) ----
check('xp-credit', 'versioned credit id in source', html.includes('v7-checker-credit-2026-12-31'));
check('xp-credit', 'changelog apology credits Sid', html.includes('You were right again, Sid') && html.includes('bug bounty'));

console.log(`checker-gate: ${pass} passed, ${fail} failed (${audited} generated questions audited, ${hist.length} historical replays)`);
if (fail) { console.error('FAILURES:\n' + failures.slice(0,30).join('\n')); console.error('GATE FAIL — do not deploy'); process.exit(1); }
console.log('GATE PASS');

process.exit(0);
