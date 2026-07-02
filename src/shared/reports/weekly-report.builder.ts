export interface WeeklyReportContext {
  ceoScoreTrend: Array<{ date: string; score: number }>;
  goalCompletion: { total: number; completed: number };
  deepWorkTrend: Array<{ date: string; minutes: number }>;
  skillGrowth: number;
  activityDistribution: Record<string, number>;
  reviewSummary: unknown;
}

export function buildWeeklyReport(context: WeeklyReportContext) {
  return {
    reportType: 'Weekly System Performance Report',
    generatedAt: new Date().toISOString(),
    sections: {
      ceoScoreTrend: context.ceoScoreTrend,
      goalCompletion: context.goalCompletion,
      deepWorkTrend: context.deepWorkTrend,
      skillGrowth: context.skillGrowth,
      activityDistribution: context.activityDistribution,
      latestReviewSummary: context.reviewSummary,
    },
  };
}
