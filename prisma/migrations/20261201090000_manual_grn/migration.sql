-- AlterTable
ALTER TABLE "goods_receipt" ADD COLUMN     "mrRef" TEXT,
ADD COLUMN     "poRef" TEXT,
ALTER COLUMN "purchaseOrderId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "goods_receipt_line" ALTER COLUMN "purchaseOrderLineId" DROP NOT NULL;
