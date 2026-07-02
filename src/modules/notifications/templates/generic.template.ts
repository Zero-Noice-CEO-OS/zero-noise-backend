export function renderGenericTemplate(data: { title: string; body: string }) {
  return {
    title: data.title,
    body: data.body,
    priority: 'Low',
    category: 'System',
  };
}
