import { Injectable, Logger } from '@nestjs/common';
import { ActivityCategory } from '@prisma/client';
import { GeminiService } from '../../ai/service/gemini.service';
import { ConfigService } from '@nestjs/config';

export interface AutoCategorizeInput {
  title: string;
  notes?: string;
}

export interface AutoCategorizeResult {
  category: ActivityCategory;
  suggestedValueScore: number;
  confidence: number;
  reason: string;
  source: 'rule' | 'ai';
}

/**
 * ActivityAutoCategorizationService implements PRD Section 6B & Section 7 Activity Flow.
 *
 * It provides a fast deterministic keyword/rule classifier for the 6 PRD categories:
 *   Build, Sell, Lead, Learn, Maintain, Waste
 *
 * When confidence is low and AI is enabled, it falls back to Gemini for classification.
 */
@Injectable()
export class ActivityAutoCategorizationService {
  private readonly logger = new Logger(ActivityAutoCategorizationService.name);

  /** Keyword rules per category. Each rule maps a set of keywords to a category. */
  private readonly rules: Array<{
    category: ActivityCategory;
    keywords: string[];
    reason: string;
  }> = [
    {
      category: 'Build',
      keywords: [
        'code', 'coding', 'feature', 'bug', 'deploy', 'deployment', 'build', 'develop',
        'development', 'implement', 'implementation', 'refactor', 'test', 'testing',
        'api', 'endpoint', 'shipped', 'ship', 'commit', 'push', 'pull request', 'pr ',
        'frontend', 'backend', 'fullstack', 'stack', 'program', 'programming', 'script',
        'engineering', 'engineer', 'architecture', 'ci/cd', 'ci cd', 'release', 'merge',
        'fix', 'patch', 'upgrade', 'upgrade dependency', 'docker', 'k8s', 'kubernetes',
      ],
      reason: 'Activity involves building, coding, or shipping product features.',
    },
    {
      category: 'Sell',
      keywords: [
        'sales', 'sell', 'pitch', 'demo', 'outreach', 'close', 'closing', 'deal',
        'customer', 'client', 'prospect', 'lead gen', 'lead generation', 'pipeline',
        'quota', 'revenue', 'conversion', 'follow up', 'follow-up', 'meeting', 'call',
        'proposal', 'contract', 'negotiation', 'negotiate', 'enterprise', 'b2b', 'b2c',
        'account', 'account exec', 'ae', 'sdr', 'bd', 'business development', 'marketing',
        'campaign', 'ad', 'ads', 'seo', 'sem', 'social media marketing', 'content marketing',
      ],
      reason: 'Activity involves selling, customer outreach, or revenue generation.',
    },
    {
      category: 'Lead',
      keywords: [
        '1:1', '1on1', 'one on one', '1:1 meeting', 'hiring', 'hire', 'recruit',
        'team', 'board', 'strategy', 'leadership', 'manage', 'management', 'mentor',
        'mentoring', 'coach', 'coaching', 'review', 'performance', 'retro', 'retrospective',
        'standup', 'stand-up', 'sync', 'planning', 'roadmap', 'vision', 'org', 'culture',
        'onboarding', 'offboarding', 'interview', 'interviewing', 'feedback', 'delegation',
        'delegate', 'escalation', 'stakeholder', 'cross-functional', 'alignment',
      ],
      reason: 'Activity involves leading, managing, or aligning people and teams.',
    },
    {
      category: 'Learn',
      keywords: [
        'read', 'reading', 'course', 'research', 'practice', 'learn', 'learning',
        'study', 'training', 'workshop', 'webinar', 'tutorial', 'document', 'docs',
        'book', 'article', 'paper', 'whitepaper', 'certification', 'cert', 'upskill',
        'skill', 'knowledge', 'understand', 'explore', 'experiment', 'prototype',
        'proof of concept', 'poc', 'investigate', 'investigation', 'analyze', 'analysis',
      ],
      reason: 'Activity involves learning, research, or skill development.',
    },
    {
      category: 'Maintain',
      keywords: [
        'admin', 'accounting', 'ops', 'operations', 'inbox', 'email', 'slack',
        'meetings', 'scheduling', 'calendar', 'planning', 'organize', 'organization',
        'cleanup', 'cleanup', 'update', 'documentation', 'doc', 'notes', 'report',
        'invoice', 'billing', 'finance', 'budget', 'expense', 'tax', 'compliance',
        'legal', 'hr', 'payroll', 'benefits', 'travel', 'booking', 'errand', 'errands',
        'maintenance', 'monitor', 'monitoring', 'alert', 'oncall', 'on-call', 'support',
        'ticket', 'issue', 'triage', 'process', 'workflow', 'automation', 'tooling',
      ],
      reason: 'Activity involves administrative, operational, or maintenance work.',
    },
    {
      category: 'Waste',
      keywords: [
        'doomscroll', 'scroll', 'scrolling', 'social', 'twitter', 'x.com', 'instagram',
        'tiktok', 'facebook', 'reddit', 'youtube', 'netflix', 'watch', 'watching',
        'game', 'gaming', 'play', 'playing', 'distraction', 'procrastinate', 'procrastination',
        'random', 'aimless', 'waste', 'idle', 'binge', 'meme', 'memes', 'news',
        'newsfeed', 'feed', 'notification', 'notifications', 'phone', 'distract',
      ],
      reason: 'Activity appears to be low-value or distracting.',
    },
  ];

  /** Minimum confidence threshold to accept a rule-based classification. */
  private readonly confidenceThreshold = 0.3;

  constructor(
    private readonly configService: ConfigService,
    private readonly geminiService: GeminiService,
  ) {}

  /**
   * Normalizes text for keyword matching: lowercased, trimmed.
   */
  private normalize(text: string): string {
    return (text || '').toLowerCase().trim();
  }

  /**
   * Runs the deterministic keyword classifier.
   * Returns the best-matching category with a confidence score based on keyword density.
   */
  private classifyByRules(input: AutoCategorizeInput): AutoCategorizeResult {
    const haystack = this.normalize(`${input.title} ${input.notes ?? ''}`);
    const words = haystack.split(/\s+/).filter(Boolean);
    const totalWords = words.length || 1;

    let best: {
      category: ActivityCategory;
      score: number;
      matched: string[];
      reason: string;
    } = { category: 'Maintain', score: 0, matched: [], reason: 'Default category' };

    for (const rule of this.rules) {
      const matched: string[] = [];
      for (const kw of rule.keywords) {
        // Match whole keyword as substring (handles multi-word keywords)
        if (haystack.includes(kw)) {
          matched.push(kw);
        }
      }
      // Confidence = fraction of words that matched, boosted by number of distinct keywords
      const keywordBoost = Math.min(1, matched.length / 3);
      const density = matched.length / totalWords;
      const score = Math.min(1, density * 0.6 + keywordBoost * 0.4);

      if (score > best.score) {
        best = { category: rule.category, score, matched, reason: rule.reason };
      }
    }

    return {
      category: best.category,
      suggestedValueScore: this.suggestValueScore(best.category, best.score),
      confidence: Math.round(best.score * 100) / 100,
      reason: best.reason,
      source: 'rule',
    };
  }

  /**
   * Suggests a value score (1-10) based on category and confidence.
   * Build/Sell/Learn get higher base; Waste gets low; Maintain gets medium.
   */
  private suggestValueScore(category: ActivityCategory, confidence: number): number {
    const base: Record<ActivityCategory, number> = {
      Build: 8,
      Sell: 8,
      Lead: 7,
      Learn: 7,
      Maintain: 5,
      Waste: 2,
    };
    // Blend base with confidence to avoid over/under-rating
    const score = base[category] * (0.6 + 0.4 * confidence);
    return Math.max(1, Math.min(10, Math.round(score)));
  }

  /**
   * Calls Gemini to classify the activity when rule confidence is low.
   * Returns structured JSON with category, confidence, and reason.
   */
  private async classifyByAi(input: AutoCategorizeInput): Promise<AutoCategorizeResult> {
    const prompt = `Classify this activity into exactly one of these categories: Build, Sell, Lead, Learn, Maintain, Waste.
Build = coding, shipping, product features.
Sell = sales, customers, revenue, outreach.
Lead = team, hiring, strategy, management.
Learn = reading, research, courses, practice.
Maintain = admin, ops, email, meetings, accounting.
Waste = scrolling, social media, distractions, low-value.

Return ONLY a JSON object (no markdown) with this exact shape:
{"category": "<one of the six>", "confidence": <0-1 number>, "reason": "<short explanation>"}`;

    const text = `${prompt}\n\nActivity title: ${input.title}\nNotes: ${input.notes ?? ''}`;

    try {
      const raw = await this.geminiService.generateText(text);
      // Clean potential markdown fences
      const cleaned = raw
        .replace(/```json/g, '')
        .replace(/```/g, '')
        .trim();
      const parsed = JSON.parse(cleaned);
      const category = this.normalizeCategory(parsed.category);
      const confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0.5));
      const reason = String(parsed.reason || 'AI classification');

      return {
        category,
        suggestedValueScore: this.suggestValueScore(category, confidence),
        confidence: Math.round(confidence * 100) / 100,
        reason,
        source: 'ai',
      };
    } catch (err) {
      this.logger.warn(`Gemini classification failed, falling back to rules: ${err}`);
      return this.classifyByRules(input);
    }
  }

  /**
   * Normalizes a raw category string to a valid ActivityCategory enum value.
   */
  private normalizeCategory(raw: unknown): ActivityCategory {
    const valid: ActivityCategory[] = ['Build', 'Sell', 'Lead', 'Learn', 'Maintain', 'Waste'];
    const normalized = String(raw || '').trim();
    const match = valid.find((v) => v.toLowerCase() === normalized.toLowerCase());
    return match || 'Maintain';
  }

  /**
   * Main entry point: classifies an activity using rules first, then Gemini fallback
   * when confidence is below threshold and AI is enabled.
   */
  async autoCategorize(input: AutoCategorizeInput): Promise<AutoCategorizeResult> {
    const ruleResult = this.classifyByRules(input);

    // AI fallback only when confidence is low and AI is enabled
    const aiEnabled = this.configService.get<boolean>('AI_ENABLED', true);
    if (
      ruleResult.confidence < this.confidenceThreshold &&
      aiEnabled
    ) {
      const aiResult = await this.classifyByAi(input);
      // Prefer AI result if it has higher confidence
      if (aiResult.confidence >= ruleResult.confidence) {
        return aiResult;
      }
    }

    return ruleResult;
  }

  /**
   * Convenience method for use in ActivitiesService.create when category is omitted.
   */
  async categorizeForCreate(input: AutoCategorizeInput): Promise<ActivityCategory> {
    const result = await this.autoCategorize(input);
    return result.category;
  }
}
