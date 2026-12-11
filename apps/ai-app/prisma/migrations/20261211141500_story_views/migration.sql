-- CreateTable
CREATE TABLE "StoryView" (
    "id" TEXT NOT NULL,
    "mealId" TEXT NOT NULL,
    "viewerId" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoryView_mealId_idx" ON "StoryView"("mealId");

-- CreateIndex
CREATE UNIQUE INDEX "StoryView_mealId_viewerId_key" ON "StoryView"("mealId", "viewerId");

-- AddForeignKey
ALTER TABLE "StoryView" ADD CONSTRAINT "StoryView_mealId_fkey" FOREIGN KEY ("mealId") REFERENCES "Meal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryView" ADD CONSTRAINT "StoryView_viewerId_fkey" FOREIGN KEY ("viewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
