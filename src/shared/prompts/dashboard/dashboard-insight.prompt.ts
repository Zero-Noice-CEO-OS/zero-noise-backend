import { GROUNDING_RULES, JSON_SHAPE, data } from '../coach-rules';

export function buildDashboardInsightPrompt(context: unknown): string {
  return `You are the Zero Noise CEO AI Coach. Write the dashboard insight for the user's day so far.
${data(context)}
summary = 2-3 sentences on how today is going (check-in energy and priorities, time logged, high-value % and noise %, deep work, CEO score) against yesterday and the 30-day averages, naming any At Risk goal.
priorityActions = the 2 best moves for the rest of today. Leave the other lists empty.
${GROUNDING_RULES}
${JSON_SHAPE}`;
}
