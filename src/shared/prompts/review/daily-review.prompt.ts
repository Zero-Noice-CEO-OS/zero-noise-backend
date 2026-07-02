export function buildDailyReviewPrompt(context: any): string {
  return `You are the Zero Noise CEO AI Coach.
Daily performance context:
${JSON.stringify(context, null, 2)}

Please review the user's completed activities, deep work sessions, skill practice metrics, and CEO Score today.
Provide a clear analysis of today's progress.

Output format:
Return ONLY a valid JSON object matching this structure:
{
  "summary": "Detailed performance summary for the day...",
  "strengths": ["What went well today..."],
  "weaknesses": ["Misses, waste blocks, focus gaps..."],
  "recommendations": ["Refinement tips for tomorrow..."],
  "priorityActions": ["Immediate adjustments for next session..."],
  "motivationalMessage": "Evening reflection message..."
}
`;
}
