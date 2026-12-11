-- AlterTable: links públicos de catálogo de venta y wishlist
ALTER TABLE "users" ADD COLUMN     "sale_share_token" VARCHAR(32),
ADD COLUMN     "wishlist_share_token" VARCHAR(32);

-- AlterTable: catálogo de venta sobre la ludoteca
ALTER TABLE "user_games" ADD COLUMN     "for_sale" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sale_condition" VARCHAR(16),
ADD COLUMN     "sale_currency" VARCHAR(3) NOT NULL DEFAULT 'ARS',
ADD COLUMN     "sale_listed_at" TIMESTAMP(3),
ADD COLUMN     "sale_notes" TEXT,
ADD COLUMN     "sale_price" DECIMAL(12,2);

-- CreateTable
CREATE TABLE "wishlist_items" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "game_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "image_url" TEXT,
    "store_url" TEXT,
    "store_name" VARCHAR(120),
    "price" DECIMAL(12,2),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'ARS',
    "priority" SMALLINT NOT NULL DEFAULT 2,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wishlist_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "wishlist_items_user_id_priority_idx" ON "wishlist_items"("user_id", "priority");

-- CreateIndex
CREATE INDEX "wishlist_items_game_id_idx" ON "wishlist_items"("game_id");

-- CreateIndex
CREATE UNIQUE INDEX "wishlist_items_user_id_game_id_key" ON "wishlist_items"("user_id", "game_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_sale_share_token_key" ON "users"("sale_share_token");

-- CreateIndex
CREATE UNIQUE INDEX "users_wishlist_share_token_key" ON "users"("wishlist_share_token");

-- CreateIndex
CREATE INDEX "user_games_user_id_for_sale_idx" ON "user_games"("user_id", "for_sale");

-- AddForeignKey
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Data: la wishlist pasa a ser una sección separada de la ludoteca. Los juegos
-- marcados como "wishlist" se mueven a wishlist_items y salen de user_games.
INSERT INTO "wishlist_items" ("id", "user_id", "game_id", "title", "image_url", "notes", "created_at", "updated_at")
SELECT gen_random_uuid(), ug."user_id", ug."game_id", LEFT(g."name", 200),
       COALESCE(g."image_url", g."thumbnail_url"), ug."notes", ug."created_at", CURRENT_TIMESTAMP
FROM "user_games" ug
JOIN "games" g ON g."id" = ug."game_id"
WHERE ug."status" = 'wishlist'
ON CONFLICT ("user_id", "game_id") DO NOTHING;

DELETE FROM "user_games" WHERE "status" = 'wishlist';
