-- CreateTable
CREATE TABLE "ErrorCount" (
    "day" DATE NOT NULL,
    "context" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL DEFAULT '',
    "count" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ErrorCount_pkey" PRIMARY KEY ("day","context","name","code")
);
