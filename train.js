// Run with a directory containing the pinned upstream model.safetensors and tokenizer.json.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const bank = require("./problems");
const prompts = require("./training-data");
const { tokenizeForModel, softmax, createSemanticScorer } = require("./semantic");

const source = process.argv[2];
if (!source) {
  console.error("Usage: node train.js MODEL_DIRECTORY [OUTPUT_JS]");
  process.exit(1);
}
const output = process.argv[3] || path.join(__dirname, "trained-model.js");
function readPinned(name, hash) {
  const bytes = fs.readFileSync(path.join(source, name));
  if (createHash("sha256").update(bytes).digest("hex") !== hash) throw new Error("Unexpected checksum for " + name);
  return bytes;
}
const binary = readPinned("model.safetensors", "f95ffde02ad06f63ae38eb9d400038cd5ccaf8411ec3cb650c6025113f96cbb8");
const tokenizer = JSON.parse(readPinned("tokenizer.json", "e67e803f624fb4d67dea1c730d06e1067e1b14d830e2c2202569e3ef0f70bb50"));
const start = 8 + Number(binary.readBigUInt64LE());
const { embeddings } = JSON.parse(binary.toString("utf8", 8, start));
const [rowCount, dim] = embeddings.shape;
if (embeddings.dtype !== "F32" || embeddings.data_offsets[0] !== 0 || binary.length - start !== rowCount * dim * 4) {
  throw new Error("Unexpected embedding tensor");
}
const vectors = new Float32Array(binary.buffer, binary.byteOffset + start, rowCount * dim);
const entries = Object.entries(tokenizer.model.vocab).filter(([t]) => /^(##)?([a-z]+|[0-9]+)$/.test(t))
  .sort((a, b) => a[1] - b[1]);
const vocab = new Map(entries);
const labels = [...bank.map(t => t.id), "other"];
const training = labels.flatMap((id, k) => {
  const technique = bank.find(t => t.id === id);
  const references = technique ? [technique.name, ...technique.cues, ...technique.problems.map(p => p[0] + " " + p[1])] : [];
  const texts = [...references, ...prompts[id]];
  return texts.map(text => {
    const ids = tokenizeForModel(text, vocab);
    if (!ids.length) throw new Error("Empty training prompt");
    const vector = new Float64Array(dim);
    for (const token of ids) for (let j = 0; j < dim; j++) vector[j] += vectors[token * dim + j] / ids.length;
    return { text, k, vector, weight: 1 / (labels.length * texts.length) };
  });
});

// A class-balanced softmax head with L2 regularization. Standardize the pooled features
// once, then fold that affine transform into the exported per-token coefficients.
const mean = new Float64Array(dim), variance = new Float64Array(dim);
for (const { vector } of training) for (let j = 0; j < dim; j++) mean[j] += vector[j] / training.length;
for (const { vector } of training) for (let j = 0; j < dim; j++) variance[j] += (vector[j] - mean[j]) ** 2 / training.length;
const std = variance.map(x => Math.sqrt(x + 1e-12));
for (const { vector } of training) for (let j = 0; j < dim; j++) vector[j] = (vector[j] - mean[j]) / std[j];
const width = labels.length;
const weights = new Float64Array((dim + 1) * width);
function predict(vector) {
  const logits = weights.slice(dim * width);
  for (let j = 0; j < dim; j++) for (let k = 0; k < width; k++) logits[k] += vector[j] * weights[j * width + k];
  return softmax(logits);
}
for (let epoch = 0; epoch < 450; epoch++) {
  const gradient = weights.map((w, i) => i < dim * width ? 0.008 * w : 0);
  for (const { vector, k: target, weight } of training) {
    const probs = predict(vector);
    probs[target] -= 1;
    for (let k = 0; k < width; k++) {
      const error = probs[k] * weight;
      gradient[dim * width + k] += error;
      for (let j = 0; j < dim; j++) gradient[j * width + k] += error * vector[j];
    }
  }
  for (let i = 0; i < weights.length; i++) weights[i] -= 0.4 * gradient[i];
}
const bias = weights.slice(dim * width);
for (let j = 0; j < dim; j++) for (let k = 0; k < width; k++) bias[k] -= weights[j * width + k] * mean[j] / std[j];
const projected = new Float64Array(entries.length * width);
const scale = new Float64Array(width);
entries.forEach(([, id], i) => {
  for (let k = 0; k < width; k++) {
    let value = 0;
    for (let j = 0; j < dim; j++) value += weights[j * width + k] * vectors[id * dim + j] / std[j];
    projected[i * width + k] = value;
    scale[k] = Math.max(scale[k], Math.abs(value) / 127);
  }
});
const packed = Int8Array.from(projected, (value, i) => Math.round(value / (scale[i % width] || 1)));
const model = {
  source: "minishlab/potion-base-2M@389b9f6", trainingCount: training.length, labels,
  vocabulary: entries.map(([token]) => token).join(" "), bias: [...bias], scale: [...scale],
  projections: Buffer.from(packed.buffer).toString("base64")
};
const score = createSemanticScorer(model);
let maxDrift = 0, correct = 0;
for (const { vector, text, k } of training) {
  const original = predict(vector);
  const compact = score(text);
  for (let i = 0; i < width; i++) maxDrift = Math.max(maxDrift, Math.abs(original[i] - compact[labels[i]]));
  if (compact[labels[k]] === Math.max(...Object.values(compact))) correct++;
}
if (maxDrift > 0.15) throw new Error("Quantization check failed: " + maxDrift);
fs.writeFileSync(output, "// Generated by train.js from pinned Model2Vec embeddings. See MODEL-LICENSE.txt.\nconst practiceModel = " +
  JSON.stringify(model) + ";\nif (typeof module !== \"undefined\" && module.exports) module.exports = practiceModel;\n", "utf8");
console.log("Trained on %d prompts; %d training predictions correct. Max export probability drift %s.",
  training.length, correct, maxDrift.toFixed(3));
console.log("Wrote", output, fs.statSync(output).size, "bytes.");
