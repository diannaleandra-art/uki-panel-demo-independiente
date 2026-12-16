-- Configuración comercial aislada por local; las ventas históricas no se reescriben.
BEGIN;
CREATE TABLE IF NOT EXISTS public.uki_carta_armado_original_v1 (
 branch text NOT NULL CHECK(branch IN ('arica','serena')),
 sku text NOT NULL CHECK(sku IN ('monthly:sesenta-ahorro','monthly:sesenta-edenred','monthly:ciento-ocho-mes')),
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<=3500),
 active boolean NOT NULL DEFAULT true,
 version bigint NOT NULL CHECK(version>0),
 updated_by text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(branch,sku)
);
COMMIT;
