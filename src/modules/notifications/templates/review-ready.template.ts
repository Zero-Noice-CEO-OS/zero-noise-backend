export function renderReviewReadyTemplate(data: { reviewType: string }) {
  return {
    title: 'Performance Review Generated 📊',
    body: `Your ${data.reviewType} performance review is ready for evaluation and feedback.`,
    priority: 'Medium',
    category: 'Review',
  };
}
