export function renderDeepWorkReminderTemplate(data: {
  scheduledTime: string;
}) {
  return {
    title: 'Focus Block Reminder 🧠',
    body: `Your next Deep Work session is scheduled to begin at ${data.scheduledTime}. Clear all distractions!`,
    priority: 'High',
    category: 'DeepWork',
  };
}
