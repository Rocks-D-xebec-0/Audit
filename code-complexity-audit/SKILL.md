---
name: code-complexity-audit
description: Audit a TypeScript/JavaScript codebase for complexity hotspots, time/space-cost problems (hidden O(n²), sequential awaits, array copies in loops), duplicated code and repeated shapes, then propose and, after approval, apply fixes including design patterns (Strategy, Factory, Template Method, lookup tables) only where the evidence justifies them. Use when code was AI-generated and feels bloated, when asked to "reduce complexity", "reduce boilerplate", "optimize time/space", "which design pattern fits", or before refactoring.
---

# code-complexity-audit

Measure first, propose second, apply third. Never refactor by feel, and never add a pattern the evidence doesn't justify: a needless Factory is more boilerplate, not less.

## Inputs
1. Project dir (has `package.json`; `typescript` must be installed there, it is only used to parse).
2. Scope: whole repo (default) or only changed files (`--changed-only <base-branch>`).
3. How to run the tests (`npm test`, `npx playwright test`, ...). Ask. No tests = suggestions only, no applying (see Apply).

## Pass 1: Measure (evidence)
```bash
node <skill-dir>/scripts/measure.mjs --project <dir> [--src src] [--changed-only main] [--top 15] [--min-complexity 8] [--out audit.json]
```
It reports four things:
- **Complexity hotspots**: cyclomatic complexity, nesting depth, loop depth, function length.
- **Time/space cost hints**: `.find/.includes/.indexOf/.filter` inside loops (O(n²)), `await` inside loops (sequential), array spread/`concat` in loops (O(n²) copying), `sort` / `JSON.parse` in loops, nested loops, long `if/else-if` chains, big `switch`.
- **Duplicated blocks**: copy-paste with identifiers, strings and numbers masked, so renamed clones are found.
- **Repeated function shapes**: 3+ functions with the same structure (Strategy / Factory / Template Method candidates).

These are heuristics, not proof. "possible O(n²)" on nested loops over unrelated collections (rows x columns) is fine; read the code before concluding.

## Pass 2: Analyze each finding
For every finding you intend to report, read the code and state:
- what is actually slow or bloated, in Big-O for time AND space (for example "O(n·m) -> O(n+m) by building a Map, +O(m) memory"),
- whether it matters (input sizes, hot path?). If the data is tiny and the code is not hot, say "not worth changing". For any claimed speedup that matters, measure with a small benchmark or profile instead of asserting.
- the proposed change as a short before/after sketch, the risk, and the effort.

Drop findings that are not worth it. Rank by (impact x confidence) / effort.

## Pass 3: Design patterns (only with evidence)
Use `references/patterns.md`. Thresholds, so patterns are earned:
- Strategy / lookup table: `if/else-if` chain or `switch` with 4+ branches that differ only by data or a small function.
- Template Method / shared helper: 3+ near-identical functions (repeated shape) that differ in 1-2 steps. Prefer a plain function with a parameter or callback before any class hierarchy.
- Factory: only when callers choose among 3+ implementations by a key AND construction logic is duplicated. A map `{key: constructor}` usually replaces a Factory class.
- Do NOT propose a pattern for 1-2 occurrences. If the metrics don't show duplication or branching, say "no pattern needed".

## Report format
A numbered list the user can approve by number:
`#. <file:line> <what> | evidence <metric> | change <before -> after, Big-O> | risk <low/med/high> | effort <S/M/L>`
End by asking which numbers to apply. Never apply anything before the user picks.

## Apply (after approval only)
1. Run the tests first. They must pass; if they fail or don't exist, STOP and tell the user (suggestions only).
2. Apply ONE approved change at a time, smallest first.
3. Run the tests after each change. Pass: keep and continue. Fail: revert that change, report why, continue with the next.
4. Preserve behavior and public signatures; do not reformat unrelated code; do not add dependencies without asking.
5. Finish with a summary: applied / reverted / skipped, and re-run `measure.mjs` to show the before/after numbers (complexity, duplicate lines removed).

## Limits to state
- Cyclomatic complexity and cost hints are syntactic. No type information or runtime data is used, so hints can be false positives or miss algorithmic cost hidden behind function calls.
- Duplicate detection looks for 6+ line blocks; smaller repetition is not reported.
- Behavior preservation relies entirely on the project's tests.
