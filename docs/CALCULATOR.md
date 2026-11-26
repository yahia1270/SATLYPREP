# SATlyPrep Calculator — architecture, status, QA

## Decision: extend the native engine, don't replace it
The repo already shipped a fully local calculator (no paid APIs, no `eval`/`Function`). It uses its own
tokenizer/parser, a canvas renderer, and a Levenberg–Marquardt regression module. Swapping it for
MathLive + math.js + JSXGraph would add three dependencies (~1 MB+) and re-implement ~7.7k lines of
working, tested behaviour (Desmos-style editing, sliders, tables, stats tests, matrices, complex mode)
with real regression risk. So this work **audited the engine against the requirements, fixed the gaps
found, and added the missing test infrastructure**. No new runtime dependencies were added.

## Architecture
| Layer | Files | Role |
|---|---|---|
| Expression engine (no React) | `src/lib/calc/parser.ts` → AST; `evaluate.ts` → closures; `model.ts` → per-row classification (value / function / slider / graph kind / error); `latex.ts` → KaTeX output | Safe: user text is parsed to an AST and compiled to JS closures over a whitelist; never executed as code |
| Numerics | `analysis.ts` (zeros, extrema, intersections, regression), `dist.ts`, `infer.ts`, `linalg.ts` | Sampling + bisection + golden-section; LM fitting |
| UI | `src/components/calculator/*` (`SatCalculator`, `GraphCanvas`, `Keypad`, `MathRow`, `TableCard`, `useHistory`) | Rows list, canvas graph, keypad, tables, undo/redo |
| Host | `src/components/GraphingCalculatorPanel.tsx` | Docked / pop-out / **full-screen** window, Graphing ⇄ Scientific mode |

## Changes in this work
- `src/lib/calc/analysis.ts` — **bug fix**: expanded double roots (e.g. `x²−6x+9=0`) returned `3.000000036`; touching roots are now snapped to an exact nearby rational when it is a true zero.
- `src/components/GraphingCalculatorPanel.tsx` — **new**: full-screen button (maximises the window and uses the browser Fullscreen API when available; Esc is mirrored back; expressions are preserved).
- `src/lib/calc/sat.test.ts` — **new**: 21 SAT-task tests (systems, quadratics, vertex/roots, exponentials, linear models, 4 regressions, inequalities, circles, distance/midpoint, statistics, scientific, piecewise, robustness, injection safety, performance).
- `e2e/` — **new**: Playwright integration tests on the real UI via a no-auth harness (render, wheel-zoom, drag-pan, hide/show, undo/redo, invalid input, scientific mode, full screen, 390 px mobile overflow).
- `package.json` — `npm test`, `npm run test:e2e`.

## Input-engine fixes (second pass)
- `src/lib/calc/diagnose.ts` (new): friendly parse errors, argument-count checks, and `explainNonFinite`, which finds the innermost operation that produced NaN/∞ and explains it (division by zero, negative square root, even root of a negative, log ≤ 0, bad factorial, …).
- `model.ts`: lone words of 4+ letters (e.g. `table`) no longer become `t·a·b·l·e` sliders; `table` offers an **Add table** button. Incomplete errors carry `incomplete: true`.
- `SatCalculator.tsx`: incomplete-expression messages appear only after leaving the row; other errors stay visible.
- `latex.ts`: empty radical slots show a gray placeholder box.
- `nthroot(n, x)` keeps the **index-first** order (Desmos-compatible, already in the parser and its tests): `nthroot(3,8)` = 2.

 (existing + this work)
Covered by the existing engine: arithmetic, fractions, powers, roots, abs, logs, trig/inverse trig, factorials, constants, variables, function definitions, lists, scientific notation, deg/rad; multiple simultaneous graphs, colours, visibility, sliders, piecewise/domain restrictions (`{x<0}`), circles/implicit relations, inequalities, zoom/pan/axis bounds, point plotting; intersections, roots, intercepts, vertex/max/min, distance, midpoint, trace, value tables; editable tables; linear/quadratic/cubic/quartic/exponential/logarithmic/power/logistic/sinusoidal regression; mean/median/stdev/min/max (+ t/χ² tests); keypad; Graphing/Scientific switch; undo/redo; keyboard support; pop-out window. Added here: full screen.

## Dependencies / licences
No new dependencies. Relevant existing: `katex` (MIT), `react` (MIT), `lucide-react` (ISC). Test-only, not added to the repo: Playwright (Apache-2.0) is imported dynamically and the e2e suite skips if it is absent.

## Known limitations
- Not built on MathLive/math.js/JSXGraph (deliberate, see above); input is a text field with live KaTeX rendering rather than a structural editor.
- Intersections are numeric: crossings closer together than the adaptive sample spacing (and not tangent) can be missed; implicit×implicit pairs are limited to 24 pairs and a 110×110 grid per pair, so very thin features can be missed; tangent points are accurate to ~1e-7 (√ε).
- Hover/click probing is disabled on log-scaled axes. Intersection points are fixed (not draggable). Implicit×implicit intersections outside 3× the viewport are not tracked by anchors.
- Infinitely many intersections (sin x vs 2^x) are capped at the 300 nearest the viewport.
- Heavy computation runs on the main thread (sampling is bounded; 20k evaluations of a pathological function take well under 2 s in tests) — no Web Worker.
- Playwright is not a declared devDependency (browser binaries are environment-specific). To run e2e elsewhere: `bun add -d playwright && npx playwright install chromium`.
- Browser Fullscreen API may be refused (iframes, some mobile browsers); the CSS maximised view still applies.
- No automated visual-regression tests; no formal accessibility audit.

## Manual QA
1. Open any question page → open the calculator. Enter `y=x^2-4x+3`: curve draws; click the curve for roots (1, 3), vertex (2, −1), y-intercept (0, 3).
2. Add `y=x-1`: tap the intersection points; confirm coordinates. Try `y=7-3x` & `y=x-1` → (2, 1).
3. `a=1`, `y=ax^2`: use the slider/animate. `y=x {x<0}`: only the left branch draws.
4. `(x-3)^2+(y+1)^2=25` circle; `y>2x-3` shading; `A=(-2,3)`, `B=(4,-5)`, `distance(A,B)` → 10, `midpoint(A,B)` → (1, −1).
5. Add a table, enter points, enable linear/quadratic/exponential regression; check equation and R².
6. Scrub: wheel-zoom, drag-pan, zoom-fit, undo/redo (Ctrl/⌘+Z, Shift+Z), hide/show a row.
7. Switch to Scientific: `sin(90)` in Degrees → 1; `5!` → 120; `3.2×10^4`.
8. Click Full screen → window fills the screen, work is kept; Esc/Exit returns to the floating window; Dock returns it to the page.
9. Resize to 390 px wide: no horizontal scroll; keypad usable.
10. Type garbage (`2+`, `((`, `sin(`): row shows an error, nothing crashes.

## Running tests
```bash
npm test          # engine: calc.test.ts + sat.test.ts (node:test via tsx)
npm run test:e2e  # UI integration (needs Playwright + Chromium)
npm run lint      # tsc --noEmit
```
