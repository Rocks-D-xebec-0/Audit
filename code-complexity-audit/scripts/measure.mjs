#!/usr/bin/env node
// Measure TS/JS hotspots: cyclomatic complexity, loop nesting, cost hints, duplicated blocks, repeated function shapes.
// Usage: node measure.mjs --project <dir> [--src src] [--changed-only <base-branch>] [--top 15] [--min-complexity 8] [--out audit.json]
// Needs the `typescript` package resolvable from the project (almost every TS/JS project has it).
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import crypto from 'node:crypto';

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : argv[i + 1]; };
const project = path.resolve(opt('project', '.'));
const srcDir = path.resolve(project, opt('src', '.'));
const top = Number(opt('top', 15));
const minComplexity = Number(opt('min-complexity', 8));
const changedBase = opt('changed-only', '');
const outFile = opt('out', '');

let ts;
try { ts = createRequire(path.join(project, 'package.json'))('typescript'); }
catch { console.error('Cannot load "typescript" from the project. Run `npm i -D typescript` there (needed only to parse code).'); process.exit(2); }

const SKIP = new Set(['node_modules', 'dist', 'build', 'coverage', '.git', '.next', 'out', 'test-results', 'playwright-report']);
const EXT = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
function walk(dir, acc = []) {
  for (const e of readdirSync(dir)) {
    if (SKIP.has(e)) continue;
    const p = path.join(dir, e); const s = statSync(p);
    if (s.isDirectory()) walk(p, acc); else if (EXT.test(e) && !/\.d\.ts$/.test(e)) acc.push(p);
  }
  return acc;
}
let files = walk(srcDir);
if (changedBase) {
  const r = spawnSync('git', ['diff', '--name-only', `${changedBase}...HEAD`], { cwd: project, encoding: 'utf8' });
  const changed = new Set(r.stdout.split('\n').filter(Boolean).map((f) => path.resolve(project, f)));
  files = files.filter((f) => changed.has(f));
}

const LOOP_KINDS = new Set([ts.SyntaxKind.ForStatement, ts.SyntaxKind.ForInStatement, ts.SyntaxKind.ForOfStatement, ts.SyntaxKind.WhileStatement, ts.SyntaxKind.DoStatement]);
const ITER_METHODS = new Set(['forEach', 'map', 'filter', 'reduce', 'some', 'every', 'find', 'findIndex', 'flatMap', 'reduceRight']);
const LINEAR_METHODS = new Set(['includes', 'indexOf', 'find', 'findIndex', 'some', 'filter', 'lastIndexOf', 'splice', 'concat', 'slice']);
const FN_KINDS = new Set([ts.SyntaxKind.FunctionDeclaration, ts.SyntaxKind.MethodDeclaration, ts.SyntaxKind.ArrowFunction, ts.SyntaxKind.FunctionExpression, ts.SyntaxKind.Constructor]);

const functions = [];
const shapeGroups = new Map();
const rel = (f) => path.relative(project, f);

function fnName(node, sf) {
  if (node.name && node.name.getText) return node.name.getText(sf);
  const p = node.parent;
  if (p && ts.isVariableDeclaration(p)) return p.name.getText(sf);
  if (p && ts.isPropertyAssignment(p)) return p.name.getText(sf);
  return '(anonymous)';
}

function analyzeFunction(node, sf, file) {
  let complexity = 1, maxLoop = 0, maxNest = 0, nodes = 0;
  const hints = [];
  const shape = [];
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  function visit(n, loopDepth, nest, inFn) {
    if (n !== node && FN_KINDS.has(n.kind)) {
      // nested function: iterator callbacks count as loops for the parent, other nested functions are analysed on their own
      const parentCall = n.parent && ts.isCallExpression(n.parent) ? n.parent : null;
      const isIter = parentCall && ts.isPropertyAccessExpression(parentCall.expression) && ITER_METHODS.has(parentCall.expression.name.text);
      if (isIter) { ts.forEachChild(n, (c) => visit(c, loopDepth + 1, nest, true)); maxLoop = Math.max(maxLoop, loopDepth + 1); }
      return;
    }
    nodes++; shape.push(n.kind);
    switch (n.kind) {
      case ts.SyntaxKind.IfStatement: case ts.SyntaxKind.ConditionalExpression: case ts.SyntaxKind.CatchClause: case ts.SyntaxKind.CaseClause:
        complexity++; break;
      case ts.SyntaxKind.BinaryExpression: {
        const k = n.operatorToken.kind;
        if (k === ts.SyntaxKind.AmpersandAmpersandToken || k === ts.SyntaxKind.BarBarToken || k === ts.SyntaxKind.QuestionQuestionToken) complexity++;
        break;
      }
      default: break;
    }
    let ld = loopDepth, ne = nest;
    if (LOOP_KINDS.has(n.kind)) { complexity++; ld++; maxLoop = Math.max(maxLoop, ld); }
    const isElseIf = ts.isIfStatement(n) && n.parent && ts.isIfStatement(n.parent) && n.parent.elseStatement === n;
    if ((n.kind === ts.SyntaxKind.IfStatement && !isElseIf) || LOOP_KINDS.has(n.kind) || n.kind === ts.SyntaxKind.SwitchStatement || n.kind === ts.SyntaxKind.TryStatement) { ne++; maxNest = Math.max(maxNest, ne); }

    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const m = n.expression.name.text;
      if (ld > 0 && LINEAR_METHODS.has(m)) hints.push({ line: lineOf(n), kind: 'linear-op-in-loop', msg: `.${m}() inside a loop is O(n) per iteration, O(n²) overall. Use a Set/Map built once outside the loop.` });
      if (ld > 0 && m === 'sort') hints.push({ line: lineOf(n), kind: 'sort-in-loop', msg: '.sort() inside a loop. Sort once outside.' });
      if (ld > 0 && m === 'parse' && n.expression.expression.getText(sf) === 'JSON') hints.push({ line: lineOf(n), kind: 'json-parse-in-loop', msg: 'JSON.parse inside a loop. Parse once or cache.' });
    }
    if (ts.isAwaitExpression(n) && ld > 0 && LOOP_KINDS.has(findLoopAncestor(n, node))) hints.push({ line: lineOf(n), kind: 'await-in-loop', msg: 'await inside a loop runs sequentially. If iterations are independent use Promise.all (bounded).' });
    if (ts.isSpreadElement(n) && ld > 0 && n.parent && ts.isArrayLiteralExpression(n.parent)) hints.push({ line: lineOf(n), kind: 'spread-in-loop', msg: 'Array spread inside a loop copies the array every iteration: O(n²). Push into one array instead.' });
    if (ts.isCallExpression(n) && n.expression.getText(sf) === 'structuredClone') { /* fine */ }
    if (ts.isSwitchStatement(n) && n.caseBlock.clauses.length >= 5) hints.push({ line: lineOf(n), kind: 'big-switch', msg: `switch with ${n.caseBlock.clauses.length} cases: candidate for a lookup table or Strategy map.` });
    if (ts.isIfStatement(n)) {
      let chain = 1, cur = n;
      while (cur.elseStatement && ts.isIfStatement(cur.elseStatement)) { chain++; cur = cur.elseStatement; }
      if (chain >= 4 && !(n.parent && ts.isIfStatement(n.parent) && n.parent.elseStatement === n)) hints.push({ line: lineOf(n), kind: 'long-if-chain', msg: `if/else-if chain of ${chain}: candidate for a lookup table or Strategy map.` });
    }
    ts.forEachChild(n, (c) => visit(c, ld, ne, inFn));
  }
  function findLoopAncestor(n, stop) { let p = n.parent; while (p && p !== stop) { if (LOOP_KINDS.has(p.kind)) return p.kind; p = p.parent; } return ts.SyntaxKind.Unknown; }
  visit(node, 0, 0, false);
  const startLine = lineOf(node), endLine = sf.getLineAndCharacterOfPosition(node.getEnd()).line + 1;
  const seen = new Set(); const dedupHints = hints.filter((h) => { const k = h.kind + h.line; if (seen.has(k)) return false; seen.add(k); return true; });
  if (maxLoop >= 2 && !dedupHints.some((h) => h.kind === 'linear-op-in-loop')) dedupHints.unshift({ line: startLine, kind: 'nested-loops', msg: `loop nesting depth ${maxLoop}: possible O(n^${maxLoop}). Check whether an index (Map/Set) removes the inner loop.` });
  const rec = { file: rel(file), name: fnName(node, sf), line: startLine, lines: endLine - startLine + 1, complexity, maxLoopDepth: maxLoop, maxNesting: maxNest, hints: dedupHints };
  functions.push(rec);
  if (nodes >= 25 && node.parent) { // repeated function shape (Factory/Strategy/Template candidates)
    const key = crypto.createHash('sha1').update(shape.join(',')).digest('hex').slice(0, 12);
    if (!shapeGroups.has(key)) shapeGroups.set(key, []);
    shapeGroups.get(key).push({ file: rel(file), name: rec.name, line: startLine, nodes });
  }
}

// ---- duplicate blocks (normalized line windows: identifiers, strings and numbers are masked so renamed copy-paste is found)
const KW = new Set('abstract as async await break case catch class const continue default delete do else enum export extends finally for from function get if implements import in instanceof interface let new of private protected public readonly return set static super switch this throw try type typeof var void while yield null undefined true false'.split(' '));
const normLine = (t) => t.replace(/(['"`])(?:\\.|(?!\1).)*\1/g, 'S').replace(/\b\d+(\.\d+)?\b/g, 'N').replace(/\b[A-Za-z_$][\w$]*\b/g, (m) => (KW.has(m) ? m : 'ID'));
const WINDOW = 6;
const windows = new Map();
const lineCache = new Map();

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : undefined);
  (function walkAst(n) { if (FN_KINDS.has(n.kind) && n.body) analyzeFunction(n, sf, file); ts.forEachChild(n, walkAst); })(sf);
  const norm = [];
  text.split('\n').forEach((raw, i) => { const t = normLine(raw.trim().replace(/\s+/g, ' ')); if (t.length > 6 && !/^(import |export \{|\/\/|\*|\/\*)/.test(t)) norm.push({ t, line: i + 1 }); });
  lineCache.set(file, norm);
  for (let i = 0; i + WINDOW <= norm.length; i++) {
    const key = norm.slice(i, i + WINDOW).map((x) => x.t).join('\n');
    if (!windows.has(key)) windows.set(key, []);
    windows.get(key).push({ file, start: norm[i].line, idx: i });
  }
}
const dupBlocks = [];
const claimed = new Map(); // file -> Set of norm idx
for (const [key, occ] of windows) {
  if (occ.length < 2) continue;
  const fresh = occ.filter((o) => !(claimed.get(o.file) || new Set()).has(o.idx));
  if (fresh.length < 2) continue;
  // extend while all occurrences continue to match
  let len = WINDOW;
  for (;;) {
    const next = fresh.map((o) => lineCache.get(o.file)[o.idx + len]?.t);
    if (next.some((t) => t === undefined) || new Set(next).size !== 1) break;
    len++;
  }
  fresh.forEach((o) => { const s = claimed.get(o.file) || new Set(); for (let k = 0; k < len; k++) s.add(o.idx + k); claimed.set(o.file, s); });
  dupBlocks.push({ lines: len, copies: fresh.length, where: fresh.map((o) => `${rel(o.file)}:${o.start}`), sample: key.split('\n')[0] });
}
dupBlocks.sort((a, b) => b.lines * b.copies - a.lines * a.copies);

functions.sort((a, b) => b.complexity - a.complexity || b.lines - a.lines);
const shapes = [...shapeGroups.values()].filter((g) => g.length >= 3).sort((a, b) => b.length - a.length);
const costHints = functions.flatMap((f) => f.hints.map((h) => ({ file: f.file, fn: f.name, ...h }))).sort((a, b) => (a.kind === 'nested-loops' ? -1 : 0) - (b.kind === 'nested-loops' ? -1 : 0));

const report = {
  project, files: files.length, functions: functions.length, thresholds: { minComplexity, duplicateWindow: WINDOW },
  hotspots: functions.filter((f) => f.complexity >= minComplexity || f.maxNesting >= 4).slice(0, top),
  costHints: costHints.slice(0, top * 2),
  duplicates: dupBlocks.slice(0, top),
  repeatedShapes: shapes.slice(0, top),
};
if (outFile) writeFileSync(path.resolve(project, outFile), JSON.stringify(report, null, 2));

const p = (s) => console.log(s);
p(`Scanned ${report.files} files, ${report.functions} functions\n`);
p('== Complexity hotspots (cyclomatic >= ' + minComplexity + ' or nesting >= 4) ==');
report.hotspots.forEach((f, i) => p(`${i + 1}. ${f.file}:${f.line} ${f.name}  complexity=${f.complexity} lines=${f.lines} nesting=${f.maxNesting} loopDepth=${f.maxLoopDepth}`));
if (!report.hotspots.length) p('(none)');
p('\n== Time/space cost hints ==');
report.costHints.forEach((h, i) => p(`${i + 1}. ${h.file}:${h.line} ${h.fn}  [${h.kind}] ${h.msg}`));
if (!report.costHints.length) p('(none)');
p('\n== Duplicated blocks ==');
report.duplicates.forEach((d, i) => p(`${i + 1}. ${d.lines} lines x ${d.copies}: ${d.where.join(', ')}`));
if (!report.duplicates.length) p('(none)');
p('\n== Repeated function shapes (3+ near-identical functions: Factory/Strategy/Template candidates) ==');
report.repeatedShapes.forEach((g, i) => p(`${i + 1}. ${g.length} functions: ${g.map((x) => `${x.file}:${x.line} ${x.name}`).join(' | ')}`));
if (!report.repeatedShapes.length) p('(none)');
