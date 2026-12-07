import { GROUNDING_RULES, JSON_SHAPE, data } from '../coach-rules';

export function buildMonthlyReviewPrompt(context: unknown): string {
  return `You are the Zero Noise CEO AI Coach. Write the user's monthly review.
${data(context)}
Focus: this month vs last month (minutes, high-value %, noise %, deep work), CEO score trajectory, skill practice, recurring misses and lessons, and each goal's pace toward its deadline.
strengths = monthly wins and habits, weaknesses = recurring misses, recommendations = trends, priorityActions = adjustments for next month's goals.
${GROUNDING_RULES}
${JSON_SHAPE}`;
}
