export interface WeeklyReportContext {
  ceoScoreTrend: Array<{ date: string; score: number }>;
  goalCompletion: { total: number; completed: number };
  deepWorkTrend: Array<{ date: string; minutes: number }>;
  skillGrowth: number;
  activityDistribution: Record<string, number>;
  reportPeriod: { from: Date; to: Date };
  reportReview: unknown;
}

export function buildWeeklyReport(context: WeeklyReportContext) {
  return {
    reportType: 'Weekly System Performance Report',
    generatedAt: new Date().toISOString(),
    period: context.reportPeriod,
    sections: {
      ceoScoreTrend: context.ceoScoreTrend,
      goalCompletion: context.goalCompletion,
      deepWorkTrend: context.deepWorkTrend,
      capabilityScore: context.skillGrowth,
      activityDistribution: context.activityDistribution,
      review: context.reportReview,
    },
  };
}
