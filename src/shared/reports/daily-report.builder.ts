export interface DailyReportContext {
  ceoScore: number;
  energy: number | null;
  activities: Array<{ title: string; duration: number }>;
  deepWork: Array<{ title: string; duration: number }>;
  goals: number;
  skills: number;
  notifications: number;
  reportDate: Date;
  reportReview: unknown;
}

export function buildDailyReport(context: DailyReportContext) {
  return {
    reportType: 'Daily Performance Report',
    generatedAt: new Date().toISOString(),
    reportDate: context.reportDate,
    sections: {
      metrics: {
        ceoScore: context.ceoScore,
        energy: context.energy,
      },
      activities: context.activities,
      deepWork: context.deepWork,
      goals: context.goals,
      capabilityScore: context.skills,
      unreadAlerts: context.notifications,
      review: context.reportReview,
    },
  };
}
