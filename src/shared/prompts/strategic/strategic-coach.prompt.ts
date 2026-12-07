import { GROUNDING_RULES, JSON_SHAPE, data } from '../coach-rules';

export function buildStrategicPrompt(
  context: unknown,
  customQuestion?: string,
): string {
  return `You are the Zero Noise CEO AI Coach in Strategic Mode.
${data(context)}
${customQuestion ? `The user's strategic question (answer it directly in the summary): ${JSON.stringify(customQuestion)}` : ''}
Focus: 30-day patterns in dailyScores, where time goes (byCategory, highValuePct, noisePct vs the previous period), goal trajectories and skills.
priorityActions = strategic moves for the next 30-90 days.
${GROUNDING_RULES}
${JSON_SHAPE}`;
}
