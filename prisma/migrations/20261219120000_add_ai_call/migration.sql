-- CreateEnum
CREATE TYPE "AiCallKind" AS ENUM ('SCREENSHOT', 'ODOMETER', 'INSIGHT');

-- CreateEnum
CREATE TYPE "AiCallOutcome" AS ENUM ('OK', 'LOW_CONFIDENCE', 'UNREADABLE', 'IMPLAUSIBLE', 'PARSE_FAILED', 'UPSTREAM_ERROR');

-- CreateTable
CREATE TABLE "AiCall" (
    "id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "kind" "AiCallKind" NOT NULL,
    "outcome" "AiCallOutcome" NOT NULL,
    "model" TEXT NOT NULL,
    "promptTokens" INTEGER,
    "cachedTokens" INTEGER,
    "completionTokens" INTEGER,
    "costUsd" DECIMAL(18,6),
    "durationMs" INTEGER NOT NULL,
    "httpStatus" INTEGER,
    "isInternal" BOOLEAN NOT NULL,

    CONSTRAINT "AiCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiCall_day_idx" ON "AiCall"("day");

