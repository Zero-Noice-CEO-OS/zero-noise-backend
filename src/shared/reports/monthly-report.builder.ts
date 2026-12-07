export interface MonthlyReportContext {
  monthlyTrends: Array<{ date: string; score: number }>;
  capabilityGrowth: number;
  goalCompletion: { total: number; completed: number };
  focusTime: number;
  activityBreakdown: Record<string, number>;
  reportPeriod: { from: Date; to: Date };
  reportReview: unknown;
}

export function buildMonthlyReport(context: MonthlyReportContext) {
  return {
    reportType: 'Monthly Strategic Performance Report',
    generatedAt: new Date().toISOString(),
    period: context.reportPeriod,
    sections: {
      monthlyTrends: context.monthlyTrends,
      capabilityScore: context.capabilityGrowth,
      goalCompletion: context.goalCompletion,
      totalFocusTimeMinutes: context.focusTime,
      activityBreakdown: context.activityBreakdown,
      review: context.reportReview,
    },
  };
}
