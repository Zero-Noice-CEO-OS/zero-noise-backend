export function renderGoalCompletedTemplate(data: { goalTitle: string }) {
  return {
    title: 'Goal Achieved! 🎉',
    body: `Congratulations! You have successfully completed your goal: "${data.goalTitle}". Great execution.`,
    priority: 'Medium',
    category: 'Goal',
  };
}
