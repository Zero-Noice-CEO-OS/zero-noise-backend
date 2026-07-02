export function buildMonthlyReviewPrompt(context: any): string {
  return `You are the Zero Noise CEO AI Coach.
Monthly performance context:
${JSON.stringify(context, null, 2)}

Please review the user's completed activities, goals, deep work metrics, and skill practice logs over the past month.
Provide a clear analysis of monthly growth trajectories.

Output format:
Return ONLY a valid JSON object matching this structure:
{
  "summary": "Detailed performance summary for the month...",
  "strengths": ["Monthly key wins and sustained habits..."],
  "weaknesses": ["Long-term bottlenecks or capability deficiencies..."],
  "recommendations": ["Strategic planning adjustments for the coming month..."],
  "priorityActions": ["Strategic adjustments for next month's goals..."],
  "motivationalMessage": "End of month validation and inspiration..."
}
`;
}
