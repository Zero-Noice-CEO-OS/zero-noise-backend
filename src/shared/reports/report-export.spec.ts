import { exportReport } from './report-export';

describe('performance report exports', () => {
  const report = {
    date: new Date('2026-07-01T00:00:00.000Z'),
    summary: 'Cut "Waste", then review focus.\nCheck again tomorrow.',
    sections: {
      metrics: { ceoScore: 0, deepWorkMinutes: 83 },
      recommendations: ['Protect focus time', '=UntrustedText'],
      recoveryData: null,
    },
  };

  it('exports nested CSV fields, including zero metrics, and escapes user text', async () => {
    const { content, type, filename } = await exportReport(report, 'Review', 'review', 'csv');
    const csv = content.toString('utf8');

    expect(type).toBe('text/csv; charset=utf-8');
    expect(filename).toBe('review.csv');
    expect(csv).toContain('"date","2026-07-01T00:00:00.000Z"');
    expect(csv).toContain('"summary","Cut ""Waste"", then review focus.\nCheck again tomorrow."');
    expect(csv).toContain('"sections.metrics.ceoScore","0"');
    expect(csv).toContain('"sections.metrics.deepWorkMinutes","83"');
    expect(csv).toContain('"sections.recommendations[1]","Protect focus time"');
    expect(csv).toContain('"sections.recommendations[2]","\'=UntrustedText"');
    expect(csv).toContain('"sections.recoveryData",""');
  });

  it('preserves the full report structure in JSON', async () => {
    const { content, type, filename } = await exportReport(report, 'Review', 'review', 'json');

    expect(type).toBe('application/json');
    expect(filename).toBe('review.json');
    expect(JSON.parse(content.toString('utf8'))).toEqual({
      ...report,
      date: report.date.toISOString(),
    });
  });

  it('writes a titled PDF and paginates long report content', async () => {
    const { content, type, filename } = await exportReport({
      ...report,
      summary: Array.from({ length: 150 }, (_, index) => `Review line ${index + 1}`).join('\n'),
    }, 'Executive Performance Report', 'executive-report', 'pdf');
    const pdf = content.toString('latin1');

    expect(type).toBe('application/pdf');
    expect(filename).toBe('executive-report.pdf');
    expect(pdf).toMatch(/^%PDF-/);
    expect(pdf).toContain('Executive Performance Report');
    expect(pdf.match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(1);
    expect(pdf.trimEnd()).toMatch(/%%EOF$/);
  });
});
