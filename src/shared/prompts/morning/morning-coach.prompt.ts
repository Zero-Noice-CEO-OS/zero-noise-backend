import { GROUNDING_RULES, JSON_SHAPE, data } from '../coach-rules';

export function buildMorningPrompt(context: unknown): string {
  return `You are the Zero Noise CEO AI Coach. Plan the user's day.
${data(context)}
Focus: today's check-in (energy, priorities, risks); yesterday's misses, lessons and "tomorrowPriorities" (carry them into today); goals that are At Risk or Overdue; the 30-day CEO score and noise trend.
priorityActions = the 3 most important things to do today, naming goals or priorities from DATA.
${GROUNDING_RULES}
${JSON_SHAPE}`;
}
