import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface BlogArticle {
  title: string;
  description: string;
  content: string;
  url: string;
  image: string;
  publishedAt: string;
  source: {
    name: string;
    url: string;
  };
  category: string;
  slug: string;
}

@Injectable()
export class BlogService {
  private readonly logger = new Logger(BlogService.name);
  private readonly apiKey: string;
  private cache: Record<string, { data: BlogArticle[]; expires: number }> = {};

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('GNEWS_API_KEY') || '';
  }

  private generateSlug(title: string): string {
    return title
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/[\s_]+/g, '-');
  }

  async getArticles(category: string, query?: string): Promise<BlogArticle[]> {
    const cacheKey = `${category || 'general'}_${query || ''}`;
    const cached = this.cache[cacheKey];
    if (cached && cached.expires > Date.now()) {
      return cached.data;
    }

    if (!this.apiKey) {
      this.logger.warn('GNEWS_API_KEY is not defined. Returning mock fallback articles.');
      return this.getFallbackMockArticles();
    }

    try {
      const q = query ? `${category} AND ${query}` : category || 'startup';
      const url = `https://gnews.io/api/v4/search?q=${encodeURIComponent(
        q,
      )}&lang=en&token=${this.apiKey}`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`GNews error: status code ${res.status}`);
      }

      const raw = await res.json();
      const articles: BlogArticle[] = (raw.articles || []).map((art: any) => ({
        title: art.title,
        description: art.description,
        content: art.content || art.description,
        url: art.url,
        image: art.image || 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?q=80&w=600',
        publishedAt: art.publishedAt,
        source: {
          name: art.source?.name || 'GNews',
          url: art.source?.url || '#',
        },
        category: category || 'General',
        slug: this.generateSlug(art.title),
      }));

      // Cache for 12 minutes
      this.cache[cacheKey] = {
        data: articles,
        expires: Date.now() + 12 * 60 * 1000,
      };

      return articles;
    } catch (e: any) {
      this.logger.error(`Error querying GNews articles: ${e.message}`);
      return this.getFallbackMockArticles();
    }
  }

  private getFallbackMockArticles(): BlogArticle[] {
    return [
      {
        title: 'The 90-Minute Focus Rule: Why Interrupted Work Blocks Kill SaaS Velocity',
        description: 'Research shows that even a single chat alert can delay executive context re-alignment by up to 23 minutes. We analyze why blocking morning hours is non-negotiable.',
        content: 'Research shows that even a single chat alert can delay executive context re-alignment by up to 23 minutes. We analyze why blocking morning hours is non-negotiable. Real high-performance velocity requires compounding focus periods without constant context shifting.',
        url: 'https://gnews.io',
        image: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?q=80&w=600',
        publishedAt: new Date().toISOString(),
        source: { name: 'Zero Noise Editorial', url: 'https://gnews.io' },
        category: 'Productivity',
        slug: 'the-90-minute-focus-rule',
      },
      {
        title: 'How to Balance Building and Selling: The Founder Audit Framework',
        description: 'Categorizing tasks into Build vs Sell vs Maintain to ensure strategic high-leverage focus remains above 70%.',
        content: 'Categorizing tasks into Build vs Sell vs Maintain to ensure strategic high-leverage focus remains above 70%. A startup lives and dies by speed. Do not focus purely on building or marketing; strike a balance daily.',
        url: 'https://gnews.io',
        image: 'https://images.unsplash.com/photo-1519389950473-47ba0277781c?q=80&w=600',
        publishedAt: new Date().toISOString(),
        source: { name: 'Zero Noise Editorial', url: 'https://gnews.io' },
        category: 'Leadership',
        slug: 'how-to-balance-building-and-selling-the-founder-audit-framework',
      },
      {
        title: 'Demystifying the Executive Capability Radar Score Index',
        description: 'A look into the math behind leadership index tracking: balancing speed, focus, quality, and scaling.',
        content: 'A look into the math behind leadership index tracking: balancing speed, focus, quality, and scaling. Measuring and tracking KPIs daily helps startup founders build compounding execution habits.',
        url: 'https://gnews.io',
        image: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?q=80&w=600',
        publishedAt: new Date().toISOString(),
        source: { name: 'Zero Noise Editorial', url: 'https://gnews.io' },
        category: 'Metrics',
        slug: 'demystifying-the-executive-capability-radar-score-index',
      },
    ];
  }
}
