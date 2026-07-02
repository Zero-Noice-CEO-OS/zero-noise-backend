# Zero Noise CEO OS - Backend Services

Zero Noise CEO OS is a performance optimization system tailored for busy executives. This project contains the complete backend codebase built using NestJS, Prisma, and PostgreSQL.

---

## Tech Stack
*   **Framework:** NestJS (TypeScript)
*   **Database ORM:** Prisma ORM
*   **Database Engine:** PostgreSQL
*   **AI Integration:** Google Gemini API
*   **Security:** Helmet, CORS, Rate Limiting (Throttler), Cookie-Parser
*   **API Specs:** Swagger (OpenAPI)
*   **Validation:** Zod (Environment variables), Class-Validator & Class-Transformer (Request parameters)
*   **Logging:** NestJS Pino (Structured log stream)
*   **Utilities:** Day.js, UUID

---

## Folder Structure
```
zero-noise-backend/
├── prisma/
│   └── schema.prisma         # Prisma schema
├── src/
│   ├── common/
│   │   ├── constants/        # Global constants
│   │   ├── filters/          # Exception handling
│   │   ├── interceptors/     # Response interceptors
│   │   └── utils/            # Shared utilities (dates, responses)
│   ├── config/
│   │   └── env.validation.ts # Zod environment configuration validation
│   ├── modules/
│   │   ├── auth/             # JWT authentication and user creation
│   │   ├── users/            # User profile and preference management
│   │   ├── daily-logs/       # Daily check-in log metrics
│   │   ├── activities/       # Performance tasks execution
│   │   ├── goals/            # Active milestones tracking
│   │   ├── deep-work/        # Concentration blocks manager
│   │   ├── skills/           # Professional capability development
│   │   ├── reviews/          # Performance review summaries
│   │   ├── dashboard/        # Overview aggregation metrics
│   │   ├── ai/               # AI coaching assistant
│   │   ├── notifications/    # Multi-channel notification dispatcher
│   │   ├── analytics/        # Analytical reports summaries
│   │   ├── jobs/             # Automated scheduler tasks
│   │   └── health/           # Health modules & controllers
│   ├── prisma/
│   │   ├── prisma.module.ts  # Database connection module
│   │   └── prisma.service.ts # Database provider service
│   ├── shared/
│   │   ├── pagination/       # Pagination utilities
│   │   └── services/         # Context aggregation helpers
│   ├── app.module.ts         # Main core modules registration
│   └── main.ts               # Core bootstrap file
├── Dockerfile                # Production Docker configuration
└── docker-compose.yml        # Multi-container local execution setup
```

---

## Environment Variables
Create a `.env` file in the project root matching the template in `.env.example`:

| Variable Name | Description | Default / Example Value |
| :--- | :--- | :--- |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:postgres@localhost:5432/zero_noise_ceo_db` |
| `JWT_ACCESS_SECRET` | Secret token used to sign access tokens | `super-secret-access-key-change-in-production` |
| `JWT_REFRESH_SECRET` | Secret token used to sign refresh tokens | `super-secret-refresh-key-change-in-production` |
| `GEMINI_API_KEY` | Google Gemini API Key | `""` |
| `PORT` | Listening port for the application | `4000` |
| `NODE_ENV` | Mode of deployment (`development`, `production`) | `development` |
| `FRONTEND_URL` | Allowed origin header for CORS requests | `http://localhost:3000` |

---

## Running Locally

### Step 1: Install Dependencies
```bash
npm install
```

### Step 2: Seed / Prepare Database
Ensure PostgreSQL is running locally and your `.env` contains the correct connection URL, then initialize:
```bash
npm run prisma:generate
npm run prisma:push
```

### Step 3: Run Development Server
```bash
npm run start:dev
```

---

## API Endpoints

*   **Swagger URL:** [http://localhost:4000/api/docs](http://localhost:4000/api/docs)
*   **Health Status Route:** `GET` [http://localhost:4000/api/v1/health](http://localhost:4000/api/v1/health)

---

## Docker Usage

### 1. Build and Run via docker-compose
Initialize both the PostgreSQL database container and the backend service automatically:
```bash
docker-compose up --build -d
```

### 2. Stop Containers
```bash
docker-compose down
```

---

## Prisma Commands

*   `npm run prisma:generate` - Generates Prisma Client.
*   `npm run prisma:migrate` - Creates development migrations.
*   `npm run prisma:push` - Synchronizes DB schema with schema.prisma without migrations.
*   `npm run prisma:studio` - Launches Prisma database browser.
