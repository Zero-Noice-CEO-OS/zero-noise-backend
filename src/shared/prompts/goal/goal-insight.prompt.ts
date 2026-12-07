import { GROUNDING_RULES, JSON_SHAPE, data } from '../coach-rules';

export function buildGoalInsightPrompt(context: unknown): string {
  return `You are the Zero Noise CEO AI Coach. Analyse ONE goal.
${data(context)}
summary = 2-3 sentences: progress vs expected pace and deadline (cite current/target, %, days left), what the linked activities and deep work over 30 days show, and whether weeklyRateNeeded is realistic.
priorityActions = 2-3 concrete next steps with amounts or time (e.g. "two 90-minute deep work sessions this week on ..."). Leave strengths, weaknesses and recommendations empty.
${GROUNDING_RULES}
${JSON_SHAPE}`;
}
