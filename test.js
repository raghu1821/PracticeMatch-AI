const test = require("node:test");
const assert = require("node:assert/strict");
const techniques = require("./problems");
const match = require("./matcher")(techniques);
const createNotebook = require("./notebook");
const { practiceExamples, checkExample } = require("./examples");
const trainingPrompts = require("./training-data");
const model = require("./trained-model");
const { createSemanticScorer } = require("./semantic");

test("the packaged semantic head scores all nine categories offline", () => {
  const probabilities = createSemanticScorer(model)("several exhibitions depend on each other and need a feasible ordering");
  assert.deepEqual(Object.keys(probabilities), [...techniques.map(t => t.id), "other"]);
  assert.ok(Object.values(probabilities).every(p => Number.isFinite(p) && p >= 0 && p <= 1));
  assert.ok(Math.abs(Object.values(probabilities).reduce((a, b) => a + b) - 1) < 1e-9);
});
test("development and holdout prompts do not duplicate training inputs", () => {
  const norm = x => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const references = techniques.flatMap(t => [t.name, ...t.cues, ...t.problems.map(p => p[0] + " " + p[1])]);
  const training = [...references, ...Object.values(trainingPrompts).flat()];
  assert.equal(training.length, model.trainingCount);
  const seen = new Set(training.map(norm));
  for (const [, text] of [...require("./evaluation.json"), ...require("./holdout.json")]) {
    assert.ok(!seen.has(norm(text)), text);
    seen.add(norm(text));
  }
});
test("constraint checks handle equal costs, changing arrays, and an unspecified route", () => {
  assert.equal(match("Find the shortest path in an unweighted maze.")?.technique.id, "bfs");
  assert.equal(match("Process range sums with updates after each query."), null);
  assert.equal(match.assess("The roads form a graph; I need a route.").reason, "route-objective");
});

test("each exercise has a checkable example and worked explanation", () => {
  const ids = techniques.flatMap(t => t.problems.map(([title]) => t.id + "/" + title));
  assert.deepEqual(Object.keys(practiceExamples).sort(), ids.sort());
  for (const [id, example] of Object.entries(practiceExamples)) {
    assert.ok(example.question && example.explanation, id);
    assert.equal(checkExample(example, String(example.answer)).correct, true, id);
    assert.equal(checkExample(example, "").correct, false, id);
    if (!example.before) assert.equal(checkExample(example, String(example.answer + 1)).correct, false, id);
  }
});
test("numeric answer checks accept signed integers and reject partial or malformed input", () => {
  const example = practiceExamples["prefix/Ledger audit"];
  assert.equal(checkExample(example, "  −12 ").correct, true);
  for (const text of ["12", "-12 seats", "-12.4", "1e1", "   "]) {
    assert.equal(checkExample(example, text).correct, false);
  }
});
test("ordering answers allow alternative valid orders and identify violated requirements", () => {
  const example = practiceExamples["topological/Album credits"];
  assert.equal(checkExample(example, "b → a → c → d").correct, true);
  assert.equal(checkExample(example, "A, B, C, D").correct, true);
  for (const text of ["AACD", "ABC", "ABCDE", "CABD"]) {
    assert.equal(checkExample(example, text).correct, false);
  }
  assert.match(checkExample(example, "ABDC").message, /C must come before D/);
});

test("every bank prompt finds another exercise in its group and cannot recommend itself", () => {
  for (const t of techniques) {
    for (const [title, prompt] of t.problems) {
      for (const input of [title, prompt, title + "\n" + prompt]) {
        const result = match(input);
        assert.equal(result?.technique.id, t.id, input);
        assert.ok(result.problems.length > 0);
        assert.ok(result.problems.every(p => p[0] !== title));
      }
    }
  }
});
test("unrelated or empty text can abstain", () => {
  for (const prompt of ["", "   ", "How do I bake a birthday cake?"]) assert.equal(match(prompt), null);
});
test("notes and completion survive reopening, unsaving and saving again", () => {
  const data = new Map();
  const storage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  const book = createNotebook(storage);
  book.update("bfs/Word relay", { saved: true, solved: true, notes: "Use layers." });
  book.update("bfs/Word relay", { saved: false });
  const reopened = createNotebook(storage);
  assert.deepEqual(reopened.update("bfs/Word relay", { saved: true }), { saved: true, solved: true, notes: "Use layers." });
});
test("the notebook can still be used if storage fills up", () => {
  const book = createNotebook({ getItem: () => null, setItem: () => { throw new Error("Quota exceeded"); } });
  book.update("one", { saved: true });
  assert.equal(book.isPersistent(), false);
  assert.equal(book.read("one").saved, true);
});
