export interface DailyReportContext {
  ceoScore: number;
  energy: number;
  activities: Array<{ title: string; duration: number }>;
  deepWork: Array<{ title: string; duration: number }>;
  goals: number;
  skills: number;
  notifications: number;
}

export function buildDailyReport(context: DailyReportContext) {
  return {
    reportType: 'Daily Performance Report',
    generatedAt: new Date().toISOString(),
    sections: {
      metrics: {
        ceoScore: context.ceoScore,
        energy: context.energy,
      },
      activities: context.activities,
      deepWork: context.deepWork,
      goals: context.goals,
      skills: context.skills,
      unreadAlerts: context.notifications,
    },
  };
}
