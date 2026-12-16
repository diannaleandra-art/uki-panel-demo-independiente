-- Migración aditiva. Ejecutar antes de activar el editor; no modifica tablas de ventas ni armados anteriores.
CREATE TABLE IF NOT EXISTS public.uki_armados_fotos_extra_v1 (
 store text NOT NULL CHECK (store IN ('uki:arica','uki:serena','romo:serena')),
 preset_id text NOT NULL CHECK(preset_id ~ '^a[0-9a-f]{32}$'),
 mime text CHECK(mime IN ('image/jpeg','image/png','image/webp')),
 data_base64 text CHECK(length(data_base64)<=350000),
 version bigint NOT NULL CHECK(version>0), updated_by text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(store,preset_id),CHECK((mime IS NULL)=(data_base64 IS NULL))
);
