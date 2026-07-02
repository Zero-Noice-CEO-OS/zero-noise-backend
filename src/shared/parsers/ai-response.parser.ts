import { Injectable } from '@nestjs/common';

export interface AIResponseStructure {
  summary: string;
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
  priorityActions: string[];
  motivationalMessage: string;
}

interface ParsedAIResponse {
  summary?: unknown;
  strengths?: unknown;
  weaknesses?: unknown;
  recommendations?: unknown;
  priorityActions?: unknown;
  motivationalMessage?: unknown;
}

@Injectable()
export class AIResponseParser {
  parse(rawResponse: string): AIResponseStructure {
    const fallback: AIResponseStructure = {
      summary:
        'Unable to parse AI response. System operating in diagnostic backup mode.',
      strengths: [],
      weaknesses: [],
      recommendations: ['Review metrics manually inside the dashboard.'],
      priorityActions: [],
      motivationalMessage: 'Focus on your core priorities today.',
    };

    if (!rawResponse) {
      return fallback;
    }

    try {
      let cleanText = rawResponse.trim();

      const jsonMatch = cleanText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        cleanText = jsonMatch[0];
      }

      const parsed = JSON.parse(cleanText) as ParsedAIResponse;

      const summaryVal =
        typeof parsed.summary === 'string' ? parsed.summary : fallback.summary;
      const motivationalVal =
        typeof parsed.motivationalMessage === 'string'
          ? parsed.motivationalMessage
          : fallback.motivationalMessage;

      const strengthsVal = Array.isArray(parsed.strengths)
        ? parsed.strengths.map(String)
        : [];
      const weaknessesVal = Array.isArray(parsed.weaknesses)
        ? parsed.weaknesses.map(String)
        : [];
      const recommendationsVal = Array.isArray(parsed.recommendations)
        ? parsed.recommendations.map(String)
        : fallback.recommendations;
      const priorityActionsVal = Array.isArray(parsed.priorityActions)
        ? parsed.priorityActions.map(String)
        : [];

      return {
        summary: summaryVal,
        strengths: strengthsVal,
        weaknesses: weaknessesVal,
        recommendations: recommendationsVal,
        priorityActions: priorityActionsVal,
        motivationalMessage: motivationalVal,
      };
    } catch {
      return fallback;
    }
  }
}
