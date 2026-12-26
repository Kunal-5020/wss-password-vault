-- AlterTable
ALTER TABLE "ZkVaultAccount"
ADD COLUMN "displayName" TEXT,
ADD COLUMN "preferredMode" TEXT NOT NULL DEFAULT 'LOCAL_ONLY',
ADD COLUMN "googleSub" TEXT,
ADD COLUMN "lastLoginAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "ZkVaultAccount_googleSub_key" ON "ZkVaultAccount"("googleSub");
