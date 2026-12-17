-- No inference from mutable profile settings for historical orders.
ALTER TABLE "Order" ADD COLUMN "currency" TEXT;
