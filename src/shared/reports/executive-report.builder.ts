export interface ExecutiveReportContext {
  overallPerformance: string;
  topStrengths: string[];
  topWeaknesses: string[];
  ceoScoreAverage: number | null;
  goalHealth: string;
  deepWorkHealth: string;
  capabilityHealth: string;
  aiReadiness: boolean;
  ceoScorePeriod: { from: Date; to: Date };
  goalMetrics: unknown;
  deepWorkMetrics: unknown;
  capabilityScore: number;
  recommendations: string[];
  reportReview: unknown;
}

export function buildExecutiveReport(context: ExecutiveReportContext) {
  return {
    reportType: 'CEO Executive Summary Report',
    generatedAt: new Date().toISOString(),
    sections: {
      overallPerformance: context.overallPerformance,
      topStrengths: context.topStrengths,
      topWeaknesses: context.topWeaknesses,
      ceoScoreAverage: context.ceoScoreAverage,
      ceoScorePeriod: context.ceoScorePeriod,
      goalHealth: context.goalHealth,
      deepWorkHealth: context.deepWorkHealth,
      capabilityHealth: context.capabilityHealth,
      aiReadiness: context.aiReadiness,
      goalMetrics: context.goalMetrics,
      deepWorkMetrics: context.deepWorkMetrics,
      capabilityScore: context.capabilityScore,
      recommendations: context.recommendations,
      latestReview: context.reportReview,
    },
  };
}
