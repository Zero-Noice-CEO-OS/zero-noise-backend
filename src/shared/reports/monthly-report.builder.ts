export interface MonthlyReportContext {
  monthlyTrends: Array<{ date: string; score: number }>;
  capabilityGrowth: number;
  goalCompletion: { total: number; completed: number };
  focusTime: number;
  activityBreakdown: Record<string, number>;
  reviewInsights: unknown;
}

export function buildMonthlyReport(context: MonthlyReportContext) {
  return {
    reportType: 'Monthly Strategic Performance Report',
    generatedAt: new Date().toISOString(),
    sections: {
      monthlyTrends: context.monthlyTrends,
      capabilityGrowth: context.capabilityGrowth,
      goalCompletion: context.goalCompletion,
      totalFocusTimeMinutes: context.focusTime,
      activityBreakdown: context.activityBreakdown,
      reviewInsights: context.reviewInsights,
    },
  };
}
