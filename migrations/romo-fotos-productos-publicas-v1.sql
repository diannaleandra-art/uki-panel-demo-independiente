-- Aditiva: no modifica la tabla privada de fotos ni sus versiones, no publica borradores.
CREATE TABLE IF NOT EXISTS public.romo_fotos_productos_publicas_v1 (
 store_id text NOT NULL CHECK(store_id='romo:serena'),
 sku text NOT NULL CHECK(length(sku) BETWEEN 5 AND 100),
 version bigint NOT NULL CHECK(version BETWEEN 1 AND 100000),
 contenido bytea CHECK(octet_length(contenido) BETWEEN 1024 AND 300000),
 personalizado boolean NOT NULL DEFAULT false,
 responsable_uid text NOT NULL, actualizado_en timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(store_id,sku)
);
CREATE TABLE IF NOT EXISTS public.romo_fotos_productos_auditoria_v1 (
 event_id uuid PRIMARY KEY,store_id text NOT NULL CHECK(store_id='romo:serena'),
 sku text NOT NULL,version bigint NOT NULL,
 accion text NOT NULL CHECK(accion IN ('subir','quitar')),
 responsable_uid text NOT NULL,registrado_en timestamptz NOT NULL DEFAULT now(),
 sha256 text
);
