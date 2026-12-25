const techniques = require("./problems");
const createMatcher = require("./matcher");
const finalSet = process.argv.includes("--holdout");
const cases = finalSet ? require("./holdout.json") : require("./evaluation.json");

// An untrained comparator with the same reference material as the hybrid model.
const common = new Set("the a an of on to in and at it i my can or is for are from that with all each find given as two one be".split(" "));
function keywords(text) {
  return new Set((text.toLowerCase().match(/[a-z0-9]+/g) || []).filter(word => !common.has(word)));
}
const index = techniques.flatMap(t => [t.name, ...t.cues, ...t.problems.map(([title, prompt]) => title + " " + prompt)]
  .map(text => ({ id: t.id, words: keywords(text) })));
function keywordBaseline(text) {
  const input = keywords(text);
  let best = null;
  let bestScore = 0.12;
  for (const { id, words } of index) {
    const overlap = [...input].filter(word => words.has(word)).length;
    const similarity = overlap / (input.size + words.size - overlap || 1);
    if (similarity > bestScore) {
      bestScore = similarity;
      best = id;
    }
  }
  return best;
}

const match = createMatcher(techniques);
const previous = createMatcher(techniques, null);
const details = process.argv.includes("--details");
console.log(finalSet ? "Held-out author-written prompts" : "Development prompts");
for (const [name, predict] of [
  ["Keyword baseline", keywordBaseline],
  ["PracticeMatch 1.1", text => previous(text)?.technique.id || null],
  ["PracticeMatch", text => match(text)?.technique.id || null]
]) {
  let correct = 0, wrong = 0, unanswered = 0, rejected = 0, falseMatches = 0;
  for (const [expected, text] of cases) {
    const actual = predict(text);
    if (expected === null) {
      if (actual === null) rejected++;
      else falseMatches++;
    } else if (actual === expected) correct++;
    else if (actual === null) unanswered++;
    else wrong++;
    if (details && expected !== actual) console.log(name, { expected, actual, text });
  }
  console.log(name);
  console.log("  Supported prompts: " + correct + " correct, " + wrong + " wrong, " + unanswered + " unanswered.");
  console.log("  Outside the bank: " + rejected + " declined, " + falseMatches + " false matches.");
  console.log("  Correct decisions including outside prompts: " + (correct + rejected) + "/" + cases.length + ".");
}
