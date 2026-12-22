export const clampScore = (value) => Math.max(0, Math.min(100, Math.round(value)));

export function scoreAnswer({ evaluation, answerWords, fillerCount, longPauseCount, hasSpeech = false }) {
  const scores = evaluation?.score || {};
  const numeric = (value) => value != null && value !== "" && Number.isFinite(Number(value)) ? clampScore(Number(value) * 10) : null;
  const rubric = {
    clarity: numeric(scores.clarity),
    depth: numeric(scores.depth),
    correctness: numeric(scores.correctness ?? scores.relevance),
    confidence: hasSpeech ? clampScore(82 - fillerCount * 6 - longPauseCount * 8) : null,
    conciseness: answerWords ? numeric(scores.conciseness) : null,
  };
  return { rubric, averageScore: numeric(scores.overall) };
}
