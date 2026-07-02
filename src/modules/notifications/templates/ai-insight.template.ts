export function renderAiInsightTemplate(data: { insightTopic: string }) {
  return {
    title: 'New AI Coach Insight ⚡',
    body: `Your AI Coach generated a strategic advice insight relating to your "${data.insightTopic}".`,
    priority: 'Low',
    category: 'AI',
  };
}
