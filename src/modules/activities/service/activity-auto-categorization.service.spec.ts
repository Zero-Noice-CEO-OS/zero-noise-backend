import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ActivityAutoCategorizationService } from './activity-auto-categorization.service';
import { GeminiService } from '../../ai/service/gemini.service';
import { ActivityCategory } from '@prisma/client';

describe('ActivityAutoCategorizationService', () => {
  let service: ActivityAutoCategorizationService;
  let geminiService: jest.Mocked<GeminiService>;
  let configService: jest.Mocked<ConfigService>;

  beforeEach(async () => {
    geminiService = {
      generateText: jest.fn(),
      callGemini: jest.fn(),
    } as unknown as jest.Mocked<GeminiService>;

    configService = {
      get: jest.fn().mockReturnValue(true), // AI_ENABLED = true by default
    } as unknown as jest.Mocked<ConfigService>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActivityAutoCategorizationService,
        { provide: GeminiService, useValue: geminiService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<ActivityAutoCategorizationService>(
      ActivityAutoCategorizationService,
    );
  });

  describe('Build category', () => {
    it('should categorize "Shipped API endpoint" as Build', async () => {
      const result = await service.autoCategorize({
        title: 'Shipped API endpoint',
      });
      expect(result.category).toBe(ActivityCategory.Build);
    });

    it('should categorize "Fix bug in login flow" as Build', async () => {
      const result = await service.autoCategorize({
        title: 'Fix bug in login flow',
      });
      expect(result.category).toBe(ActivityCategory.Build);
    });

    it('should categorize "Deploy feature to production" as Build', async () => {
      const result = await service.autoCategorize({
        title: 'Deploy feature to production',
      });
      expect(result.category).toBe(ActivityCategory.Build);
    });

    it('should categorize "Refactor backend code" as Build', async () => {
      const result = await service.autoCategorize({
        title: 'Refactor backend code',
      });
      expect(result.category).toBe(ActivityCategory.Build);
    });
  });

  describe('Sell category', () => {
    it('should categorize "Customer sales pitch call" as Sell', async () => {
      const result = await service.autoCategorize({
        title: 'Customer sales pitch call',
      });
      expect(result.category).toBe(ActivityCategory.Sell);
    });

    it('should categorize "Demo product to prospect" as Sell', async () => {
      const result = await service.autoCategorize({
        title: 'Demo product to prospect',
      });
      expect(result.category).toBe(ActivityCategory.Sell);
    });

    it('should categorize "Close enterprise deal" as Sell', async () => {
      const result = await service.autoCategorize({
        title: 'Close enterprise deal',
      });
      expect(result.category).toBe(ActivityCategory.Sell);
    });

    it('should categorize "Outreach to new leads" as Sell', async () => {
      const result = await service.autoCategorize({
        title: 'Outreach to new leads',
      });
      expect(result.category).toBe(ActivityCategory.Sell);
    });
  });

  describe('Lead category', () => {
    it('should categorize "1:1 with team member" as Lead', async () => {
      const result = await service.autoCategorize({
        title: '1:1 with team member',
      });
      expect(result.category).toBe(ActivityCategory.Lead);
    });

    it('should categorize "Hiring interview for engineer" as Lead', async () => {
      const result = await service.autoCategorize({
        title: 'Hiring interview for engineer',
      });
      expect(result.category).toBe(ActivityCategory.Lead);
    });

    it('should categorize "Strategy board meeting" as Lead', async () => {
      const result = await service.autoCategorize({
        title: 'Strategy board meeting',
      });
      expect(result.category).toBe(ActivityCategory.Lead);
    });

    it('should categorize "Team retro and planning" as Lead', async () => {
      const result = await service.autoCategorize({
        title: 'Team retro and planning',
      });
      expect(result.category).toBe(ActivityCategory.Lead);
    });
  });

  describe('Learn category', () => {
    it('should categorize "Read industry research report" as Learn', async () => {
      const result = await service.autoCategorize({
        title: 'Read industry research report',
      });
      expect(result.category).toBe(ActivityCategory.Learn);
    });

    it('should categorize "Take online course" as Learn', async () => {
      const result = await service.autoCategorize({
        title: 'Take online course',
      });
      expect(result.category).toBe(ActivityCategory.Learn);
    });

    it('should categorize "Practice new skill" as Learn', async () => {
      const result = await service.autoCategorize({
        title: 'Practice new skill',
      });
      expect(result.category).toBe(ActivityCategory.Learn);
    });

    it('should categorize "Study documentation" as Learn', async () => {
      const result = await service.autoCategorize({
        title: 'Study documentation',
      });
      expect(result.category).toBe(ActivityCategory.Learn);
    });
  });

  describe('Maintain category', () => {
    it('should categorize "Clear email inbox" as Maintain', async () => {
      const result = await service.autoCategorize({
        title: 'Clear email inbox',
      });
      expect(result.category).toBe(ActivityCategory.Maintain);
    });

    it('should categorize "Accounting and expenses" as Maintain', async () => {
      const result = await service.autoCategorize({
        title: 'Accounting and expenses',
      });
      expect(result.category).toBe(ActivityCategory.Maintain);
    });

    it('should categorize "Ops review and monitoring" as Maintain', async () => {
      const result = await service.autoCategorize({
        title: 'Ops review and monitoring',
      });
      expect(result.category).toBe(ActivityCategory.Maintain);
    });

    it('should categorize "Update documentation" as Maintain', async () => {
      const result = await service.autoCategorize({
        title: 'Update documentation',
      });
      expect(result.category).toBe(ActivityCategory.Maintain);
    });
  });

  describe('Waste category', () => {
    it('should categorize "Scrolling Twitter" as Waste', async () => {
      const result = await service.autoCategorize({
        title: 'Scrolling Twitter',
      });
      expect(result.category).toBe(ActivityCategory.Waste);
    });

    it('should categorize "Doomscrolling social media" as Waste', async () => {
      const result = await service.autoCategorize({
        title: 'Doomscrolling social media',
      });
      expect(result.category).toBe(ActivityCategory.Waste);
    });

    it('should categorize "Watching random YouTube" as Waste', async () => {
      const result = await service.autoCategorize({
        title: 'Watching random YouTube',
      });
      expect(result.category).toBe(ActivityCategory.Waste);
    });

    it('should categorize "Procrastinating on tasks" as Waste', async () => {
      const result = await service.autoCategorize({
        title: 'Procrastinating on tasks',
      });
      expect(result.category).toBe(ActivityCategory.Waste);
    });
  });

  describe('Fallback behavior', () => {
    it('should use rule-based classification when confidence is high', async () => {
      const result = await service.autoCategorize({
        title: 'Shipped API endpoint',
      });
      expect(result.source).toBe('rule');
      expect(result.confidence).toBeGreaterThan(0.3);
    });

    it('should fall back to Gemini when confidence is low and AI is enabled', async () => {
      // Use a vague title that won't match any keywords strongly
      geminiService.generateText.mockResolvedValue(
        JSON.stringify({
          category: 'Lead',
          confidence: 0.8,
          reason: 'AI determined this is a leadership activity',
        }),
      );

      const result = await service.autoCategorize({
        title: 'Something vague and unclear',
      });

      // Should have called Gemini
      expect(geminiService.generateText).toHaveBeenCalled();
      // Should return AI result if confidence is higher
      expect(result.source).toBe('ai');
      expect(result.category).toBe(ActivityCategory.Lead);
    });

    it('should fall back to rules when Gemini fails', async () => {
      geminiService.generateText.mockRejectedValue(
        new Error('Gemini API error'),
      );

      const result = await service.autoCategorize({
        title: 'Something vague and unclear',
      });

      // Should fall back to rules without throwing
      expect(result.source).toBe('rule');
      expect(result.category).toBeDefined();
    });

    it('should not call Gemini when AI is disabled', async () => {
      configService.get.mockReturnValue(false); // AI_ENABLED = false

      const result = await service.autoCategorize({
        title: 'Something vague and unclear',
      });

      expect(geminiService.generateText).not.toHaveBeenCalled();
      expect(result.source).toBe('rule');
    });

    it('should prefer rule result when rule confidence is higher than AI', async () => {
      // Strong rule match
      geminiService.generateText.mockResolvedValue(
        JSON.stringify({
          category: 'Waste',
          confidence: 0.2,
          reason: 'AI thinks this is waste',
        }),
      );

      const result = await service.autoCategorize({
        title: 'Shipped API endpoint',
      });

      // Rule result should win because it has higher confidence
      expect(result.source).toBe('rule');
      expect(result.category).toBe(ActivityCategory.Build);
    });
  });

  describe('suggestedValueScore', () => {
    it('should suggest high value score for Build activities', async () => {
      const result = await service.autoCategorize({
        title: 'Shipped API endpoint',
      });
      expect(result.suggestedValueScore).toBeGreaterThanOrEqual(6);
    });

    it('should suggest low value score for Waste activities', async () => {
      const result = await service.autoCategorize({
        title: 'Scrolling Twitter',
      });
      expect(result.suggestedValueScore).toBeLessThanOrEqual(4);
    });

    it('should suggest medium value score for Maintain activities', async () => {
      const result = await service.autoCategorize({
        title: 'Clear email inbox',
      });
      expect(result.suggestedValueScore).toBeGreaterThanOrEqual(3);
      expect(result.suggestedValueScore).toBeLessThanOrEqual(6);
    });
  });

  describe('confidence scoring', () => {
    it('should return confidence between 0 and 1', async () => {
      const result = await service.autoCategorize({
        title: 'Shipped API endpoint',
      });
      expect(result.confidence).toBeGreaterThanOrEqual(0);
      expect(result.confidence).toBeLessThanOrEqual(1);
    });

    it('should return a reason string', async () => {
      const result = await service.autoCategorize({
        title: 'Shipped API endpoint',
      });
      expect(typeof result.reason).toBe('string');
      expect(result.reason.length).toBeGreaterThan(0);
    });
  });
});
