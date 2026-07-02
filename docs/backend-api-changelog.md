# Zero Noise CEO OS Backend API Changelog

This document tracks all API, DTO, calculator, and schema changes across development phases.

## Phase 7: Skills Module

### New Endpoints
*   `POST /api/v1/skills` - Create active capability skill.
*   `GET /api/v1/skills` - List active skills with optional pagination.
*   `GET /api/v1/skills/:id` - Fetch details for a skill, returning latest 10 entries and its dynamic trend calculation.
*   `PATCH /api/v1/skills/:id` - Update the name of a skill.
*   `DELETE /api/v1/skills/:id` - Archive a skill (soft delete).
*   `POST /api/v1/skills/:id/entries` - Log a new practice entry.
*   `PATCH /api/v1/skills/entries/:entryId` - Update attributes of a logged practice entry.
*   `GET /api/v1/skills/:id/entries` - Fetch paginated logged practice entries.
*   `GET /api/v1/skills/summary` - Get capability practice averages, top/weakest skills, and practice trends.

### New Services
*   `SkillsService` - Manages skill parameters, entry transactions, and user boundaries.
*   `SkillTrendService` - Evaluates trajectory based on chronological entries.
*   `SkillStreakService` - Tracks user practice streaks.

### New DTOs
*   `CreateSkillDto` - Baseline score and name.
*   `UpdateSkillDto` - Skill rename.
*   `CreateSkillEntryDto` - Logs the 7 capability attributes and optional notes.
*   `UpdateSkillEntryDto` - Partial entry updates.
*   `GetSkillsQueryDto` - Filter query arguments.
*   `GetSkillEntriesQueryDto` - Log filters query arguments.
*   `SkillSummaryQueryDto` - Date boundary summary query.

### New Calculators
*   `CapabilityScoreCalculator` (`src/shared/calculators/capability/capability-score.calculator.ts`) - Calculates average of the 7 skill attributes.

### Schema Changes
*   `Skill.baselineScore` - Added float baseline.
*   `Skill.currentScore` - Type changed from `Int` to `Float` for decimals.
*   `Skill.archived` - Added soft delete flag.

## Phase 8: Reviews Module

### New Endpoints
*   `POST /api/v1/reviews/generate` - Generates a daily, weekly, or monthly review summary.
*   `GET /api/v1/reviews` - Lists paginated reviews.
*   `GET /api/v1/reviews/:id` - Gets detailed parameters for a generated review.
*   `PATCH /api/v1/reviews/:id` - Updates the summary text of a review.

### New Services
*   `ReviewsService` - Coordinates reviews generation, duplication checks, and detail queries.
*   `ReviewContextService` (`src/shared/services/review-context.service.ts`) - Aggregates data across modules into a single reusable object.

### New DTOs
*   `GenerateReviewDto` - Specifies period date and type.
*   `UpdateReviewDto` - Allows editing the summary parameter.
*   `GetReviewsQueryDto` - Filter query arguments.

## Phase 9: Dashboard Module

### New Endpoints
*   `GET /api/v1/dashboard` - Get main CEO Dashboard summary metrics (energy, streak, goals, current scores, etc.).
*   `GET /api/v1/dashboard/today` - Get detailed overview of today's check-ins, focus blocks, skills, and values.
*   `GET /api/v1/dashboard/week` - Get detailed overview of weekly metrics, goals, and focus allocations.
*   `GET /api/v1/dashboard/analytics` - Get historical trends (CEO score, capabilities, deep work durations, activity category shares).

### New Services
*   `DashboardService` - Handles client queries.
*   `DashboardContextService` (`src/shared/services/dashboard-context.service.ts`) - Aggregation service orchestrating daily logs, metrics, streaks, and analytics cleanly.

### New DTOs
*   `DashboardSummaryDto` - Maps output fields for Swagger documentation.
*   `DashboardAnalyticsQueryDto` - Optional query parameters validation.

## Phase 10: AI Coach Module

### New Endpoints
*   `POST /api/v1/ai/morning` - Request morning alignment advice.
*   `POST /api/v1/ai/review` - Request evening/daily review performance feedback.
*   `POST /api/v1/ai/weekly` - Request weekly performance alignment feedback.
*   `POST /api/v1/ai/monthly` - Request monthly performance alignment feedback.
*   `POST /api/v1/ai/strategic` - Request long-term strategic coaching insights.
*   `POST /api/v1/ai/chat` - Interact in natural conversation with the AI coach.

### New Services
*   `AIService` - Coordinates API routing, prompt building, LLM execution, fallback routing, and validation.
*   `AIContextService` (`src/shared/services/ai-context.service.ts`) - Aggregates client statistics cleanly into prompts without database leaks.
*   `GeminiService` - Communicates with Gemini API with customizable timeouts and automatic retries.
*   `AIFallbackService` (`src/shared/services/ai-fallback.service.ts`) - Performs rule-based diagnostics if Gemini runs into outages or limits.

### New Prompts and Parsers
*   `buildMorningPrompt`, `buildDailyReviewPrompt`, `buildWeeklyReviewPrompt`, `buildMonthlyReviewPrompt`, `buildStrategicPrompt`, `buildChatPrompt` - System prompt templates returning JSON guidelines.
*   `AIResponseParser` (`src/shared/parsers/ai-response.parser.ts`) - Validates structure schema and fallback values of JSON content.

### New DTOs
*   `MorningCoachDto` & `ReviewCoachDto` - Validation of date bounds.
*   `StrategicCoachDto` - Custom strategic question validations.
*   `ChatDto` - Validates message and history threads.

## Phase 11: Notification Infrastructure Module

### New Endpoints
*   `GET /api/v1/notifications` - Retrieve paginated list of notifications for the authenticated user.
*   `GET /api/v1/notifications/unread-count` - Get total count of unread notifications.
*   `PATCH /api/v1/notifications/:id/read` - Mark a single notification as read.
*   `PATCH /api/v1/notifications/read-all` - Mark all notifications as read.
*   `POST /api/v1/notifications/test` - Test dispatching templates (development/admin accounts only).

### New Services
*   `NotificationDispatcherService` - Entrance dispatcher validating preferences, managing schedules, and invoking channel delivery.
*   `NotificationEventHooksService` (`src/modules/notifications/service/notification-event-hooks.service.ts`) - Domain event interface hooks for Goal, DeepWork, Review, and AI modules.

### Channel Providers
*   `InAppProvider` - Fully writes notifications to the database.
*   `EmailProvider` - Exposes stub method for future SMTP integrations.
*   `PushProvider` - Exposes stub method for future Firebase/FCM integrations.

### Notification Templates
*   `renderGenericTemplate`, `renderGoalCompletedTemplate`, `renderGoalRiskTemplate`, `renderDeepWorkReminderTemplate`, `renderReviewReadyTemplate`, `renderAiInsightTemplate` - Structured output renders setting title, message content, priority, and category fields.

### New DTOs
*   `CreateNotificationDto` - Validates template inputs.
*   `NotificationQueryDto` - Validates filtering by read status and pagination limits.
*   `MarkReadDto` - List of IDs validator.
*   `SendTestNotificationDto` - Validates template selection for dev verification.

## Phase 12: Analytics & Reports Module

### New Endpoints
*   `GET /api/v1/analytics/daily` - Get today's key performance indexes (energy shares, durations, scores).
*   `GET /api/v1/analytics/weekly` - Get weekly trend averages and goal progress.
*   `GET /api/v1/analytics/monthly` - Get monthly trend dynamics and activity breakdowns.
*   `GET /api/v1/analytics/goals` - Get goals metrics (active vs completed ratios).
*   `GET /api/v1/analytics/skills` - Get capability averages and growth trajectories.
*   `GET /api/v1/analytics/deep-work` - Get focus sessions durations, trends, and totals.
*   `GET /api/v1/analytics/executive-summary` - Get executive overall performance analysis.
*   `GET /api/v1/analytics/reports/daily` - Retrieve structured Daily Report JSON.
*   `GET /api/v1/analytics/reports/weekly` - Retrieve structured Weekly Report JSON.
*   `GET /api/v1/analytics/reports/monthly` - Retrieve structured Monthly Report JSON.
*   `GET /api/v1/analytics/reports/executive` - Retrieve structured Executive Summary Report JSON.

### New Services
*   `AnalyticsService` - Exposes methods routing summaries and structured reports.
*   `AnalyticsContextService` (`src/shared/services/analytics-context.service.ts`) - Reuses existing aggregation layer contexts to build unified reports.

### Report Builders
*   `buildDailyReport`, `buildWeeklyReport`, `buildMonthlyReport`, `buildExecutiveReport` - Structured formats preparing data without PDF or Excel dependencies.

### New DTOs
*   `AnalyticsQueryDto` & `ReportQueryDto` - Validates dates parameters.
*   `ExecutiveSummaryDto` - API output schema definitions.

## Phase 13: Background Jobs & Scheduler Module

### New Endpoints
*   `POST /api/v1/admin/jobs/run/:job` - Manually trigger an administrative cron job task by name (dev/admin account only).

### New Services
*   `JobsService` - Implements the retry strategy (3 attempts) wrapper, individual job behaviors (MorningReminder, Daily/Weekly/Monthly reviews, Goal checks, and cleanups), and execution metrics loggers.
*   `JobsProcessor` (`src/modules/jobs/processors/jobs.processor.ts`) - Defines cron annotation bindings (`@Cron`) using `@nestjs/schedule` to run periodic validations.






