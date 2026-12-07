import { Injectable } from '@nestjs/common';
import { ActivityCategory } from '@prisma/client';
import { VALUE_SCORE_MAX, VALUE_SCORE_MIN } from '../dto/create-activity.dto';

const RULES = [
  {
    category: ActivityCategory.Build,
    phrases: /\b(?:bug fix|pull request|writ(?:e|ing) code|ship(?:ped|ping)? a feature|unit tests?|new feature|product prototype|api endpoint)\b/g,
    keywords: /\b(?:build(?:ing)?|built|cod(?:e|ing|ed)|features?|bugs?|deploy\w*|develop\w*|implement\w*|refactor\w*|tests?|testing|api|endpoints?|ship(?:ped|ping)?|commits?|frontend|backend|programming|engineer(?:ing)?|architecture|release|merge|fix(?:ed|ing)?|patch(?:ed|ing)?)\b/g,
    reason: 'Building, fixing, or shipping a product.',
    valueScore: 5,
  },
  {
    category: ActivityCategory.Sell,
    phrases: /\b(?:sales (?:pitch|call|demo)|customer demo|client (?:meeting|call)|lead generation|social media marketing|cold (?:email|call|outreach))\b/g,
    keywords: /\b(?:sales|sell(?:ing)?|sold|pitch\w*|demos?|outreach|deals?|customers?|clients?|prospects?|pipeline|revenue|proposals?|negotiat\w*|marketing|campaigns?|quota)\b/g,
    reason: 'Sales, marketing, or customer outreach.',
    valueScore: 5,
  },
  {
    category: ActivityCategory.Lead,
    phrases: /\b(?:1:1|1on1|one on one|team (?:meeting|planning|retro)|performance review|board meeting|hiring interview)\b/g,
    keywords: /\b(?:team|strategy|leadership|manag(?:e|ed|ing|ement)|mentor\w*|coach\w*|retro|retrospective|stand up|standup|roadmap|hiring|hire(?:d)?|recruit\w*|onboarding|interview\w*|delegat\w*|stakeholders?)\b/g,
    reason: 'Leading, supporting, or aligning a team.',
    valueScore: 4,
  },
  {
    category: ActivityCategory.Learn,
    phrases: /\b(?:online course|read(?:ing)? (?:a |the )?(?:book|docs|documentation)|study documentation|practice a skill|watch(?:ed|ing)? (?:a |the )?(?:youtube )?tutorial)\b/g,
    keywords: /\b(?:read(?:ing)?|courses?|research\w*|practi[cs]\w*|learn\w*|stud(?:y|ied|ying)|training|workshops?|webinars?|tutorials?|books?|articles?|papers?|certification|upskill\w*|investigat\w*)\b/g,
    reason: 'Learning, researching, or practicing a skill.',
    valueScore: 4,
  },
  {
    category: ActivityCategory.Maintain,
    phrases: /\b(?:customer support|support tickets?|update documentation|production incident|pay (?:the )?invoices?|clear (?:the )?inbox)\b/g,
    keywords: /\b(?:admin\w*|accounting|ops|operations|inbox|emails?|schedul\w*|calendar|cleanup|document(?:ation|ed|ing)|invoices?|billing|finance|budget|expenses?|tax(?:es)?|compliance|legal|payroll|maintenance|monitor\w*|alerts?|on call|oncall|support|tickets?|triage|errands?)\b/g,
    reason: 'Administrative, support, or operational work.',
    valueScore: 3,
  },
  {
    category: ActivityCategory.Waste,
    phrases: /\b(?:social media feed|scroll(?:ed|ing)? (?:through )?social media|watch(?:ed|ing)? netflix|play(?:ed|ing)? (?:video )?games|random (?:youtube|videos)|aimless browsing)\b/g,
    keywords: /\b(?:doomscroll\w*|scroll(?:ed|ing)?|netflix|gaming|distraction\w*|procrastinat\w*|aimless\w*|waste|idle|bing(?:e|ed|ing)|memes?)\b/g,
    reason: 'Distraction or aimless browsing.',
    valueScore: 1,
  },
];

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}:]+/gu, ' ').trim();
}

function scoreMatches(title: string, description: string, pattern: RegExp): number {
  const titleMatches = new Set(title.match(pattern));
  const descriptionMatches = new Set(description.match(pattern));
  for (const match of titleMatches) descriptionMatches.delete(match);
  return titleMatches.size * 2 + descriptionMatches.size;
}

/** Suggestions use the same 1-5 Value Score scale the activity DTOs validate. */
function clampValueScore(score: number): number {
  return Math.min(VALUE_SCORE_MAX, Math.max(VALUE_SCORE_MIN, Math.round(score)));
}

@Injectable()
export class ActivityAutoCategorizationService {
  autoCategorize(input: { title: string; description?: string | null }) {
    const title = normalize(input.title);
    const description = normalize(input.description ?? '');
    const [best, runnerUp] = RULES.map((rule) => ({
      rule,
      score: scoreMatches(title, description, rule.phrases) * 3 +
        scoreMatches(title, description, rule.keywords),
    })).sort((a, b) => b.score - a.score);

    if (best.score === 0) {
      return {
        category: ActivityCategory.Maintain,
        suggestedValueScore: 3,
        confidence: 0,
        reason: 'No clear category clues. You can choose a category.',
        source: 'rule' as const,
      };
    }

    const confidence = best.score / (best.score + runnerUp.score + 4);
    return {
      category: best.rule.category,
      suggestedValueScore: clampValueScore(best.rule.valueScore * (0.6 + 0.4 * confidence)),
      confidence: Math.round(confidence * 100) / 100,
      reason: best.rule.reason,
      source: 'rule' as const,
    };
  }
}
