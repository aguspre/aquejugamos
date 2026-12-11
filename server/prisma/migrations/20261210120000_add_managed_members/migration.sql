-- Perfiles sin cuenta (miembros administrados de un grupo)

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "archived_at" TIMESTAMP(3),
ADD COLUMN     "is_managed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "managed_by" UUID,
ADD COLUMN     "managed_group_id" UUID;

-- Un perfil administrado siempre pertenece a un grupo, y un usuario real nunca
-- tiene grupo administrador ni archivo (evita que el cascade de groups lo borre).
ALTER TABLE "users" ADD CONSTRAINT "users_managed_requires_group_chk"
  CHECK (
    ("is_managed" AND "managed_group_id" IS NOT NULL)
    OR (NOT "is_managed" AND "managed_group_id" IS NULL AND "archived_at" IS NULL)
  );

-- CreateIndex
CREATE INDEX "users_managed_group_id_idx" ON "users"("managed_group_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_managed_group_id_fkey" FOREIGN KEY ("managed_group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_managed_by_fkey" FOREIGN KEY ("managed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
