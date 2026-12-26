CREATE TABLE "ZkVaultAccount" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "authVerifier" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ZkVaultAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ZkVaultBlob" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "ciphertextB64" TEXT NOT NULL,
    "ivB64" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ZkVaultBlob_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ZkVaultBlobHistory" (
    "id" UUID NOT NULL,
    "blobId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "ciphertextB64" TEXT NOT NULL,
    "ivB64" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ZkVaultBlobHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ZkVaultTelemetry" (
    "id" UUID NOT NULL,
    "storageMode" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ZkVaultTelemetry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ZkVaultAccount_email_key" ON "ZkVaultAccount"("email");
CREATE INDEX "ZkVaultBlob_accountId_updatedAt_idx" ON "ZkVaultBlob"("accountId", "updatedAt" DESC);
CREATE INDEX "ZkVaultBlobHistory_blobId_version_idx" ON "ZkVaultBlobHistory"("blobId", "version" DESC);
CREATE INDEX "ZkVaultTelemetry_storageMode_event_createdAt_idx" ON "ZkVaultTelemetry"("storageMode", "event", "createdAt" DESC);

ALTER TABLE "ZkVaultBlob" ADD CONSTRAINT "ZkVaultBlob_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ZkVaultAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ZkVaultBlobHistory" ADD CONSTRAINT "ZkVaultBlobHistory_blobId_fkey" FOREIGN KEY ("blobId") REFERENCES "ZkVaultBlob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
