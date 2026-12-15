-- AlterTable
ALTER TABLE "users" ADD COLUMN     "payout_method" VARCHAR(20) NOT NULL DEFAULT '',
ADD COLUMN     "payout_name" VARCHAR(100) NOT NULL DEFAULT '',
ADD COLUMN     "payout_number" VARCHAR(40) NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "pickups" ADD COLUMN     "keep" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "artworks" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "pickup_id" UUID,
    "giver_name" TEXT NOT NULL,
    "giver_phone" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "made_from" TEXT NOT NULL,
    "keep" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'Being made',
    "price" INTEGER,
    "product_id" TEXT,
    "order_id" UUID,
    "share" INTEGER NOT NULL,
    "sold_price" INTEGER,
    "sold_at" TIMESTAMP(3),
    "giver_amount" INTEGER,
    "paid_at" TIMESTAMP(3),
    "paid_method" TEXT,
    "paid_ref" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "artworks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "artworks_product_id_key" ON "artworks"("product_id");

-- CreateIndex
CREATE INDEX "artworks_user_id_idx" ON "artworks"("user_id");

-- CreateIndex
CREATE INDEX "artworks_pickup_id_idx" ON "artworks"("pickup_id");

-- CreateIndex
CREATE INDEX "artworks_order_id_idx" ON "artworks"("order_id");

-- AddForeignKey
ALTER TABLE "artworks" ADD CONSTRAINT "artworks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artworks" ADD CONSTRAINT "artworks_pickup_id_fkey" FOREIGN KEY ("pickup_id") REFERENCES "pickups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

