-- AlterTable
ALTER TABLE "productos" ADD COLUMN     "es_cinta_colocada" BOOLEAN NOT NULL DEFAULT false;

-- Marca, por sucursal, el producto que hasta ahora se reconocía por su nombre.
UPDATE "productos"
SET "es_cinta_colocada" = true
WHERE "id" IN (
  SELECT DISTINCT ON ("sucursal_id") "id"
  FROM "productos"
  WHERE "categoria"::text = 'CINTA' AND "nombre" ILIKE '%colocad%'
  ORDER BY "sucursal_id", "activo" DESC, "id"
);
