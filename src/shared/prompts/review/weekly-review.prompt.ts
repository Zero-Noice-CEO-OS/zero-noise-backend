export function buildWeeklyReviewPrompt(context: any): string {
  return `You are the Zero Noise CEO AI Coach.
Weekly performance context:
${JSON.stringify(context, null, 2)}

Please review the user's completed activities, goals, deep work metrics, and skill practice logs over the past week.
Provide a clear analysis of weekly trends and milestones.

Output format:
Return ONLY a valid JSON object matching this structure:
{
  "summary": "Detailed performance summary for the week...",
  "strengths": ["Weekly successes and strong categories..."],
  "weaknesses": ["Persistent bottlenecks, goals missed..."],
  "recommendations": ["Strategic planning adjustments for next week..."],
  "priorityActions": ["Top tasks to schedule for the upcoming week..."],
  "motivationalMessage": "End of week reflection and support..."
}
`;
}
