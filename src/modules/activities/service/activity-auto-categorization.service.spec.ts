import { performance } from 'node:perf_hooks';
import { ActivityCategory } from '@prisma/client';
import { ActivityAutoCategorizationService } from './activity-auto-categorization.service';

describe('ActivityAutoCategorizationService', () => {
  const classifier = new ActivityAutoCategorizationService();
  const cases: Array<[string, ActivityCategory]> = [
    ['Shipped API endpoint', 'Build'],
    ['Fix bug in login flow', 'Build'],
    ['Deploy feature to production', 'Build'],
    ['Refactor backend code', 'Build'],
    ['Customer sales pitch call', 'Sell'],
    ['Demo product to prospect', 'Sell'],
    ['Close enterprise deal', 'Sell'],
    ['Outreach to new leads', 'Sell'],
    ['1:1 with team member', 'Lead'],
    ['Hiring interview for engineer', 'Lead'],
    ['Strategy board meeting', 'Lead'],
    ['Team retro and planning', 'Lead'],
    ['Read industry research report', 'Learn'],
    ['Take online course', 'Learn'],
    ['Practice new skill', 'Learn'],
    ['Study documentation', 'Learn'],
    ['Watch a YouTube tutorial on coding', 'Learn'],
    ['Clear email inbox', 'Maintain'],
    ['Accounting and expenses', 'Maintain'],
    ['Ops review and monitoring', 'Maintain'],
    ['Update documentation', 'Maintain'],
    ['Respond to a customer support ticket', 'Maintain'],
    ['Scrolling Twitter', 'Waste'],
    ['Doomscrolling social media', 'Waste'],
    ['Watching random YouTube', 'Waste'],
    ['Procrastinating on tasks', 'Waste'],
  ];

  it.each(cases)('categorizes "%s" as %s within one second', (title, category) => {
    const started = performance.now();
    const result = classifier.autoCategorize({ title });

    expect(performance.now() - started).toBeLessThan(1000);
    expect(result).toMatchObject({ category, source: 'rule' });
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.confidence).toBeLessThanOrEqual(1);
    expect(result.reason).toBeTruthy();
  });

  it('uses the description when the title is vague', () => {
    expect(classifier.autoCategorize({
      title: 'Afternoon work',
      description: 'Prepared a customer demo and sales pitch for a new prospect.',
    }).category).toBe(ActivityCategory.Sell);
  });

  it('ignores keywords embedded in unrelated words', () => {
    expect(classifier.autoCategorize({ title: 'Read the feedback about the dashboard' }).category)
      .toBe(ActivityCategory.Learn);
  });

  it('uses Maintain with low confidence when there is no clear match', () => {
    expect(classifier.autoCategorize({ title: 'Something vague' })).toMatchObject({
      category: ActivityCategory.Maintain,
      confidence: 0,
      source: 'rule',
    });
  });
});
