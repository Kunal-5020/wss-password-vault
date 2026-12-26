-- CreateTable
CREATE TABLE "ZkVaultSuggestion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT,
    "storageMode" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "platform" TEXT NOT NULL DEFAULT 'other',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ZkVaultSuggestion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ZkVaultSuggestion_createdAt_idx" ON "ZkVaultSuggestion"("createdAt" DESC);
