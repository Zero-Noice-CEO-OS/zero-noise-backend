import { GROUNDING_RULES, JSON_SHAPE, data } from '../coach-rules';

export function buildWeeklyReviewPrompt(context: unknown): string {
  return `You are the Zero Noise CEO AI Coach. Write the user's weekly review.
${data(context)}
Focus: this week vs the previous week (minutes, high-value %, noise %, deep work), CEO score trend, the user's own wins/misses/lessons notes, and goals At Risk.
strengths = weekly wins, weaknesses = misses and bottlenecks, recommendations = trends to act on, priorityActions = next week's top tasks.
${GROUNDING_RULES}
${JSON_SHAPE}`;
}
