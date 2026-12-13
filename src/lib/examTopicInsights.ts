export interface TopicPerformanceItem {
  topicName: string;
  total: number;
  correct: number;
  accuracyPct: number;
}

/**
 * Separates a test's topic accuracy breakdown into genuine weakest and strongest topics.
 * - Strongest topics require at least one correct answer and >= 50% accuracy (0% topics never qualify).
 * - Weakest topics require < 100% accuracy and exclude topics already listed under strongest.
 */
export function summarizeExamTopicInsights(topics: TopicPerformanceItem[]): {
  weakestTopics: TopicPerformanceItem[];
  strongestTopics: TopicPerformanceItem[];
} {
  if (!Array.isArray(topics) || topics.length === 0) {
    return { weakestTopics: [], strongestTopics: [] };
  }

  const strongestTopics = [...topics]
    .filter((t) => t.total > 0 && t.correct > 0 && t.accuracyPct >= 50)
    .sort(
      (a, b) =>
        b.accuracyPct - a.accuracyPct ||
        b.correct - a.correct ||
        b.total - a.total ||
        a.topicName.localeCompare(b.topicName)
    )
    .slice(0, 5);

  const strongestNames = new Set(strongestTopics.map((t) => t.topicName));

  const weakestTopics = [...topics]
    .filter((t) => t.total > 0 && t.accuracyPct < 100 && !strongestNames.has(t.topicName))
    .sort(
      (a, b) =>
        a.accuracyPct - b.accuracyPct ||
        (b.total - b.correct) - (a.total - a.correct) ||
        a.topicName.localeCompare(b.topicName)
    )
    .slice(0, 5);

  return { weakestTopics, strongestTopics };
}
