-- AlterTable
ALTER TABLE "Meal" ADD COLUMN "storyPublishedAt" TIMESTAMP(3),
ADD COLUMN "storyText" TEXT;

-- CreateIndex
CREATE INDEX "Meal_userId_storyPublishedAt_idx" ON "Meal"("userId", "storyPublishedAt");
