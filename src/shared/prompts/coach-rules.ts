/** Shared instructions that keep every coach answer grounded in the user's own data and short. */
export const GROUNDING_RULES = `RULES:
- Use ONLY the facts in DATA. Cite the user's real numbers (CEO score, minutes, %, energy), goal titles and their own words (wins, misses, lessons, priorities).
- Never invent data. If something is null or 0, say it plainly (e.g. "no deep work logged yet") and suggest the one step that fixes it.
- noisePct = share of logged time spent on Waste; above 20% is a noise alert. highValuePct = Build + Sell + Lead share.
- Be specific and brief: summary at most 3 sentences; each list 2-3 items, each under 22 words, each tied to a number or goal.`;

export const JSON_SHAPE = `Return ONLY one JSON object:
{"summary":"...","strengths":["..."],"weaknesses":["..."],"recommendations":["..."],"priorityActions":["..."],"motivationalMessage":"..."}`;

export const data = (context: unknown) => `DATA: ${JSON.stringify(context)}`;
