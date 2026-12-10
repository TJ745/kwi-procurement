-- AlterTable
ALTER TABLE "payment_request" ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "payment_request_revision" (
    "id" TEXT NOT NULL,
    "paymentRequestId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "reason" TEXT,
    "revisedById" TEXT NOT NULL,
    "revisedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_request_revision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_request_revision_revisedById_idx" ON "payment_request_revision"("revisedById");

-- CreateIndex
CREATE UNIQUE INDEX "payment_request_revision_paymentRequestId_revision_key" ON "payment_request_revision"("paymentRequestId", "revision");

-- AddForeignKey
ALTER TABLE "payment_request_revision" ADD CONSTRAINT "payment_request_revision_paymentRequestId_fkey" FOREIGN KEY ("paymentRequestId") REFERENCES "payment_request"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_request_revision" ADD CONSTRAINT "payment_request_revision_revisedById_fkey" FOREIGN KEY ("revisedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
