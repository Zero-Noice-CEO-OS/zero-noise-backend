export interface ExecutiveReportContext {
  overallPerformance: string;
  topStrengths: string[];
  topWeaknesses: string[];
  ceoScoreAverage: number;
  goalHealth: string;
  deepWorkHealth: string;
  capabilityHealth: string;
  aiReadiness: boolean;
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
      goalHealth: context.goalHealth,
      deepWorkHealth: context.deepWorkHealth,
      capabilityHealth: context.capabilityHealth,
      aiReadiness: context.aiReadiness,
    },
  };
}
