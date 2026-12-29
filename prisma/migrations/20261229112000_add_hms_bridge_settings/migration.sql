-- CreateTable
CREATE TABLE "hms_bridge_settings" (
    "id" TEXT NOT NULL DEFAULT 'single',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "bridgeUrl" TEXT,
    "bridgeToken" TEXT,
    "hmsBaseUrl" TEXT,
    "hmsUsername" TEXT,
    "hmsPassword" TEXT,
    "hmsHospital" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hms_bridge_settings_pkey" PRIMARY KEY ("id")
);
