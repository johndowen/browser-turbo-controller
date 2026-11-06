// Run: node prototypes/calc.test.js
// Tests the pure Plan module (parser + stats) from the prototype HTML against
// independent reference implementations and analytically known values.
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'PROTOTYPE-workout-builder-and-ride-replay.html'), 'utf8');
const pure = /<script id="pure">([\s\S]*?)<\/script>/.exec(html)[1];
const { Plan } = new Function(pure + ';return {Plan};')();

let pass = 0, fail = 0;
const near = (name, got, want, tol) => {
  const ok = Math.abs(got - want) <= tol;
  ok ? pass++ : fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + '  got ' + (+got).toFixed(3) + '  want ' + want + ' +/-' + tol);
};
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want)));
};

// ---- Independent reference: brute-force NP and TSS straight from the definitions ----
function refNP(w) {                       // 30 s simple moving average, first output at sample 30, ^4, mean, ^0.25
  const r = [];
  for (let i = 29; i < w.length; i++) { let s = 0; for (let k = i - 29; k <= i; k++) s += w[k]; r.push(s / 30); }
  return Math.pow(r.reduce((a, x) => a + x ** 4, 0) / r.length, 0.25);
}
const refTSS = (secs, np, ftp) => (secs * np * (np / ftp)) / (ftp * 3600) * 100;   // Coggan: (s x NP x IF)/(FTP x 3600) x 100

const flat = (pct, secs, ftp) => Plan.build('-' + secs + 's ' + pct + '%', ftp);

// 1. Anchors that must be exact
near('1h @100% FTP = Load 100',      flat(100, 3600, 250).stats.load, 100, 1e-9);
near('1h @50% FTP  = Load 25',       flat(50, 3600, 250).stats.load, 25, 1e-9);
near('2h @100% FTP = Load 200',      flat(100, 7200, 250).stats.load, 200, 1e-9);
near('constant power: NP = avg',     flat(80, 1800, 250).stats.np, flat(80, 1800, 250).stats.avg, 1e-9);
near('constant power: VI = 1',       flat(80, 1800, 250).stats.vi, 1, 1e-9);

// 2. The intervals.icu forum planner case: 60m 50% + 60m 100%  ->  0.8537^2 x 2h x 100 = 145.77
const mix = Plan.build('-60m 50%\n-60m 100%', 250).stats;
// Idealised step math gives 145.77; the real 30 s moving average smooths the 50->100% edge, so the exact value is a little lower.
const mixW = Plan.build('-60m 50%\n-60m 100%', 250).watts;
near('50%/100% hour each: Load equals brute-force reference', mix.load, refTSS(mixW.length, refNP(mixW), 250), 1e-9);
near('50%/100% hour each: within 0.15 of idealised 145.77 (NOT the naive 125)', mix.load, 145.77, 0.15);
eq('50%/100% hour each: whole-number display is 145 only if Load is TRUNCATED (rounding rule unverified)', Math.floor(mix.load), 145);
near('50%/100% hour each: IF ~0.853', mix.IF, 0.8537, 0.001);

// 3. Module vs brute-force reference on messy series (random, spikes, zeros)
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
for (const n of [30, 31, 90, 600, 5000]) {
  const w = Array.from({ length: n }, () => Math.round(rnd() * 400));
  w[10] = 0; w[11] = 0; w[12] = 900;
  const s = Plan.stats(w, 250);
  near('NP matches brute force (n=' + n + ')', s.np, refNP(w), 1e-6);
  near('Load matches Coggan TSS formula (n=' + n + ')', s.load, refTSS(n, refNP(w), 250), 1e-6);
}

// 4. Ramps are integrated correctly (analytic energy)
near('ramp 100-200w for 10m: 90 kJ',          Plan.build('-10m ramp 100-200w', 250).stats.kj, 90, 1e-6);
near('ramp 50-100% FTP 250 for 10m: 112.5 kJ', Plan.build('-10m ramp 50-100%', 250).stats.kj, 112.5, 1e-6);
near('ramp midpoint avg = mean of ends',       Plan.build('-10m ramp 30-90%', 280).stats.avg, 0.6 * 280, 1e-6);

// 5. Work above FTP (analytic): 10 min at 110% of 250 W = 25 W x 600 s = 15 kJ
near('Work>FTP: 10m @110% = 15 kJ', Plan.build('-10m 110%', 250).stats.kjOver, 15, 1e-9);
near('Work>FTP: nothing above FTP = 0', Plan.build('-10m 90%', 250).stats.kjOver, 0, 1e-9);

// 6. Repeats expand correctly and equal the hand-unrolled workout
const rep = Plan.build('Sets 3x\n-1m 120%\n-1m 50%', 250), unrolled = Plan.build('-1m 120%\n-1m 50%\n-1m 120%\n-1m 50%\n-1m 120%\n-1m 50%', 250);
eq('repeat 3x == unrolled series', rep.watts, unrolled.watts);
near('repeat 3x == unrolled Load', rep.stats.load, unrolled.stats.load, 1e-9);
eq('"5x8 threshold" is a label, not a repeat', Plan.parse('5x8 threshold\n-8m 98%').steps.length, 1);
eq('"Sets" then "10x" keeps label "Sets"', Plan.parse('Sets\n10x\n-20s 150%').steps[0].label, 'Sets');
eq('blank line ends a repeat block', Plan.parse('2x\n-1m 100%\n\n-1m 50%').steps.map(s => s.dur), [60, 60, 60]);

// 7. Absolute watts vs percent resolve to the same series
eq('250w at FTP 250 == 100%', Plan.build('-5m 250w', 250).watts, Plan.build('-5m 100%', 250).watts);
eq('combined duration 1m30s', Plan.build('-1m30s 100%', 250).total, 90);

// 8. Zones (checked against the intervals.icu screenshot: 55% is Z1, 68% Z2, 98% Z4)
eq('zoneOf boundaries', [55, 56, 75, 76, 90, 91, 105, 106, 120, 121, 150, 151].map(Plan.zoneOf), [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);

// 9. Errors
eq('bad duration reported with line', Plan.parse('-3 min 100%').errors.map(e => e.ln), [1]);
eq('letter O in target reported', Plan.parse('-5m 6O%').errors.length, 1);
eq('empty text is an error', Plan.parse('').errors.length, 1);

// 10. Sanity against the intervals.icu screenshot. The block percentages are my RECONSTRUCTION
//     (fitted to zone times / kJ / NP), so this is a consistency check, not an independent proof.
const shot = Plan.build('Warmup\n-10m ramp 30-90%\n\n-2m 68%\n\nMain\n-8m 98%\n-4m 55%\n\n-8m 99%\n-4m 55%\n\n-8m 100%\n-4m 55%\n\n-8m 101%\n-4m 55%\n\n-8m 101%\n-4m 55%\n\n-1m ramp 55-30%', 275).stats;
near('screenshot: duration 73:00', shot.n, 4380, 0);
near('screenshot: NP 242 W',  shot.np, 242, 1.5);
near('screenshot: Avg 220 W', shot.avg, 220, 1.5);
near('screenshot: Load 94',   shot.load, 94, 1);
near('screenshot: Work 963 kJ', shot.kj, 963, 8);

// 11. Documented edge: under 30 s there is no 30 s window; NP falls back to average power
near('<30 s: NP falls back to avg', flat(100, 20, 250).stats.np, 250, 1e-9);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
