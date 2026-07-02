-- AlterTable
ALTER TABLE "DeepWorkSession" ADD COLUMN     "goalId" UUID,
ADD COLUMN     "lastPausedAt" TIMESTAMP(3),
ADD COLUMN     "pauseCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pausedDurationMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "plannedDurationMinutes" INTEGER NOT NULL DEFAULT 0;

-- AddForeignKey
ALTER TABLE "DeepWorkSession" ADD CONSTRAINT "DeepWorkSession_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
