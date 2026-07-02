export function renderGoalRiskTemplate(data: {
  goalTitle: string;
  reason: string;
}) {
  return {
    title: 'Goal at Risk! ⚠️',
    body: `Attention Required: The goal "${data.goalTitle}" is currently flagged at risk. Reason: ${data.reason}`,
    priority: 'High',
    category: 'Goal',
  };
}
