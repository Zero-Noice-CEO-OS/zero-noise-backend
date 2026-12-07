BEGIN;

ALTER TABLE "User" ADD COLUMN "onboardingCompletedAt" TIMESTAMP(3);
UPDATE "User" SET "onboardingCompletedAt" = "createdAt";

ALTER TABLE "DeepWorkSession" ADD COLUMN "pausedDurationMs" DOUBLE PRECISION NOT NULL DEFAULT 0;
UPDATE "DeepWorkSession" SET "pausedDurationMs" = "pausedDurationMinutes"::double precision * 60000 WHERE "pausedDurationMinutes" > 0;

COMMIT;
