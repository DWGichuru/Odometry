-- CreateTable
CREATE TABLE "MetricSync" (
    "source" TEXT NOT NULL,
    "lastAttemptAt" TIMESTAMP(3) NOT NULL,
    "lastSuccessAt" TIMESTAMP(3),
    "lastError" TEXT,

    CONSTRAINT "MetricSync_pkey" PRIMARY KEY ("source")
);
