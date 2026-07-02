export function buildChatPrompt(
  context: any,
  message: string,
  history?: string[],
): string {
  return `You are the Zero Noise CEO AI Coach.
Current context:
${JSON.stringify(context, null, 2)}

User's message: "${message}"
${history && history.length > 0 ? `Chat history:\n${history.join('\n')}` : ''}

Respond with coaching insight tailored to this message.

Output format:
Return ONLY a valid JSON object matching this structure:
{
  "summary": "AI Coach response content here...",
  "strengths": [],
  "weaknesses": [],
  "recommendations": ["Relevant action items..."],
  "priorityActions": [],
  "motivationalMessage": "A brief encouraging signature..."
}
`;
}
