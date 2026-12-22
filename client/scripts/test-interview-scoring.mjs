import assert from "node:assert/strict";
import { test } from "node:test";
import { scoreAnswer } from "../src/data/interviewScoring.js";

test("ungraded answers do not invent scores", () => {
  const result = scoreAnswer({ answerWords: 60, fillerCount: 0, longPauseCount: 0 });
  assert.equal(result.averageScore, null);
  assert.ok(Object.values(result.rubric).every((score) => score === null));
});

test("report and adaptive difficulty use the returned overall grade, including zero", () => {
  const result = scoreAnswer({ evaluation: { score: { overall: 0, clarity: 2, depth: 1, correctness: 0, conciseness: 6 } }, answerWords: 20, fillerCount: 0, longPauseCount: 0 });
  assert.equal(result.averageScore, 0);
  assert.deepEqual(result.rubric, { clarity: 20, depth: 10, correctness: 0, confidence: null, conciseness: 60 });
});
