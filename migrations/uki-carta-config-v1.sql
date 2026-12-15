-- Migración aditiva: no cambia ventas, pedidos, inventario o caja.
CREATE TABLE IF NOT EXISTS public.uki_carta_config_v1 (
 store text PRIMARY KEY CHECK (store IN ('uki:arica','uki:serena','romo:serena')),
 config jsonb NOT NULL, version bigint NOT NULL CHECK(version>0),
 updated_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.uki_armados_fotos_v1 (
 store text NOT NULL CHECK (store IN ('uki:arica','uki:serena','romo:serena')),
 size integer NOT NULL CHECK(size IN (24,36,60)),
 mime text CHECK(mime IN ('image/jpeg','image/png','image/webp')),
 data_base64 text CHECK(length(data_base64)<=350000),
 version bigint NOT NULL CHECK(version>0), updated_by text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(store,size),CHECK((mime IS NULL)=(data_base64 IS NULL))
);
