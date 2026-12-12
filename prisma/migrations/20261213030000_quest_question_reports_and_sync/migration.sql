CREATE TABLE "LanguageQuestQuestionReport" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "challengeId" TEXT NOT NULL REFERENCES "LanguageQuestChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "reason" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "LanguageQuestQuestionReport_userId_challengeId_key" ON "LanguageQuestQuestionReport"("userId","challengeId");
CREATE INDEX "LanguageQuestQuestionReport_resolvedAt_updatedAt_idx" ON "LanguageQuestQuestionReport"("resolvedAt","updatedAt");
CREATE INDEX "LanguageQuestQuestionReport_challengeId_idx" ON "LanguageQuestQuestionReport"("challengeId");

CREATE TABLE "LanguageQuestAnswerReceipt" (
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "requestId" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL REFERENCES "LanguageQuestChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "correct" BOOLEAN NOT NULL,
    "pointsAwarded" INTEGER NOT NULL,
    PRIMARY KEY ("userId","requestId")
);
CREATE INDEX "LanguageQuestAnswerReceipt_challengeId_idx" ON "LanguageQuestAnswerReceipt"("challengeId");
