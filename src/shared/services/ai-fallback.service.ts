import { Injectable } from '@nestjs/common';
import { AIResponseStructure } from '../parsers/ai-response.parser';

interface FallbackContext {
  summary?: {
    energy?: number;
    currentCeoScore?: number;
  };
  dailyLog?: {
    energy?: number;
    ceoScore?: number;
  };
}

@Injectable()
export class AIFallbackService {
  generateFallback(context: unknown, requestType: string): AIResponseStructure {
    const summary = "I am currently analyzing your performance data. Focus on completing your daily priorities and tracking your deep work targets to align your executive score.";
    const strengths: string[] = [];
    const weaknesses: string[] = [];
    const recommendations: string[] = [];
    const priorityActions: string[] = [];
    let motivationalMessage = 'Stay focused on your daily execution roadmap.';

    const typedContext = context as FallbackContext;
    const energy =
      typedContext?.summary?.energy ?? typedContext?.dailyLog?.energy ?? 7;
    const ceoScore =
      typedContext?.summary?.currentCeoScore ??
      typedContext?.dailyLog?.ceoScore ??
      70;

    if (energy < 5) {
      weaknesses.push('Low energy level detected.');
      recommendations.push(
        'Safeguard energy. Deprioritize non-essential maintenance tasks.',
      );
    } else {
      strengths.push('High energy availability.');
    }

    if (ceoScore < 60) {
      weaknesses.push('Low CEO score trajectory.');
      recommendations.push(
        'Review check-in alignments and increase deep work focus block completion rates.',
      );
    } else {
      strengths.push('Excellent CEO score momentum.');
    }

    priorityActions.push(
      'Complete the current morning check-in and priority listing.',
    );
    priorityActions.push('Protect your deep work focus schedule.');

    if (requestType === 'MORNING_COACH') {
      motivationalMessage =
        'Execute on your top priorities and keep a high pace.';
    } else if (requestType === 'REVIEW_COACH') {
      motivationalMessage =
        "Examine today's metrics and wins before ending your day.";
    }

    return {
      summary,
      strengths,
      weaknesses,
      recommendations,
      priorityActions,
      motivationalMessage,
    };
  }
}
