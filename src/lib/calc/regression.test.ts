import test from 'node:test';
import { strictEqual, ok } from 'node:assert';
import { buildModel, type ModelItem } from './model.ts';
import { curvesFrom } from './intersect.ts';

const M = (lines: string[], lists: Record<string, number[]> = {}, complexMode = false): ModelItem[] =>
  buildModel(
    lines.map((t, i) => ({ id: String(i), text: t, color: '#000' })),
    'rad',
    lists,
    complexMode
  ).items;

const near = (a: number, b: number, eps = 1e-4) => Math.abs(a - b) <= eps;

test('1. single-parameter regressions (Y ~ 2, m ~ 9, 5k ~ 5, 5k ~ 3, 3a + 2 ~ 11)', () => {
  const rY = M(['Y ~ 2'])[0];
  strictEqual(rY.kind, 'fit');
  strictEqual(rY.fit!.params.Y, 2);
  strictEqual(rY.fit!.rmse, 0);
  strictEqual(rY.fx, undefined);

  const rM = M(['m ~ 9'])[0];
  strictEqual(rM.kind, 'fit');
  strictEqual(rM.fit!.params.m, 9);
  strictEqual(rM.fit!.rmse, 0);

  const r5k5 = M(['5k ~ 5'])[0];
  strictEqual(r5k5.kind, 'fit');
  strictEqual(r5k5.fit!.params.k, 1);
  strictEqual(r5k5.fit!.rmse, 0);

  const r1 = M(['5k ~ 3'])[0];
  strictEqual(r1.kind, 'fit');
  ok(near(r1.fit!.params.k, 0.6), `Expected k=0.6, got ${r1.fit?.params.k}`);
  strictEqual(r1.fit!.rmse, 0);
  ok(near(r1.fit!.residuals[0], 0));

  const r3 = M(['3a + 2 ~ 11'])[0];
  strictEqual(r3.kind, 'fit');
  strictEqual(r3.fit!.params.a, 3);
  strictEqual(r3.fit!.rmse, 0);

  const r4 = M(['2m+5 ~ 15'])[0];
  strictEqual(r4.kind, 'fit');
  strictEqual(r4.fit!.params.m, 5);

  const r5 = M(['4p-8 ~ 0'])[0];
  strictEqual(r5.kind, 'fit');
  strictEqual(r5.fit!.params.p, 2);

  const r6 = M(['-2k ~ 8'])[0];
  strictEqual(r6.kind, 'fit');
  strictEqual(r6.fit!.params.k, -4);

  const r7 = M(['0.5a ~ 3'])[0];
  strictEqual(r7.kind, 'fit');
  strictEqual(r7.fit!.params.a, 6);

  const rSub = M(['x_1 ~ 56'])[0];
  strictEqual(rSub.kind, 'fit');
  strictEqual(rSub.fit!.params.x_1, 56);
});

test('2. multiple parameters & nonlinear scalar optimization', () => {
  const r1 = M(['(k - 2)^2 ~ 0'])[0];
  strictEqual(r1.kind, 'fit');
  ok(near(r1.fit!.params.k, 2));
  strictEqual(r1.fit!.rmse, 0);

  const lists = {
    x_1: [1, 2, 3, 4],
    y_1: [4, 7, 10, 13],
  };
  const r2 = M(['y_1 ~ m x_1 + b'], lists)[0];
  strictEqual(r2.kind, 'fit');
  ok(near(r2.fit!.params.m, 3));
  ok(near(r2.fit!.params.b, 1));
});

test('3. constant regression (table constant & scalar constant)', () => {
  const lists = {
    x_1: [1, 2, 3, 4],
    y_1: [4, 6, 8, 10],
  };
  const fit = M(['y_1 ~ c'], lists)[0];
  strictEqual(fit.kind, 'fit');
  ok(near(fit.fit!.params.c, 7)); // mean of [4,6,8,10]
  ok(near(fit.fit!.rmse, Math.sqrt(5)));
});

test('4. linear regression (y_1 ~ mx_1 + b with RMSE, r², r, fx)', () => {
  const lists = {
    x_1: [1, 2, 3, 4, 5],
    y_1: [3, 5, 7, 9, 11],
  };
  const items = M(['y_1 ~ m x_1 + b', 'm + b'], lists);

  const fit = items[0];
  strictEqual(fit.kind, 'fit');
  ok(near(fit.fit!.params.m, 2));
  ok(near(fit.fit!.params.b, 1));
  strictEqual(fit.fit!.rmse, 0);
  strictEqual(fit.fit!.r2, 1);
  strictEqual(fit.fit!.r, 1);
  ok(fit.fx !== undefined);
  ok(near(fit.fx(3), 7));

  const row2 = items[1];
  strictEqual(row2.kind, 'value');
  ok(near(row2.value!, 3));

  // Negative slope check: r should be -1
  const neg = M(['y_1 ~ m x_1 + b'], { x_1: [1, 2, 3], y_1: [6, 4, 2] })[0];
  strictEqual(neg.kind, 'fit');
  strictEqual(neg.fit!.r, -1);
});

test('5. polynomial regression (y_1 ~ a x_1^2 + b x_1 + c)', () => {
  const lists = {
    x_1: [0, 1, 2, 3],
    y_1: [1, 4, 9, 16], // y = (x+1)^2 = x^2 + 2x + 1
  };
  const items = M(['y_1 ~ a x_1^2 + b x_1 + c'], lists);
  const fit = items[0];
  strictEqual(fit.kind, 'fit');
  ok(near(fit.fit!.params.a, 1));
  ok(near(fit.fit!.params.b, 2));
  ok(near(fit.fit!.params.c, 1));
  strictEqual(fit.fit!.rmse, 0);
  strictEqual(fit.fit!.r2, 1);
  ok(near(fit.fx!(4), 25));
});

test('6. exponential & power regression (y_1 ~ a*e^(bx_1), a b^x_1, a x_1^b)', () => {
  const listsExp = {
    x_1: [0, 1, 2, 3],
    y_1: [3, 3 * Math.exp(0.5), 3 * Math.exp(1), 3 * Math.exp(1.5)],
  };
  const fitE = M(['y_1 ~ a*e^(bx_1)'], listsExp)[0];
  strictEqual(fitE.kind, 'fit');
  ok(near(fitE.fit!.params.a, 3, 1e-3), `Expected a=3, got ${fitE.fit!.params.a}`);
  ok(near(fitE.fit!.params.b, 0.5, 1e-3), `Expected b=0.5, got ${fitE.fit!.params.b}`);
  ok(near(fitE.fit!.rmse, 0, 1e-4));

  const fitB = M(['y_1 ~ a b^x_1'], { x_1: [0, 1, 2, 3], y_1: [2, 6, 18, 54] })[0];
  strictEqual(fitB.kind, 'fit');
  ok(near(fitB.fit!.params.a, 2));
  ok(near(fitB.fit!.params.b, 3));
  strictEqual(fitB.fit!.rmse, 0);

  const fitPow = M(['y_1 ~ a x_1^b'], { x_1: [1, 2, 3, 4], y_1: [3, 12, 27, 48] })[0];
  strictEqual(fitPow.kind, 'fit');
  ok(near(fitPow.fit!.params.a, 3));
  ok(near(fitPow.fit!.params.b, 2));
  strictEqual(fitPow.fit!.rmse, 0);
});

test('7. invalid parameter names (defined functions, already defined variables)', () => {
  const itemsFn = M(['f(x) = x^2', 'f ~ 2']);
  strictEqual(itemsFn[1].kind, 'error');
  ok(/defined as a function/i.test(itemsFn[1].error ?? ''));

  const itemsSlider = M(['a = 2', 'a ~ 5']);
  strictEqual(itemsSlider[1].kind, 'error');
  ok(/already defined/i.test(itemsSlider[1].error ?? ''));

  // Using an already defined slider alongside an unknown parameter should hold the slider fixed
  const itemsMixed = M(['a = 2', 'a*k ~ 10']);
  strictEqual(itemsMixed[1].kind, 'fit');
  strictEqual(itemsMixed[1].fit!.params.k, 5);
});

test('8. reserved identifiers (x ~ 2, 2x ~ 10, y ~ 1, theta ~ 1, e ~ 2, pi ~ 3, complex i ~ 2)', () => {
  const rx = M(['x ~ 2'])[0];
  strictEqual(rx.kind, 'error');
  ok(/'x' may not be used as a regression parameter/i.test(rx.error ?? ''));

  const r2x = M(['2x ~ 10'])[0];
  strictEqual(r2x.kind, 'error');
  ok(/'x' may not be used as a regression parameter/i.test(r2x.error ?? ''));

  const ry = M(['y ~ 1'])[0];
  strictEqual(ry.kind, 'error');
  ok(/'y' may not be used as a regression parameter/i.test(ry.error ?? ''));

  const rt = M(['theta ~ 1'])[0];
  strictEqual(rt.kind, 'error');
  ok(/may not be used as a regression parameter/i.test(rt.error ?? ''));

  const re = M(['e ~ 2'])[0];
  strictEqual(re.kind, 'error');
  ok(/built-in constant/i.test(re.error ?? ''));

  const rpi = M(['pi ~ 3'])[0];
  strictEqual(rpi.kind, 'error');
  ok(/built-in constant/i.test(rpi.error ?? ''));

  const ri = M(['i ~ 2'], {}, true)[0];
  strictEqual(ri.kind, 'error');
  ok(/imaginary unit/i.test(ri.error ?? ''));
});

test('9. uppercase vs lowercase identifier sensitivity (Y ~ 2, X ~ 4, E ~ 5, M ~ 7 accepted)', () => {
  const items = M(['y ~ 1', 'Y ~ 2', 'X ~ 4', 'E ~ 5', 'M ~ 7', 'PI ~ 7']);
  strictEqual(items[0].kind, 'error');
  strictEqual(items[1].kind, 'fit');
  strictEqual(items[1].fit!.params.Y, 2);
  strictEqual(items[2].kind, 'fit');
  strictEqual(items[2].fit!.params.X, 4);
  strictEqual(items[3].kind, 'fit');
  strictEqual(items[3].fit!.params.E, 5);
  strictEqual(items[4].kind, 'fit');
  strictEqual(items[4].fit!.params.M, 7);
  // PI must NOT match lowercase constant pi; case-sensitive split yields P * I (2 parameters -> underdetermined)
  strictEqual(items[5].kind, 'error');
  ok(/Too many parameters/i.test(items[5].error ?? ''));
});

test('10. missing data handling (empty lists, NaN values, incomplete expressions)', () => {
  const emptyList = M(['y_1 ~ m x_1 + b'], { x_1: [], y_1: [] })[0];
  strictEqual(emptyList.kind, 'error');
  ok(/Missing data/i.test(emptyList.error ?? ''));

  const allNaN = M(['y_1 ~ m x_1 + b'], { x_1: [NaN, NaN], y_1: [1, 2] })[0];
  strictEqual(allNaN.kind, 'error');
  ok(/Missing or invalid data/i.test(allNaN.error ?? ''));

  // Partial NaNs are filtered cleanly
  const partialNaN = M(['y_1 ~ m x_1 + b'], { x_1: [1, NaN, 2, 3], y_1: [2, 99, 4, 6] })[0];
  strictEqual(partialNaN.kind, 'fit');
  ok(near(partialNaN.fit!.params.m, 2));
  ok(near(partialNaN.fit!.params.b, 0));

  const incomplete = M(['5k ~'])[0];
  strictEqual(incomplete.kind, 'error');
});

test('11. invalid data types (points, matrices, point variables, mismatched lengths)', () => {
  const ptLit = M(['(1, 2) ~ k'])[0];
  strictEqual(ptLit.kind, 'error');
  ok(/Invalid data type/i.test(ptLit.error ?? ''));

  const matLit = M(['[[1, 2], [3, 4]] ~ k'])[0];
  strictEqual(matLit.kind, 'error');
  ok(/Invalid data type/i.test(matLit.error ?? ''));

  const ptVar = M(['A = (1, 2)', 'A ~ k'])[1];
  strictEqual(ptVar.kind, 'error');
  ok(/Invalid data type/i.test(ptVar.error ?? ''));

  const mismatch = M(['y_1 ~ m x_1 + b'], { x_1: [1, 2, 3], y_1: [2, 4] })[0];
  strictEqual(mismatch.kind, 'error');
  ok(/Mismatched data lengths/i.test(mismatch.error ?? ''));
});

test('12. underdetermined regressions (a + b ~ 10, 1 point linear)', () => {
  const r1 = M(['a + b ~ 10'])[0];
  strictEqual(r1.kind, 'error');
  ok(/Too many parameters/i.test(r1.error ?? ''));

  const r2 = M(['2a + 3b ~ 12'])[0];
  strictEqual(r2.kind, 'error');
  ok(/Too many parameters/i.test(r2.error ?? ''));

  const r3 = M(['y_1 ~ m x_1 + b'], { x_1: [1], y_1: [3] })[0];
  strictEqual(r3.kind, 'error');
  ok(/Too many parameters/i.test(r3.error ?? ''));
});

test('13. singular & non-identifiable regressions', () => {
  const zeroCoeff = M(['0*k ~ 5'])[0];
  strictEqual(zeroCoeff.kind, 'error');
  ok(/singular/i.test(zeroCoeff.error ?? ''));

  const sameCol = M(['y_1 ~ m x_1 + b'], { x_1: [2, 2, 2], y_1: [1, 2, 3] })[0];
  strictEqual(sameCol.kind, 'error');
  ok(/singular/i.test(sameCol.error ?? ''));

  const collinear = M(['y_1 ~ a*x_1 + b*x_1'], { x_1: [1, 2, 3], y_1: [2, 4, 6] })[0];
  strictEqual(collinear.kind, 'error');
  ok(/singular/i.test(collinear.error ?? ''));

  const nonlinearCollinear = M(['y_1 ~ a*b*x_1'], { x_1: [1, 2, 3], y_1: [6, 12, 18] })[0];
  strictEqual(nonlinearCollinear.kind, 'error');
  ok(/singular|non-identifiable/i.test(nonlinearCollinear.error ?? ''));
});

test('14. equality vs regression & recalculation after data changes', () => {
  const eq = M(['5k = 3'])[0];
  strictEqual(eq.kind, 'error');
  ok(/Define k/i.test(eq.error ?? ''));

  const pass1 = M(['y_1 ~ m x_1 + b'], { x_1: [1, 2, 3], y_1: [3, 5, 7] })[0];
  const pass2 = M(['y_1 ~ m x_1 + b'], { x_1: [1, 2, 3], y_1: [5, 8, 11] })[0];
  strictEqual(pass1.kind, 'fit');
  strictEqual(pass2.kind, 'fit');
  ok(near(pass1.fit!.params.m, 2));
  ok(near(pass2.fit!.params.m, 3));
  ok(near(pass2.fx!(10), 32));
});

test('15. multiple regressions, sequential residualIndex, upstream & downstream scope', () => {
  const lists = {
    x_1: [1, 2, 3, 4],
    y_1: [2, 4, 6, 8],
  };
  const items = M([
    'y = m x + b', // upstream graph using fitted parameters from row 4
    'y ~ 1', // error: reserved variable
    'Y ~ 2', // valid #1 -> residualIndex = 1
    'm_2 ~ 9', // valid #2 -> residualIndex = 2
    'y_1 ~ m x_1 + b', // valid #3 -> residualIndex = 3
    'mean(e_3)', // downstream reference to residual list e_3
  ], lists);

  // Upstream row resolved using fitted m=2, b=0
  strictEqual(items[0].kind, 'explicit-y');
  ok(near(items[0].fx!(5), 10));

  strictEqual(items[1].kind, 'error');

  strictEqual(items[2].kind, 'fit');
  strictEqual(items[2].fit!.residualIndex, 1);

  strictEqual(items[3].kind, 'fit');
  strictEqual(items[3].fit!.residualIndex, 2);

  strictEqual(items[4].kind, 'fit');
  strictEqual(items[4].fit!.residualIndex, 3);
  ok(near(items[4].fit!.params.m, 2));
  ok(near(items[4].fit!.params.b, 0));

  strictEqual(items[5].kind, 'value');
  ok(near(items[5].value!, 0));
});

test('A. function-based linear regression (f(x) = mx + b, f(x) ~ y_1, y_1 ~ f(x), f(x_1) ~ y_1, multi-table)', () => {
  const lists = { x_1: [1, 2], y_1: [5, 9] };
  for (const regExpr of ['f(x) ~ y_1', 'y_1 ~ f(x)', 'f(x_1) ~ y_1']) {
    const items = M(['f(x) = m x + b', regExpr], lists);
    strictEqual(items[0].kind, 'funcdef', `${regExpr} -> row 0 funcdef`);
    strictEqual(items[1].kind, 'fit', `${regExpr} -> row 1 fit`);
    ok(near(items[1].fit!.params.m, 4), `${regExpr}: m=4, got ${items[1].fit!.params.m}`);
    ok(near(items[1].fit!.params.b, 1), `${regExpr}: b=1, got ${items[1].fit!.params.b}`);
    strictEqual(items[1].fit!.rmse, 0);
    strictEqual(items[1].fit!.targetFunc, 'f');
    strictEqual(items[1].suppressGraph, true);
    ok(near(items[0].fx!(5), 21));
  }

  // Multi-table: f(x) ~ y_2 pairs with x_2, y_2
  const multi = M(
    ['f(x) = m x + b', 'f(x) ~ y_2'],
    { x_1: [1, 2], y_1: [5, 9], x_2: [1, 2, 3], y_2: [10, 15, 20] }
  );
  strictEqual(multi[1].kind, 'fit');
  ok(near(multi[1].fit!.params.m, 5));
  ok(near(multi[1].fit!.params.b, 5));
  strictEqual(multi[1].fit!.table, 2);
});

test('B. function-based quadratic, cubic, exponential, logarithmic, reciprocal & composed models', () => {
  // Quadratic: y = x^2 - 2x + 1
  const quad = M(['f(x) = a x^2 + b x + c', 'f(x) ~ y_1'], { x_1: [0, 1, 2, 3], y_1: [1, 0, 1, 4] });
  strictEqual(quad[1].kind, 'fit');
  ok(near(quad[1].fit!.params.a, 1));
  ok(near(quad[1].fit!.params.b, -2));
  ok(near(quad[1].fit!.params.c, 1));
  strictEqual(quad[1].fit!.rmse, 0);

  // Cubic: y = x^3 - x + 2
  const cubic = M(
    ['f(x) = a x^3 + b x^2 + c x + d', 'f(x) ~ y_1'],
    { x_1: [-1, 0, 1, 2], y_1: [2, 2, 2, 8] }
  );
  strictEqual(cubic[1].kind, 'fit');
  ok(near(cubic[1].fit!.params.a, 1));
  ok(near(cubic[1].fit!.params.b, 0));
  ok(near(cubic[1].fit!.params.c, -1));
  ok(near(cubic[1].fit!.params.d, 2));

  // Exponential: y = 3 * 2^x and y = 2 * e^(0.5x)
  const expB = M(['f(x) = a * b^x', 'f(x) ~ y_1'], { x_1: [0, 1, 2, 3], y_1: [3, 6, 12, 24] });
  strictEqual(expB[1].kind, 'fit');
  ok(near(expB[1].fit!.params.a, 3));
  ok(near(expB[1].fit!.params.b, 2));

  const expE = M(
    ['f(x) = a * e^(b x)', 'f(x) ~ y_1'],
    { x_1: [0, 1, 2, 3], y_1: [2, 2 * Math.exp(0.5), 2 * Math.exp(1), 2 * Math.exp(1.5)] }
  );
  strictEqual(expE[1].kind, 'fit');
  ok(near(expE[1].fit!.params.a, 2, 1e-3));
  ok(near(expE[1].fit!.params.b, 0.5, 1e-3));

  // Logarithmic: y = 3 * ln(x) + 2
  const logFit = M(
    ['f(x) = a * ln(x) + b', 'f(x) ~ y_1'],
    { x_1: [1, Math.E, Math.E ** 2], y_1: [2, 5, 8] }
  );
  strictEqual(logFit[1].kind, 'fit');
  ok(near(logFit[1].fit!.params.a, 3));
  ok(near(logFit[1].fit!.params.b, 2));

  // Reciprocal: y = 6/x + 1
  const recFit = M(
    ['f(x) = a / x + b', 'f(x) ~ y_1'],
    { x_1: [1, 2, 3, 6], y_1: [7, 4, 3, 2] }
  );
  strictEqual(recFit[1].kind, 'fit');
  ok(near(recFit[1].fit!.params.a, 6));
  ok(near(recFit[1].fit!.params.b, 1));

  // Transitive parameters across composed functions: g(x) = f(x) + c where f(x) = mx
  const compFit = M(
    ['f(x) = m x', 'g(x) = f(x) + c', 'g(x) ~ y_1'],
    { x_1: [1, 2, 3], y_1: [5, 8, 11] }
  );
  strictEqual(compFit[2].kind, 'fit');
  ok(near(compFit[2].fit!.params.m, 3));
  ok(near(compFit[2].fit!.params.c, 2));
});

test('C & D. function evaluation, composition, dependent updates, and domain restrictions', () => {
  const evalItems = M([
    'f(x) = x^2 + 3x + 2',
    'g(x) = 2x + 5',
    'h(x) = f(x) + g(x)',
    'f(2)',
    'f(-3)',
    'h(1)',
  ]);
  strictEqual(evalItems[0].kind, 'funcdef');
  strictEqual(evalItems[3].value, 12);
  strictEqual(evalItems[4].value, 2);
  strictEqual(evalItems[5].value, 13); // (1+3+2) + (2+5)

  const comp = M([
    'f(x) = x^2',
    'g(x) = f(x + 2)',
    'h(x) = f(f(x))',
    'g(3)',
    'h(2)',
    'f(2) + f(4)',
  ]);
  strictEqual(comp[3].value, 25);
  strictEqual(comp[4].value, 16);
  strictEqual(comp[5].value, 20);

  // Domain restrictions enforced across direct calls and compositions
  const restricted = M([
    'p(x) = x^2 {x > 0}',
    'q(x) = p(x - 2)',
    'p(-2)',
    'p(3)',
    'q(1)',
    'q(5)',
  ]);
  ok(Number.isNaN(restricted[0].fx!(-2)));
  strictEqual(restricted[0].fx!(3), 9);
  strictEqual(restricted[2].kind, 'error'); // p(-2) is undefined
  strictEqual(restricted[3].value, 9);
  strictEqual(restricted[4].kind, 'error'); // q(1) = p(-1) is undefined
  strictEqual(restricted[5].value, 9); // q(5) = p(3) = 9
});

test('E. post-regression evaluation, composition, single curve, and reactive updates', () => {
  const lists1 = { x_1: [1, 2], y_1: [5, 9] };
  const items1 = M(['f(x) = m x + b', 'f(x) ~ y_1', 'f(5)', 'g(x) = f(x - 2)', 'g(5)'], lists1);
  strictEqual(items1[1].kind, 'fit');
  strictEqual(items1[2].value, 21);
  strictEqual(items1[4].value, 13); // f(3) = 4*3 + 1 = 13

  // curvesFrom should emit only ONE curve for f(x), not duplicate curves for f(x) and f(x) ~ y_1
  const curves = curvesFrom(items1.slice(0, 2));
  strictEqual(curves.length, 1);
  strictEqual(curves[0].id, '0');

  // Updating table data updates fitted parameters and downstream f(5)
  const lists2 = { x_1: [1, 2], y_1: [7, 12] }; // y = 5x + 2
  const items2 = M(['f(x) = m x + b', 'f(x) ~ y_1', 'f(5)'], lists2);
  ok(near(items2[1].fit!.params.m, 5));
  ok(near(items2[1].fit!.params.b, 2));
  strictEqual(items2[2].value, 27);
});

test('F. error handling (missing columns, empty data, undefined functions, circular deps, arity)', () => {
  // Empty dataset in function regression
  const empty = M(['f(x) = m x + b', 'f(x) ~ y_1'], { x_1: [], y_1: [] });
  strictEqual(empty[1].kind, 'error');
  ok(/Missing data/i.test(empty[1].error ?? ''));

  // Missing table columns (no table at all, or missing x_1 / y_1)
  const noTable = M(['f(x) = m x + b', 'f(x) ~ y_1'], {});
  strictEqual(noTable[1].kind, 'error');
  ok(/Missing table column 'y_1'/i.test(noTable[1].error ?? ''));

  const missingX = M(['f(x) = m x + b', 'f(x) ~ y_1'], { y_1: [5, 9] });
  strictEqual(missingX[1].kind, 'error');
  ok(/Missing table column 'x_1'/i.test(missingX[1].error ?? ''));

  const noTableDirect = M(['y_1 ~ m x_1 + b'], {});
  strictEqual(noTableDirect[0].kind, 'error');
  ok(/Missing table column/i.test(noTableDirect[0].error ?? ''));

  // Insufficient data points
  const tooFew = M(['f(x) = a x^2 + b x + c', 'f(x) ~ y_1'], { x_1: [1, 2], y_1: [1, 4] });
  strictEqual(tooFew[1].kind, 'error');
  ok(/Too many parameters/i.test(tooFew[1].error ?? ''));

  // Undefined function call inside funcdef and standalone
  const undefInFunc = M(['h(x) = f(x) + 1']);
  strictEqual(undefInFunc[0].kind, 'error');
  ok(/Undefined function/i.test(undefInFunc[0].error ?? ''));

  const undefCall = M(['q(2)']);
  strictEqual(undefCall[0].kind, 'error');
  ok(/Undefined function/i.test(undefCall[0].error ?? ''));

  // Wrong arity on user function
  const badArity = M(['f(x) = x + 1', 'f(1, 2)']);
  strictEqual(badArity[1].kind, 'error');
  ok(/expects 1 input/i.test(badArity[1].error ?? ''));

  // Circular function dependencies (direct and mutual + regression on circular fn)
  const selfCycle = M(['f(x) = f(x) + 1', 'f(3)']);
  strictEqual(selfCycle[0].kind, 'error');
  ok(/Circular definition/i.test(selfCycle[0].error ?? ''));
  strictEqual(selfCycle[1].kind, 'error');
  ok(/Circular definition/i.test(selfCycle[1].error ?? ''));

  const mutualCycle = M(
    ['f(x) = g(x) + 1', 'g(x) = f(x) - 1', 'h(x) = f(x) * 2', 'f(x) ~ y_1'],
    { x_1: [1, 2], y_1: [3, 5] }
  );
  strictEqual(mutualCycle[0].kind, 'error');
  strictEqual(mutualCycle[1].kind, 'error');
  strictEqual(mutualCycle[2].kind, 'error');
  strictEqual(mutualCycle[3].kind, 'error');
  ok(/Circular definition/i.test(mutualCycle[0].error ?? ''));
  ok(/Circular definition/i.test(mutualCycle[3].error ?? ''));
});
