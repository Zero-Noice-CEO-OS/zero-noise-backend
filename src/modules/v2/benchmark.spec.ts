import { anonymousPercentile } from './benchmark.service';

describe('Anonymous benchmark percentiles', () => {
  it('ranks scores with a midrank for ties and rounds to five-point bands', () => {
    expect(anonymousPercentile(5, [1, 3, 5, 5, 9])).toBe(60);
    expect(anonymousPercentile(4, [1, 2, 3, 4, 5, 6])).toBe(60);
  });

  it('requires both a score and at least five peers', () => {
    expect(anonymousPercentile(5, [1, 2, 3, 4])).toBeNull();
    expect(anonymousPercentile(undefined, [1, 2, 3, 4, 5])).toBeNull();
  });
});
