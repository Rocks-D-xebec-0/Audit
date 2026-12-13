# Audit: complexity and boilerplate audit skill for Claude Code

A [Claude Code](https://claude.com/claude-code) skill, `code-complexity-audit`, for TypeScript/JavaScript projects. It measures first, proposes second, and applies fixes only after you approve them.

It reports:
- **Complexity hotspots**: cyclomatic complexity, nesting, loop depth, function length.
- **Time/space cost hints**: `.find/.includes/.indexOf` inside loops (O(n²)), `await` in loops (sequential), array spread/`concat` in loops, `sort`/`JSON.parse` in loops, nested loops, long `if/else-if` chains, big `switch`.
- **Duplicated blocks**, including copy-paste with renamed variables, strings and numbers.
- **Repeated function shapes** (3+ near-identical functions).

Then it proposes ranked fixes, including design patterns (lookup table, Strategy, Template Method, Factory) **only when the evidence justifies them**, and applies the approved ones one at a time with tests run before and after (a failing change is reverted).

## Install
Copy `code-complexity-audit/` into `~/.claude/skills/` (or a project's `.claude/skills/`). Needs Node 18+ and `typescript` installed in the project being audited (only used to parse code).

## Try it
```bash
cd examples/complexity-sample && npm install
node ../../code-complexity-audit/scripts/measure.mjs --project . --src src --min-complexity 4
```
Expected: the `.find` in a loop, sequential awaits, array spread in a loop, the long `if/else-if` chain, the three near-identical exporters and the copy-pasted validators are all reported. The sample has no tests, so the skill would only suggest, not apply, fixes there.

## Limits
- Cost hints are syntactic (no type information or runtime data): they can be false positives or miss cost hidden behind function calls.
- Duplicate detection needs blocks of 6+ lines.
- Behavior preservation relies entirely on your tests; without tests the skill only suggests.
- `--changed-only <branch>` (audit only files changed against a branch) is implemented but not yet tested.

## License
MIT, see [LICENSE](LICENSE).
