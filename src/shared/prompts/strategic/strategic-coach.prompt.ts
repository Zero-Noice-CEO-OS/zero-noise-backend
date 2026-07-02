export function buildStrategicPrompt(
  context: any,
  customQuestion?: string,
): string {
  return `You are the Zero Noise CEO AI Coach.
Strategic context:
${JSON.stringify(context, null, 2)}

${customQuestion ? `User's strategic focus question: ${customQuestion}` : ''}

Please analyze the user's overall system dynamics, capability scores, goal trajectories, and focus shares.
Provide strategic advice.

Output format:
Return ONLY a valid JSON object matching this structure:
{
  "summary": "High-level strategic analysis...",
  "strengths": ["Systemic capabilities and leverage points..."],
  "weaknesses": ["Core risks, waste bottlenecks, and skills issues..."],
  "recommendations": ["Sustained strategic recommendations..."],
  "priorityActions": ["Strategic priority items (next 30-90 days)..."],
  "motivationalMessage": "A CEO-level reminder on strategic execution..."
}
`;
}
