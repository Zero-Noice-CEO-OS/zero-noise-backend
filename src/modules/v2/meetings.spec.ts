import { parseMeetingSummary, summarizeLocally } from './meetings.service';

describe('Meeting summary processing', () => {
  it('accepts structured model output including a JSON code fence', () => {
    const fence = String.fromCharCode(96).repeat(3);
    const summary = { summary: 'The team reviewed the launch.', actionItems: ['Sam will update the plan.'] };
    expect(parseMeetingSummary(fence + 'json\n' + JSON.stringify(summary) + '\n' + fence)).toEqual(summary);
  });

  it('rejects malformed model output and extracts explicit actions locally', () => {
    expect(() => parseMeetingSummary('{"summary": "Done", "actionItems": "Not a list"}')).toThrow();
    expect(summarizeLocally('We reviewed the launch.\nAction: Email the pilot group\nMina will book the demo.'))
      .toEqual({
        summary: 'We reviewed the launch. Mina will book the demo.',
        actionItems: ['Email the pilot group', 'Mina will book the demo.'],
      });
  });
});
