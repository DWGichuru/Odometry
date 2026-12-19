-- CreateTable
CREATE TABLE "DailyMetric" (
    "day" DATE NOT NULL,
    "metric" TEXT NOT NULL,
    "dimension" TEXT NOT NULL DEFAULT '',
    "value" DECIMAL(18,6) NOT NULL,

    CONSTRAINT "DailyMetric_pkey" PRIMARY KEY ("day","metric","dimension")
);

-- CreateIndex
CREATE INDEX "DailyMetric_metric_day_idx" ON "DailyMetric"("metric", "day");
