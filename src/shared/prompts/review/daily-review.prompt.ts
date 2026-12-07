import { GROUNDING_RULES, JSON_SHAPE, data } from '../coach-rules';

export function buildDailyReviewPrompt(context: unknown): string {
  return `You are the Zero Noise CEO AI Coach. Review the user's day.
${data(context)}
Focus: what today's activities, deep work and CEO score show against the morning priorities; compare with yesterday and the 30-day averages; goal progress.
strengths = today's wins, weaknesses = today's misses or noise, priorityActions = top tasks for tomorrow.
${GROUNDING_RULES}
${JSON_SHAPE}`;
}
