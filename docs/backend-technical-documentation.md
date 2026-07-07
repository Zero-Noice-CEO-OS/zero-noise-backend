# Zero Noise CEO OS: Backend Technical Architecture Documentation

This document serves as the official, comprehensive technical architecture reference for the **Zero Noise CEO OS Backend** application. It is written to guide current and future backend engineers, architects, and technical leaders in understanding the design principles, request execution pipelines, modules, and database structures that govern this system.

---

## 1. Project Overview

### Purpose and Philosophy
The Zero Noise CEO OS backend is a high-performance executive execution engine. In startup environments, founders and senior leaders are constantly bombarded with distractions, notifications, and task switching. The primary objective of this backend is to establish an environment of "zero noise"—facilitating structured daily alignment, deep work scheduling, capability-focused habits tracking, and objective performance audits.

### Business Domain
The application operates at the intersection of **Productivity (Focus Mechanics)**, **Behavioral Psychology (Skill Development Loops)**, and **Strategic Performance Coaching (Generative AI Reviews)**. Unlike generic project management tools, this application acts as an executive operating system, enforcing structured feedback loops (Daily, Weekly, Monthly reviews) to evaluate focus, cognitive energy, capability growth, and progress toward high-impact goals.

### Major Capabilities and Responsibilities
- **Authentication & User Management**: Secure identity validation, session refreshing, multi-purpose OTP (One-Time Password) flows (RESET_PASSWORD, CHANGE_PASSWORD, CHANGE_EMAIL).
- **Core Execution Modules**: Tracking daily priorities (Daily Logs), activities (Build, Sell, Lead, Learn, Maintain, Waste), and structured focus periods (Deep Work sessions).
- **Goal Management**: Multi-tier strategic objective management (Daily to Lifetime goals) with automated progress computations triggered by user actions.
- **Skill Practice Radar**: Multi-attribute skill metrics tracking (Speed, Quality, Consistency, Depth, Retention, Application, Confidence) with trajectory analysis.
- **AI Strategic Coaching**: Structured context collection, prompt rendering, and API interface execution with Gemini models to act as an executive coach.
- **Notification and Event Hooks**: Multi-channel system notifying users of goal progress, deep work focus intervals, daily review reminders, and AI-driven coaching insights.
- **Analytics & Reporting**: Context-aggregated KPIs, growth trajectories, and comprehensive executive reports.
- **Cron Scheduling**: Automating database cleanup, reminder dispatches, and periodic review generation.

---

## 2. High-Level Architecture

The Zero Noise backend is designed around a modular monolithic pattern built on the NestJS framework. It utilizes strict separation of concerns, ensuring that controller layers handle requests/responses, guard layers handle validation and authorization, service layers coordinate business logic, and Prisma client models govern data storage.

```mermaid
graph TD
    Client[Web & Mobile Clients] -->|HTTPS Requests| API_Gateway[NestJS HTTP Server / api/v1]
    
    subgraph API_Layer [API & Middleware Pipeline]
        API_Gateway --> Helmet[Helmet Security Headers]
        Helmet --> Cors[CORS Middleware]
        Cors --> RateLimiter[ThrottlerGuard Rate Limiter]
        RateLimiter --> JwtGuard[JwtAuthGuard / Passport JWT]
        JwtGuard --> ValidationPipe[ValidationPipe class-validator]
    end

    subgraph Controller_Layer [Controllers]
        ValidationPipe --> AuthController[AuthController]
        ValidationPipe --> UsersController[UsersController]
        ValidationPipe --> DailyLogsController[DailyLogsController]
        ValidationPipe --> GoalsController[GoalsController]
        ValidationPipe --> DeepWorkController[DeepWorkController]
        ValidationPipe --> SkillsController[SkillsController]
        ValidationPipe --> ReviewsController[ReviewsController]
        ValidationPipe --> AIController[AIController]
        ValidationPipe --> NotificationsController[NotificationsController]
        ValidationPipe --> AnalyticsController[AnalyticsController]
        ValidationPipe --> JobsController[JobsController]
        ValidationPipe --> BlogController[BlogController]
    end

    subgraph Service_Layer [Business Logic & Core Services]
        AuthController --> AuthService[AuthService]
        UsersController --> UsersService[UsersService]
        UsersController --> SubscriptionService[SubscriptionService]
        DailyLogsController --> DailyLogsService[DailyLogsService]
        GoalsController --> GoalsService[GoalsService]
        DeepWorkController --> DeepWorkService[DeepWorkService]
        SkillsController --> SkillsService[SkillsService]
        SkillsController --> SkillTrendService[SkillTrendService]
        SkillsController --> SkillStreakService[SkillStreakService]
        ReviewsController --> ReviewsService[ReviewsService]
        ReviewsController --> ReviewContextService[ReviewContextService]
        AIController --> AIService[AIService]
        AIService --> GeminiService[GeminiService]
        AIService --> AIContextService[AIContextService]
        NotificationsController --> NotificationDispatcher[NotificationDispatcherService]
        AnalyticsController --> AnalyticsService[AnalyticsService]
        JobsController --> JobsService[JobsService]
        BlogController --> BlogService[BlogService]
    end

    subgraph Integration_Layer [External Services & Data]
        AuthService --> EmailProvider[EmailNotificationService]
        SubscriptionService --> Razorpay[Razorpay Gateway]
        GeminiService --> GeminiAPI[Google Gemini API]
        BlogService --> GNews[GNews API]
        
        Service_Layer -->|Query / Mutate| Prisma[Prisma ORM]
        Prisma --> PostgreSQL[(PostgreSQL Database)]
    end
```

---

## 3. Technology Stack

The technology stack is carefully selected to support developer productivity, runtime safety, and predictable execution scaling:

| Technology | Role | Rationale |
| :--- | :--- | :--- |
| **NestJS (v11.x)** | Core Framework | Out-of-the-box support for modular structure, Dependency Injection (DI), middleware pipelines, and structured decorator-based request routing. |
| **Prisma (v6.x)** | ORM Layer | Type-safe database queries, automated SQL migrations, and query generation matching TypeScript models. |
| **PostgreSQL** | Primary Database | Relational integrity, ACID transaction support, index optimization, and reliable hosting across cloud services. |
| **Passport & JWT** | Auth Strategy | Stateless access tokens combined with database-backed refresh tokens in HTTP-only cookies for maximum security. |
| **Pino (nestjs-pino)** | Logging Engine | Structured JSON logs output, low performance overhead, and pino-pretty console rendering for developer local environments. |
| **Google GenAI SDK** | AI Integration | Direct programmatic interface to the Google Gemini model catalog (`gemini-2.5-flash` or custom configured model variables). |
| **class-validator / DTOs** | Validation Layer | Injects runtime verification prior to controller invocation, preventing database injection and bad payload structures. |
| **Razorpay API** | Payments Gateway | Secure processing of subscription plans (`Starter`, `Founder Pro`, etc.) supporting webhook verifications and automatic renewals. |
| **GNews API** | External Blog Stream | Populates curated startup and executive productivity articles for user dashboards with a memory-cached fallback loop. |

---

## 4. Folder Structure

The application layout follows a standard NestJS architecture divided into feature modules and shared utilities:

```
zero-noise-backend/
├── prisma/
│   ├── migrations/          # SQL database migration history
│   ├── schema.prisma        # Prisma Database Schema definitions
│   └── seed.ts              # Local development database seeding script
├── src/
│   ├── app.module.ts        # App root module declaring imports & global guards
│   ├── main.ts              # Entry point bootstrap file configuring middleware, CORS, prefix
│   ├── common/              # Shared non-feature architecture abstractions
│   │   ├── constants/       # Global constants
│   │   ├── filters/         # HttpExceptionFilter for structured error mapping
│   │   ├── interceptors/    # TransformInterceptor for standardized HTTP wraps
│   │   └── utils/           # Password validations, date parsing helpers
│   ├── config/              # Configuration validation (Zod schema checking .env)
│   ├── prisma/              # PrismaService wrapper instance
│   ├── shared/              # Inter-module services, calculators, and builders
│   │   ├── calculators/     # Score math modules (e.g. capability radar calculators)
│   │   ├── parsers/         # LLM JSON parser and validator
│   │   └── services/        # Context aggregation services (AI, Dashboard, Analytics contexts)
│   └── modules/             # High-level business modules
│       ├── auth/            # Sign-up, login, refresh, strategy, guards, OTP
│       ├── users/           # User profiles, subscription payments, billing invoices
│       ├── daily-logs/      # Daily alignment priorities, score metrics
│       ├── activities/      # Task audits categorizing execution
│       ├── goals/           # Objectives tracking & automatic metric updates
│       ├── deep-work/       # Focused execution timer intervals
│       ├── skills/          # Practiced capabilities evaluation
│       ├── reviews/         # AI-generated periodic review summaries
│       ├── dashboard/       # Main dashboard layout data aggregator
│       ├── ai/              # AI coach prompt composition and prompt executions
│       ├── notifications/   # Custom templates, in-app dispatch, and SMTP hooks
│       ├── analytics/       # Historical reports and chart trend parameters
│       ├── jobs/            # Cron jobs and manual admin background task trigger
│       └── blog/            # Curated blog articles retrieval service
```

---

## 5. Request Lifecycle

The execution flow of any HTTP request entering the NestJS API is structured as follows:

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Main as main.ts
    participant Guard as Throttler & JWT Guards
    participant Validation as ValidationPipe
    participant InterceptorIn as TransformInterceptor (Pre)
    participant Controller as Controller Layer
    participant Service as Service Layer
    participant Prisma as PrismaService & DB
    participant Filter as HttpExceptionFilter
    participant InterceptorOut as TransformInterceptor (Post)

    Client->>Main: HTTP Request (e.g., POST /api/v1/goals)
    Main->>Guard: Execute canActivate() check
    alt Rate Limit Exceeded or Token Invalid
        Guard-->>Filter: Throw Exception
        Filter-->>Client: Standardized JSON Error Response
    else Valid Authentication & Allowed Rate
        Guard->>Validation: Process DTO validations
        alt Payload Validation Fails
            Validation-->>Filter: Throw BadRequestException
            Filter-->>Client: Validation Error Detail Response
        else Validation Passes
            Validation->>InterceptorIn: Capture start time
            InterceptorIn->>Controller: Route to handler (e.g., create())
            Controller->>Service: Call Business logic (e.g., create())
            Service->>Prisma: Database transactions
            Prisma-->>Service: Return DB entities
            Service-->>Controller: Return response payload
            Controller->>InterceptorOut: Standardize envelope { success: true, data: ... }
            InterceptorOut-->>Client: Send JSON Response (Status 200/21)
        end
    end
```

---

## 6. Module Documentation

### Auth Module
- **Purpose**: Establishes identity validation, registration, login, and secure credentials management.
- **Responsibilities**: Session tracking via access/refresh token rotation, sending reset email OTP codes, and voting anonymous feature requests.
- **API Endpoints**: 
  - `POST /auth/signup` (Public)
  - `POST /auth/login` (Public) - Issues access tokens and sets refresh tokens in HTTP-only cookies.
  - `POST /auth/refresh` (Public)
  - `POST /auth/logout` (Public)
  - `POST /auth/forgot-password` (Public)
  - `POST /auth/verify-otp` (Public)
  - `POST /auth/reset-password` (Public)
  - `GET/POST /auth/features-requests` (Public)

### Users Module
- **Purpose**: Manages user profiles, preferences, and payment transactions.
- **Responsibilities**: Editing account data, changing system preferences (theme, day schedules), calculating billing differences (prorated upgrades), and tracking payment invoices.
- **API Endpoints**:
  - `GET/PATCH /users/profile`
  - `GET/PATCH /users/preferences`
  - `POST /users/change-password/request`
  - `POST /users/change-password/verify`
  - `POST /users/change-email/request`
  - `POST /users/change-email/verify`
  - `GET /users/subscription`
  - `POST /users/subscription/purchase`
  - `POST /users/subscription/upgrade`
  - `POST /users/subscription/cancel`

### Daily Logs Module
- **Purpose**: Facilitates morning and evening mental alignment.
- **Responsibilities**: Logging mental energy parameters, daily priorities, wins, tomorrow's agenda, and computing a composite `ceoScore`.
- **Relationship**: Integrates with goals and activities to structure user metrics.

### Activities Module
- **Purpose**: Tracks how users allocate their executive attention.
- **Responsibilities**: Logging activities categorized into the `ActivityCategory` enum: `Build`, `Sell`, `Lead`, `Learn`, `Maintain`, and `Waste`.
- **Integration**: Links directly to Goals. Completing tasks can automatically increment goal metrics.

### Goals Module
- **Purpose**: Manages multi-tier objectives (Daily to Lifetime).
- **Responsibilities**: Recording baseline/target values and tracking modifications through progress log updates.
- **Triggers**: Links to Activities and Deep Work sessions. When those entities are updated, the database triggers recalculations of goal metrics.

### Deep Work Module
- **Purpose**: Protects focus intervals.
- **Responsibilities**: Manages timer states (`ACTIVE`, `PAUSED`, `COMPLETED`, `CANCELLED`), recording interruption events, and logging outputs.

### Skills Module
- **Purpose**: Measures habit growth.
- **Responsibilities**: Recording practice logs across speed, consistency, confidence, and application. It computes dynamic capability metrics.

### Reviews Module
- **Purpose**: Structured performance feedback.
- **Responsibilities**: Aggregating activities, logs, goals, and focus durations for a specific timeframe to request AI reviews.

### AI Module
- **Purpose**: Executive coaching interface.
- **Responsibilities**: Sending consolidated context payloads to Google Gemini and parsing responses into structured feedback.

### Notifications Module
- **Purpose**: Delivers alerts and reminders.
- **Responsibilities**: Dispatching messages across In-App, Email, and Push providers while adhering to user configuration preferences.

---

## 7. Authentication System

The application relies on stateless JWTs for API access, paired with database-backed refresh tokens stored in HTTP-only cookies to ensure session longevity and security.

### Token Rotation Strategy
1. **Access Token**: Short-lived (e.g. 15 minutes) bearer token sent in the `Authorization` header.
2. **Refresh Token**: Long-lived (7 days) token stored in an HTTP-only, secure, `SameSite=Lax` cookie. It is also stored in the database (`RefreshToken` table).
3. **Password Invalidation**: When a user changes their password, their password version (`passwordVersion`) increments, and all associated refresh tokens are revoked.

### JWT Access & Refresh Token Sequence
```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant AuthC as AuthController
    participant AuthS as AuthService
    participant DB as PostgreSQL
    
    Note over Client, DB: Sign Up / Sign In Flow
    Client->>AuthC: Login request (email, password)
    AuthC->>AuthS: Validate credentials & generate session
    AuthS->>DB: Lookup user by email
    DB-->>AuthS: Return user (hashed password)
    AuthS->>AuthS: Verify bcrypt password hash
    AuthS->>DB: Save RefreshToken entry (revoked: false)
    DB-->>AuthS: Token saved
    AuthS-->>AuthC: Return user object, AccessToken, RefreshToken
    AuthC-->>Client: Response body (AccessToken) + Set-Cookie (HTTP-Only RefreshToken)

    Note over Client, DB: API Guard Access Flow
    Client->>AuthC: API Request (Authorization: Bearer <AccessToken>)
    AuthC->>AuthS: passport-jwt strategy validation
    AuthS-->>AuthC: Payload decoded (userId, role, passwordVersion matches DB)
    AuthC-->>Client: Requested Data
```

### Token Refresh Flow
```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant AuthC as AuthController
    participant AuthS as AuthService
    participant DB as PostgreSQL

    Client->>AuthC: POST /api/v1/auth/refresh (Cookie: refresh_token=<Token>)
    AuthC->>AuthS: Validate refresh token
    AuthS->>DB: Find active RefreshToken by token string
    DB-->>AuthS: Return token entity & User entity
    
    alt Token expired, revoked, or user passwordVersion mismatched
        AuthS-->>AuthC: Throw UnauthorizedException
        AuthC-->>Client: HTTP 401 Unauthorized (Redirect to Login)
    else Token is valid
        AuthS->>DB: Revoke old RefreshToken (set revoked: true)
        AuthS->>DB: Create new RefreshToken entry
        AuthS-->>AuthC: Return new AccessToken & new RefreshToken
        AuthC-->>Client: New AccessToken + Set-Cookie (New RefreshToken)
    end
```

---

## 8. Authorization

Authorization is implemented using NestJS Guards and custom decorators to enforce role boundaries.

- **User Roles**: The primary user role is `Founder`. The backend also supports `Admin` and other custom roles (defined in the `User.role` database column).
- **Global Guard**: The application implements the global guard `JwtAuthGuard`, which blocks access to endpoints by default unless they are explicitly annotated with the `@Public()` decorator.
- **Role Validation**: Endpoints requiring specific permissions use custom decorators (e.g. `@Roles('Admin')`) checked against the current authenticated user inside controller execution pipelines.

---

## 9. Database Design

The data layer uses PostgreSQL, managed via Prisma. Relationships are defined with strict cascading behaviors to maintain database integrity.

```mermaid
erDiagram
    User ||--o{ RefreshToken : issues
    User ||--o{ OtpCode : requests
    User ||--o{ Chat : initiates
    User ||--o{ Subscription : owns
    User ||--o{ Invoice : pays
    User ||--o{ UserPreference : configures
    User ||--o{ DailyLog : logs
    User ||--o{ Activity : tracks
    User ||--o{ DeepWorkSession : executes
    User ||--o{ Skill : develops
    User ||--o{ Goal : sets
    User ||--o{ Review : receives
    User ||--o{ Notification : views
    User ||--o{ NotificationPreference : customizes
    User ||--o{ AIUsageLog : logs
    User ||--o{ AuditLog : records

    Chat ||--o{ Message : contains
    Goal ||--o{ Activity : contains
    Goal ||--o{ DeepWorkSession : contains
    Goal ||--o{ GoalProgressUpdate : triggers
    Skill ||--o{ SkillEntry : logs
```

### Key Schema Design Decisions
- **Foreign Keys**: Configured with `onDelete: Cascade` to ensure that removing a user automatically purges associated user data (e.g. daily logs, deep work sessions).
- **Soft Deletes**: Active goals and capabilities use boolean archiving flags (`archived` or status enums) to preserve historical data context in dashboards and reports.
- **JSON Fields**: Used for highly flexible structures, such as storing AI recommendation arrays and daily priority checklists.

---

## 10. Data Flow

### Goal Progress Update Flow
```mermaid
graph TD
    UserActivity[Create Activity/Complete Deep Work] -->|Increments metric| Service[GoalsService.updateProgress]
    Service -->|Fetch goal details| DB_Goal[Get Goal Target & Baseline]
    DB_Goal --> Math[Calculate Progress %: current - baseline / target - baseline]
    Math --> SaveUpdate[Save GoalProgressUpdate history entity]
    SaveUpdate --> UpdateGoal[Update Goal currentValue & progress]
    UpdateGoal --> Hook[Trigger NotificationDispatcher checks]
    Hook --> Notify[Dispatch Goal Progress Alert if threshold met]
```

### Subscription Purchase & Activation Flow
```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant SubS as SubscriptionService
    participant DB as PostgreSQL
    participant Email as EmailNotificationService

    Client->>SubS: purchaseSubscription(dto: PurchaseSubscriptionDto)
    alt Pay Method != COD
        SubS->>SubS: Perform Razorpay signature verification
        Note over SubS: crypto.createHmac(sha256) matches paymentId + subId
    end
    SubS->>DB: Start Prisma Database Transaction ($transaction)
    DB->>DB: Update User mobileNumber
    DB->>DB: Upsert Subscription (plan: target, status: active, autoRenew: config)
    alt Plan != Free Tier
        DB->>DB: Create Invoice record (status: paid, totalAmount in Paise)
    end
    DB-->>SubS: Confirm transaction commits
    SubS->>Email: sendSubscriptionSuccess(email, name, plan, cycle, invoice)
    SubS-->>Client: Return updated subscription details
```

---

## 11. API Layer

### Request Pipeline Config
All incoming requests travel through common configurations:
1. **Global Base Prefix**: Prefixing endpoints with `/api/v1` (e.g., `/api/v1/auth/login`).
2. **Global Validation Pipe**: Automatically instantiates `ValidationPipe` with payload checking options:
   - `whitelist: true`: Automatically strips payload properties that do not have DTO validators.
   - `forbidNonWhitelisted: true`: Rejects payloads containing properties not defined in the DTO schema.
3. **Response Enveloping**: Implemented via `TransformInterceptor` to standardize output formats:
   ```json
   {
     "success": true,
     "data": { ... }
   }
   ```
4. **Exception Handling**: Catching error events through `HttpExceptionFilter` to map standard payloads:
   ```json
   {
     "success": false,
     "statusCode": 400,
     "message": "Error details",
     "timestamp": "2026-07-07T12:00:00.000Z",
     "path": "/api/v1/goals"
   }
   ```

---

## 12. Validation Layer

Data validation is performed using class-validator decorators applied directly to input Data Transfer Objects (DTOs).

### Example DTO Validation (`CreateSkillEntryDto`)
```typescript
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateSkillEntryDto {
  @IsInt()
  @Min(1)
  @Max(7)
  speed: number;

  @IsInt()
  @Min(1)
  @Max(7)
  quality: number;

  @IsInt()
  @Min(1)
  @Max(7)
  consistency: number;

  @IsOptional()
  @IsString()
  notes?: string;
}
```

---

## 13. Error Handling

The application uses a centralized exception filter (`HttpExceptionFilter`) to catch HTTP exceptions, database queries errors, and unexpected system faults.

- **HTTP Exceptions**: Direct translation of standard responses (400, 401, 403, 404).
- **Prisma DB Exceptions**: Detects Prisma query codes (e.g., code `P2002` for unique constraint violations) and maps them to clean user-facing errors (e.g., `ConflictException`).
- **Validation Exceptions**: Groups array messages into readable property-level objects.
- **Uncaught Failures**: Catch-all logging output generated via Pino, masking details to client requests with a standard `Internal Server Error` structure.

---

## 14. Database Access Layer

Prisma acts as the exclusive database query driver in this backend.

### PrismaService Wrapper
An injectable service inheriting `PrismaClient` that coordinates database connection parameters:
```typescript
import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
```

### Transaction Handling
The application uses transaction blocks for operations requiring atomicity, such as processing password changes or updating preferences.
```typescript
await this.prisma.$transaction(async (tx) => {
  await tx.user.update({ ... });
  await tx.subscription.upsert({ ... });
  await tx.invoice.create({ ... });
});
```

---

## 15. Configuration System

Configuration values are parsed and validated at startup using a schema validator.

### Validation Schema Schema (`src/config/env.validation.ts`)
Uses Zod or class-validator to ensure all critical environment parameters exist before the application starts up:
- `PORT`: Server listen port.
- `DATABASE_URL`: Connection string to PostgreSQL.
- `JWT_SECRET`: Signature secret for access tokens.
- `GEMINI_API_KEY`: Secret key to invoke the Google GenAI interface.
- `FRONTEND_URL`: CORS configuration list.

---

## 16. Logging

We use Pino (`nestjs-pino`) to handle logging.

- **Local Log Format**: Standard, colorized text outputs format via `pino-pretty`.
- **Production Format**: Single-line JSON objects, making log ingestion straightforward for aggregators like Datadog, AWS CloudWatch, or ELK stacks.
- **Request Logging**: Automated request/response interceptors detailing HTTP methods, execution durations, path parameters, and response status codes.

---

## 17. External Integrations

### 1. Google Gemini API
- **Client**: Evaluated via the official `@google/genai` library client.
- **Model**: `gemini-2.5-flash` for high-speed, cost-effective analysis.
- **Fallback Logic**: If Gemini requests fail due to timeouts or quotas, the `AIFallbackService` catches the exception and returns rule-based diagnostic metrics.

### 2. GNews API
- **Client**: Direct REST queries retrieving startup articles.
- **Cache Loop**: Results are cached in-memory for 12 minutes to stay within external API rate limits.
- **Fallback**: Returns mock article lists if the API is offline or the configuration key is missing.

### 3. Razorpay Payments
- **Integration**: Verifies webhook signatures and payment confirmation payloads before updating subscription statuses.

---

## 18. Security

- **JWT Storage**: Injects access tokens via header parameters, keeping refresh tokens protected inside HTTP-only cookies to mitigate XSS risks.
- **HTTP Protection Headers**: Uses Helmet middleware to prevent MIME-sniffing, clickjacking, and XSS exploits.
- **Rate Limiting**: Enforces rate limiting on key endpoints using `ThrottlerModule`.
- **CORS Constraints**: Restricts API calls to approved origins configured in the environment.

---

## 19. Performance

- **Cursor Pagination**: API endpoints query lists using skip/take cursor offsets to limit memory usage.
- **Database Indexes**: The schema defines indexes on primary filter parameters (e.g. `User.email`, `DailyLog.userId_date`) to optimize query speeds.
- **In-Memory Caching**: Implemented on static external integrations (like GNews) to reduce network requests.

---

## 20. Backend Startup Process

When the main Node environment fires execution commands, the application runs through the following sequence:

```mermaid
graph TD
    Start[Run command: npm run start] --> Bootstrap[main.ts bootstrap function executes]
    Bootstrap --> InitPino[Initialize nestjs-pino Logger]
    InitPino --> LoadEnv[Load environment variables & run validations]
    LoadEnv --> CreateApp[NestFactory.create AppModule with buffered logs]
    CreateApp --> LoadModules[Instantiate Modules, Providers, and Controllers]
    LoadModules --> InitPrisma[PrismaService calls $connect to database]
    InitPrisma --> GlobalPipes[Load CORS, Helmet, Global Pipes & Exception Filters]
    GlobalPipes --> SwaggerConfig[Generate Swagger UI config at api/docs]
    SwaggerConfig --> PortListen[Server starts listening on PORT]
```

---

## 21. Development Workflow

### Step-by-Step Guide to Adding a Feature (e.g., Adding a "Book Notes" module)
1. **Database Schema Update**: Open `prisma/schema.prisma`, define the model, configure references to the `User` table, and execute a migration:
   ```bash
   npx prisma migrate dev --name add_book_notes
   ```
2. **Scaffold Module Structure**: Generate NestJS module components using the CLI:
   ```bash
   npx nest g module modules/book-notes
   npx nest g controller modules/book-notes/controller/book-notes --no-spec
   npx nest g service modules/book-notes/service/book-notes --no-spec
   ```
3. **Define DTO Inputs**: Create inputs schema under `dto/create-book-note.dto.ts` using class-validator decorators.
4. **Implement Service Queries**: Inject `PrismaService` into the service component and define your database queries.
5. **Implement Controller Actions**: Set up HTTP route mappings in the controller. Authenticated user details can be retrieved using the `@CurrentUser` decorator.
6. **Register Module**: Verify that the new module is correctly listed in `app.module.ts`.

---

## 22. Feature Walkthrough: Generating AI Coach Morning Reviews

```mermaid
sequenceDiagram
    autonumber
    actor Founder as Client (Web Frontend)
    participant Ctrl as AIController
    participant Serv as AIService
    participant Context as AIContextService
    participant DB as Prisma / Database
    participant Gemini as GeminiService
    participant API as Google Gemini API

    Founder->>Ctrl: POST /api/v1/ai/morning (Payload: date)
    Ctrl->>Serv: requestMorningCoach(userId, date)
    Serv->>Context: gatherMorningContext(userId, date)
    Context->>DB: Query User goals, activities, & dailyLog parameters
    DB-->>Context: Return raw entities
    Context-->>Serv: Return aggregated text context profile
    Serv->>Serv: renderPromptTemplate("buildMorningPrompt", context)
    Serv->>Gemini: generateText(renderedPrompt)
    Gemini->>API: POST /v1/models/generateContent (gemini-2.5-flash)
    
    alt Gemini API OK
        API-->>Gemini: Return AI response payload
        Gemini-->>Serv: Return text payload
        Serv->>Serv: Validate JSON formatting & schema structures
    else Gemini API Offline / Quota Limit
        Gemini-->>Serv: Throw Error
        Serv->>Serv: Call rule-based AIFallbackService backup
    end

    Serv->>DB: Log AI Usage tokens usage
    Serv-->>Ctrl: Return structured response
    Ctrl-->>Founder: JSON payload { success: true, data: { advice, focusTopics } }
```

---

## 23. Common Modification Guide

### 1. How to add a new field to an existing Entity (e.g. `User.twitterHandle`)
- Open `prisma/schema.prisma`.
- Add the field definition: `twitterHandle String?` to the `User` model.
- Run `npx prisma migrate dev --name add_user_twitter_handle`.
- Update user DTOs (`UpdateProfileDto`) to validate this new parameter.
- Update `users.service.ts` to copy `dto.twitterHandle` inside database update transactions.

### 2. How to update Goals calculations trigger logic
- Locate `goals.service.ts`.
- Find the `updateProgress` helper method.
- Update the mathematical tracking formula or configure specific goal categories to use custom multipliers.

### 3. How to register a new dynamic Email Template
- Locate the service class under `src/modules/notifications/service/email-notification.service.ts`.
- Create a HTML builder function matching the template parameters.
- Expose the function to other modules by adding a public execution method.

---

## 24. Dependency Map

Below is a map of dependencies across modules. Modules should avoid introducing circular dependencies.

```mermaid
graph TD
    AppModule[AppModule] --> UsersModule
    AppModule --> AuthModule
    AppModule --> GoalsModule
    AppModule --> ActivitiesModule
    AppModule --> DeepWorkModule
    AppModule --> AIModule
    AppModule --> NotificationsModule

    AuthModule -.->|Injects circular dependency via forwardRef| UsersModule
    UsersModule -.->|Injects circular dependency via forwardRef| AuthModule
    
    GoalsModule --> PrismaModule
    ActivitiesModule --> GoalsModule
    DeepWorkModule --> GoalsModule
    AIModule --> NotificationsModule
    AIModule --> PrismaModule
```

> [!WARNING]
> The circular reference between `AuthModule` and `UsersModule` requires careful handling. Always use `forwardRef()` when injecting their corresponding services to prevent startup failures.

---

## 25. Troubleshooting Guide

### Database & Migration Synchronization Problems
- **Symptom**: Schema changes are not reflected in database queries.
- **Solution**: Rebuild the Prisma client library to update types:
  ```bash
  npx prisma generate
  ```
- **Symptom**: Local development database is out of sync with migration files.
- **Solution**: Reset the local database to match the schema definition:
  ```bash
  npx prisma migrate reset
  ```

### AI Integration Outages (timeouts, quotas)
- **Symptom**: AI coach endpoints return a 500 error.
- **Verification**: Check server logs to see if the error is caught by `GeminiService`. If it is, verify that `AIFallbackService` is active and generating diagnostics.
- **Verification**: Ensure the `GEMINI_API_KEY` environment variable is defined and has the correct permissions.

---

## 26. Best Practices

- **Linting and Code Formatting**: Verify that files pass formatting rules before committing:
  ```bash
  npm run lint
  npm run format
  ```
- **Prisma Schema Types**: Avoid using arbitrary casting when mapping Prisma entities to API responses. Use DTOs to define clean API schemas.
- **Database Mutex Isolation**: Avoid running queries inside long loops. Rely on Prisma's query filter methods to perform bulk mutations.

---

## 27. Future Extension Guide

### Adding a new Payment Gateway (e.g. Stripe)
1. Add environment variables for the gateway configuration keys in `env.validation.ts`.
2. Implement a service class to handle the integration (e.g. `StripeSubscriptionService`).
3. Update `SubscriptionService` to delegate payment verification to the appropriate gateway service based on the selected method.

### Exposing Public API Access Keys
1. Add an `ApiKey` table in `schema.prisma` referencing the `User` table.
2. Implement a NestJS guard strategy to validate API keys sent in request headers.
3. Configure the strategy to assign user scopes and check rate limit quotas.

---

## 28. Architecture Summary

### Key Entry Points
- **System Bootstrap**: `src/main.ts`
- **Root Routing Module**: `src/app.module.ts`
- **Database Engine**: `src/prisma/prisma.service.ts`

### Recommended Reading Order for New Developers
1. **System Schema**: Explore [schema.prisma](file:///d:/TEJA%20PERSONAL/Nushift/ProjectB/zero-noise-backend/prisma/schema.prisma) to understand database relationships.
2. **Request Security**: Read [jwt-auth.guard.ts](file:///d:/TEJA%20PERSONAL/Nushift/ProjectB/zero-noise-backend/src/modules/auth/guards/jwt-auth.guard.ts) to understand API access security.
3. **Execution Controllers**: Examine [auth.controller.ts](file:///d:/TEJA%20PERSONAL/Nushift/ProjectB/zero-noise-backend/src/modules/auth/controller/auth.controller.ts) to understand request and DTO routing patterns.
4. **Context Gathering**: Read [ai-context.service.ts](file:///d:/TEJA%20PERSONAL/Nushift/ProjectB/zero-noise-backend/src/shared/services/ai-context.service.ts) to understand how application data is prepared for AI queries.
