-- CreateTable
CREATE TABLE "network_settings" (
    "id" TEXT NOT NULL DEFAULT 'single',
    "domain" TEXT,
    "lanIp" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "network_settings_pkey" PRIMARY KEY ("id")
);
