# Fix recipes (TypeScript / JavaScript)

## Time / space cost

| Finding | Fix | Cost change |
|---|---|---|
| `.find/.includes/.indexOf` inside a loop over another list | Build a `Map`/`Set` once outside the loop | O(n·m) -> O(n+m), +O(m) memory |
| `acc = [...acc, x]` or `acc.concat(x)` in a loop/reduce | `acc.push(x)` on one array | O(n²) -> O(n) |
| `await` in a loop, independent iterations | `Promise.all(items.map(...))`; bound concurrency (p-limit) if many or rate-limited | n x latency -> ~1 x latency |
| `.filter(...).map(...)` over a big array | single `for` loop or `flatMap` | 2 passes + temp array -> 1 pass |
| `sort` inside a loop | sort once outside, or keep a sorted structure | O(k·n log n) -> O(n log n) |
| `JSON.parse(JSON.stringify(x))` deep clone | `structuredClone(x)` | faster, keeps Date/Map/Set |
| Repeated pure computation with same inputs | memoize or hoist out of loop | depends on hit rate |

Keep order and duplicates semantics identical (a `Set` changes duplicate handling, `Map` needs a stable key).

## Branching and boilerplate

### Long if/else-if or switch -> lookup table
```ts
// before
if (kind === 'gold') return total * 0.8;
else if (kind === 'silver') return total * 0.9; /* ... */
// after
const RATE: Record<string, number> = { gold: 0.8, silver: 0.9, bronze: 0.95, staff: 0.7, vip: 0.75 };
return total * (RATE[kind] ?? 1);
```
Use a map of functions instead of numbers when the branches differ in logic (Strategy without classes).

### 3+ near-identical functions -> one function + parameter (Template Method without inheritance)
```ts
// before: exportCsv / exportTsv / exportPipe differ only in the separator
// after
const exportRows = (rows: Row[], sep: string) => { /* shared body */ };
export const exportCsv = (r: Row[]) => exportRows(r, ',');
```
Reach for a class hierarchy only if the variants also differ in state or multiple steps.

### Factory, only when earned
Replace `if (type === 'a') return new A(); else if ...` with a registry:
```ts
const REGISTRY = { a: () => new A(), b: () => new B() } as const;
export const create = (type: keyof typeof REGISTRY) => REGISTRY[type]();
```
Not a Factory class. Add one only if construction needs shared dependencies or lifecycle.

### Duplicated blocks -> extracted helper
Extract the shared lines into a function taking the varying parts as parameters; keep call sites one line each.

### Boilerplate from generated code
Look for: repeated try/catch + logging (wrap in one `withErrorHandling(fn)`), repeated validation (schema, e.g. zod, instead of hand-written ifs), repeated DTO mapping (one mapper), getters/setters with no logic (plain fields).

## When NOT to change
- Input sizes are tiny and the code is not on a hot path.
- The "duplicate" is deliberately duplicated (separate bounded contexts that will diverge).
- The abstraction would need more lines or more indirection than the repetition it removes.
