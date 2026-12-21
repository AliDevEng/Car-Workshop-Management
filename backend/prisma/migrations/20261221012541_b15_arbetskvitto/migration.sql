-- CreateEnum
CREATE TYPE "WorkReceiptStatus" AS ENUM ('DRAFT', 'FINALISED');

-- AlterEnum
ALTER TYPE "DocumentType" ADD VALUE 'WORK_RECEIPT';

-- AlterTable
ALTER TABLE "QuoteLine" ADD COLUMN     "discountOre" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "WorkOrderLine" ADD COLUMN     "discountOre" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "WorkReceipt" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "number" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "supersedesWorkReceiptId" TEXT,
    "status" "WorkReceiptStatus" NOT NULL DEFAULT 'DRAFT',
    "performedOn" DATE NOT NULL,
    "odometerKm" INTEGER NOT NULL,
    "performedByUserId" TEXT NOT NULL,
    "netOre" INTEGER NOT NULL,
    "vatOre" INTEGER NOT NULL,
    "grossOre" INTEGER NOT NULL,
    "roundingOre" INTEGER NOT NULL,
    "otherInfo" TEXT,
    "nextServiceDueKm" INTEGER,
    "nextServiceDueDate" DATE,
    "documentId" TEXT,
    "finalisedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WorkReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkReceiptLine" (
    "id" TEXT NOT NULL,
    "workReceiptId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "type" "WorkOrderLineType" NOT NULL,
    "articleId" TEXT,
    "articleSku" TEXT,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit" "Unit" NOT NULL,
    "unitPriceOre" INTEGER NOT NULL,
    "discountOre" INTEGER NOT NULL DEFAULT 0,
    "vatRateBps" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WorkReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkReceipt_number_key" ON "WorkReceipt"("number");

-- CreateIndex
CREATE UNIQUE INDEX "WorkReceipt_supersedesWorkReceiptId_key" ON "WorkReceipt"("supersedesWorkReceiptId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkReceipt_documentId_key" ON "WorkReceipt"("documentId");

-- CreateIndex
CREATE INDEX "WorkReceipt_workOrderId_idx" ON "WorkReceipt"("workOrderId");

-- CreateIndex
CREATE INDEX "WorkReceipt_performedByUserId_idx" ON "WorkReceipt"("performedByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkReceipt_workOrderId_revision_key" ON "WorkReceipt"("workOrderId", "revision");

-- CreateIndex
CREATE INDEX "WorkReceiptLine_workReceiptId_sortOrder_idx" ON "WorkReceiptLine"("workReceiptId", "sortOrder");

-- CreateIndex
CREATE INDEX "WorkReceiptLine_articleId_idx" ON "WorkReceiptLine"("articleId");

-- AddForeignKey
ALTER TABLE "WorkReceipt" ADD CONSTRAINT "WorkReceipt_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkReceipt" ADD CONSTRAINT "WorkReceipt_supersedesWorkReceiptId_fkey" FOREIGN KEY ("supersedesWorkReceiptId") REFERENCES "WorkReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkReceipt" ADD CONSTRAINT "WorkReceipt_performedByUserId_fkey" FOREIGN KEY ("performedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkReceipt" ADD CONSTRAINT "WorkReceipt_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkReceiptLine" ADD CONSTRAINT "WorkReceiptLine_workReceiptId_fkey" FOREIGN KEY ("workReceiptId") REFERENCES "WorkReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkReceiptLine" ADD CONSTRAINT "WorkReceiptLine_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
