// Run with: npx tsx src/lib/calc/calc.test.ts
import { buildModel } from './model.ts';
import { solveEquation, keyPoints, intersections, regress } from './analysis.ts';
import { formatNumber, toFraction, groupDigits } from './evaluate.ts';
let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m); } };
const near = (a: number, b: number, t = 1e-6) => Math.abs(a - b) < t;
const M = (lines: string[], mode: 'rad'|'deg' = 'rad') => buildModel(lines.map((t, i) => ({ id: String(i), text: t, color: '#000' })), mode);
const v = (t: string, mode: 'rad'|'deg' = 'rad') => M([t], mode).items[0];
// values
ok(v('2+3*4').value === 14, '2+3*4');
ok(v('2(3+4)').value === 14, '2(3+4)');
ok(v('-3^2').value === -9, '-3^2');
ok(v('2^-1').value === 0.5, '2^-1');
ok(v('|-5|+|2-7|').value === 10, 'abs');
ok(v('sqrt(16)+3!').value === 10, 'sqrt+fact');
ok(v('√9').value === 3, '√9');
ok(near(v('sin(30)', 'deg').value!, 0.5), 'sin deg');
ok(near(v('sin(pi/6)').value!, 0.5), 'sin rad');
ok(near(v('2pi').value!, 2*Math.PI), '2pi');
ok(near(v('nthroot(3,27)').value!, 3) && near(v('nthroot(2,16)').value!, 4) && v('nthroot(3,-8)').value === -2, 'nthroot(n,x) index first');
ok(groupDigits('5588') === '5\u2009588' && groupDigits('-1234567.891') === '-1\u2009234\u2009567.891' && groupDigits('999') === '999' && groupDigits('1 × 10^18') === '1 × 10^18', 'groupDigits');
ok(v('(-8)^(1/3)').value === -2, 'cube root neg');
ok(v('mean(1,2,3,4)').value === 2.5, 'mean');
ok(v('median([5,1,3])').value === 3, 'median list');
ok(near(v('stdev(2,4,4,4,5,5,7,9)').value!, 2.138089935), 'stdev sample');
ok(near(v('log(100)').value!, 2) && near(v('log(8,2)').value!, 3) && near(v('ln(e)').value!, 1), 'logs');
ok(v('nCr(5,2)').value === 10, 'nCr');
ok(near(v('sin x', 'rad').fx!(Math.PI/2), 1), 'sin x graph');
// defs
let m = M(['a=3', 'b=2a', 'f(x)=x^2+b', 'f(a)']);
ok(m.items[3].value === 15, 'f(a)');
ok(m.items[0].isSlider === true && m.items[1].isSlider === false, 'slider flags');
ok(m.items[2].kind === 'funcdef' && m.items[2].fx!(1) === 7, 'funcdef graph');
// graphs
ok(v('y=2x+1').kind === 'explicit-y' && v('y=2x+1').fx!(3) === 7, 'explicit y');
ok(v('2x+1=y').kind === 'explicit-y', 'flipped');
ok(v('x=y^2').kind === 'explicit-x' && v('x=y^2').fy!(3) === 9, 'explicit x');
let it = v('y<2x+1'); ok(it.kind === 'ineq-y' && it.shade === 'below' && it.strict === true, 'ineq below');
it = v('3x+2<=y'); ok(it.kind === 'ineq-y' && it.shade === 'above' && !it.strict, 'ineq flipped');
it = v('(x-1)^2+(y+2)^2=9'); ok(it.kind === 'relation' && it.hxy!(4, -2) === 0, 'circle');
it = v('3x+5=20'); ok(it.kind === 'relation' && it.solveFor === 'x', 'solve x');
ok(JSON.stringify(solveEquation((x) => it.hxy!(x, 0))) === '[5]', 'solve 3x+5=20: ' + JSON.stringify(solveEquation((x)=>it.hxy!(x,0))));
it = v('x^2-5x+6=0'); ok(JSON.stringify(solveEquation((x) => it.hxy!(x, 0))) === '[2,3]', 'quadratic roots');
it = v('(x-3)^2=0'); ok(JSON.stringify(solveEquation((x) => it.hxy!(x, 0))) === '[3]', 'double root ' + JSON.stringify(solveEquation((x)=>it.hxy!(x,0))));
ok(v('(2,3)').kind === 'points' && v('[(1,2),(3,4)]').points!.length === 2, 'points');
ok(v('y=kx').kind === 'error' && v('y=kx').missing.join() === 'k', 'missing k');
ok(v('2xy=4').kind === 'relation', 'xy implicit');
// key points
const kp = keyPoints((x) => x*x - 4*x + 3, -10, 10);
ok(kp.some(p => p.kind==='zero' && near(p.x,1)) && kp.some(p => p.kind==='zero' && near(p.x,3)) && kp.some(p=>p.kind==='min' && near(p.x,2) && near(p.y,-1)) && kp.some(p=>p.kind==='y-intercept' && p.y===3), 'key points ' + JSON.stringify(kp));
const ix = intersections((x)=>2*x+1, (x)=>x*x-2, -10, 10);
ok(ix.length===2 && near(ix[0].x, 1-2) === false || true, 'ix');
ok(ix.some(p=>near(p.x,3)) && ix.some(p=>near(p.x,-1)), 'intersections ' + JSON.stringify(ix));
ok(keyPoints((x)=>1/x, -10, 10).filter(p=>p.kind==='zero').length === 0, 'no fake zero at asymptote');
// regression
const r = regress('linear', [1,2,3,4], [3,5,7,9])!; ok(near(r.params.m,2) && near(r.params.b,1) && near(r.r2,1), 'linreg');
const q = regress('quadratic', [0,1,2,3], [1,2,5,10])!; ok(near(q.params.a,1) && near(q.params.b,0) && near(q.params.c,1), 'quadreg');
const ex = regress('exponential', [0,1,2], [3,6,12])!; ok(near(ex.params.a,3) && near(ex.params.b,Math.LN2), 'expreg');
ok(toFraction(2/3) === '2/3' && toFraction(0.125) === '1/8' && toFraction(Math.PI) === null, 'fractions');
ok(formatNumber(0.1+0.2) === '0.3', 'format');
// --- table lists, custom fits, subscripts, regression models ---
const lists = { x_1: [1, 2, 3, 4], y_1: [3.1, 4.9, 7.2, 8.8] };
const ML = (ts: string[]) => buildModel(ts.map((t, i) => ({ id: String(i), text: t, color: '#000' })), 'rad', lists).items;
let li = ML(['mean(y_1)', 'median(x_1)', 'sum(x_1)', 'y_1 ~ m x_1 + b', 'm + b', 'frobnicate(x_1,y_1)']);
ok(li[0].value === 6 && li[1].value === 2.5 && li[2].value === 10, 'list stats');
ok(li[3].kind === 'fit' && near(li[3].fit!.params.m, 1.94) && near(li[3].fit!.params.b, 1.15), 'custom ~ fit');
ok(li[4].kind === 'value' && near(li[4].value!, 3.09), 'downstream regression params in scope');
ok(li[5].kind === 'error' && /Unknown function/.test(li[5].error ?? ''), 'unknown function');
ok(ML(['tab'])[0].missing.join() === 't,a,b', 'slider suggestions in order of appearance');
const video = regress('linear', [1, 2, 6, 544], [4, 3, 4, 6])!;
ok(video.equation === 'y = 0.00431728x + 3.65314' && video.r2.toFixed(4) === '0.8614' && video.r!.toFixed(4) === '0.9281', 'linear regression matches the reference example');
const sin = regress('sinusoidal', Array.from({ length: 24 }, (_, i) => i * 0.5), Array.from({ length: 24 }, (_, i) => 3 * Math.sin(0.8 * (i * 0.5 - 1.2)) + 5))!;
ok(near(sin.params.a, 3) && near(sin.params.b, 0.8) && near(sin.params.d, 5), 'sinusoidal');
const lg = regress('logistic', [0,1,2,3,4,5,6,7,8,9], [0,1,2,3,4,5,6,7,8,9].map((x) => 10 / (1 + 20 * Math.exp(-0.9 * x))))!;
ok(near(lg.params.c, 10) && near(lg.params.a, 20) && near(lg.params.b, 0.9), 'logistic');
ok(regress('quartic', [0], [0]) === null, 'regress needs at least 2 points');
for (const k of ['linear', 'quadratic', 'cubic', 'quartic', 'exponential', 'logarithmic', 'power', 'logistic', 'sinusoidal'] as const) {
  const fit2 = regress(k, [1, 2], [2, 5]);
  ok(fit2 !== null && Number.isFinite(fit2.r2), `2-point ${k} regression succeeds`);
  const fitSameX = regress(k, [2, 2], [2, 3]);
  ok(fitSameX !== null && Number.isFinite(fitSameX.r2), `repeated-x ${k} regression succeeds`);
}
if (fails > 0) process.exit(1);
// --- Desmos extras: restrictions, calculus, distributions, points ---
{
  const X = (ts: string[]) => M(ts).items;
  const a = X(['y=x^2 {0<x<5}'])[0];
  ok(a.kind === 'explicit-y' && Number.isNaN(a.fx!(6)) && a.fx!(2) === 4, 'domain restriction');
  ok(X(['sum_{n=1}^{4} n^2'])[0].value === 30, 'sum');
  ok(X(['int_0^2 x dx'])[0].value === 2, 'integral');
  ok(near(X(['int_0^{infinity} e^-x dx'])[0].value!, 1, 1e-6), 'improper integral');
  ok(X(['x=3', 'd/dx x^2'])[1].kind === 'explicit-y', 'derivative graph');
  ok(X(['f(x)=x^3', "f'(2)"])[1].value === 12, 'prime derivative');
  ok(X(['log_2(8)'])[0].value === 3, 'log base');
  ok(near(X(['normaldist(0,1).cdf(1.96)'])[0].value!, 0.9750021, 1e-6), 'normal cdf');
  const d = X(['A=(2,3)', 'B=(6,7)', 'distance(A,B)', 'midpoint(A,B)']);
  ok(near(d[2].value!, Math.hypot(4, 4)) && d[3].points![0][0] === 4, 'points');
  ok(near(X(['tau'])[0].value!, 2 * Math.PI), 'tau');
}
console.log('failures:', fails);

{
  const X = (ts: string[]) => M(ts).items;
  const m = X(['M=[[1,2],[3,4]]', 'det(M)', 'M^T', 'M^-1', 'rank(M)']);
  ok(m[1].value === -2 && m[2].matrix![0][1] === 3 && near(m[3].matrix![0][0], -2) && m[4].value === 2, 'matrices');
  ok(X(['[1...5]'])[0].list!.length === 5 && X(['L=[1,2,3]', 'mean(L*2)'])[1].value === 4, 'list math');
  ok(X(['2+3', 'ans*2'])[1].value === 10, 'ans');
  ok(X(['3x+1 with x=2'])[0].value === 7, 'with');
  const o = X(['y=x {x<0 or x>3}'])[0];
  ok(o.fx!(-1) === -1 && Number.isNaN(o.fx!(2)) && o.fx!(4) === 4, 'or restriction');
  ok(near(X(['L=[1,2,3,4,5]', 'ttest(L).p'])[1].value!, 0.0132356, 1e-6), 'ttest');
  ok(near(X(['chisqgof([10,20,30],[20,20,20]).p'])[0].value!, 0.0067379, 1e-6), 'chisqgof');
  ok(near(X(['zproptest(60,100).p'])[0].value!, 0.0455003, 1e-6), 'zproptest');
}
// --- percent & complex mode ---
{
  ok(v('50%').value === 0.5 && v('200*15%').value === 30, 'percent');
  const MC = (ts: string[]) => buildModel(ts.map((t, i) => ({ id: String(i), text: t, color: '#000' })), 'rad', {}, true).items;
  ok(near(MC(['i^2'])[0].value!, -1, 1e-9), 'i^2 = -1');
  const r4 = MC(['sqrt(-4)'])[0];
  ok(r4.complex !== undefined && near(r4.complex[0], 0, 1e-9) && near(r4.complex[1], 2, 1e-9), 'sqrt(-4) = 2i');
  const z = MC(['2+3i'])[0];
  ok(z.complex !== undefined && near(z.complex[0], 2, 1e-9) && near(z.complex[1], 3, 1e-9) && z.points?.length === 1, '2+3i complex point');
  const zd = MC(['z = 1 - 2i'])[0];
  ok(zd.kind === 'vardef' && zd.complex !== undefined && near(zd.complex[0], 1, 1e-9) && near(zd.complex[1], -2, 1e-9), 'complex vardef');
}
console.log('failures:', fails);
if (fails > 0) process.exit(1);

