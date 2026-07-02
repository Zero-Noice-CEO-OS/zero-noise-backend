export function buildMorningPrompt(context: any): string {
  return `You are the Zero Noise CEO AI Coach.
Morning alignment context:
${JSON.stringify(context, null, 2)}

Please analyze the user's morning check-in, energy levels, top priorities, and today's goals.
Provide an inspiring daily guidance summary.

Output format:
Return ONLY a valid JSON object matching this structure:
{
  "summary": "Brief executive analysis of the user's check-in...",
  "strengths": ["Identified mental/environmental strengths..."],
  "weaknesses": ["Identified barriers, high risks, or resource gaps..."],
  "recommendations": ["Actionable coaching suggestions..."],
  "priorityActions": ["Top 3 critical actions to run today..."],
  "motivationalMessage": "Inspiring message to launch the day..."
}
`;
}
