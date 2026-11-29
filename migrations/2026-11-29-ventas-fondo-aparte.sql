-- Registro independiente. No hay triggers, referencias ni escrituras a ventas, caja, pedidos o delivery.
CREATE TABLE IF NOT EXISTS public.ventas_fondo_aparte_v1 (
 sucursal text NOT NULL CHECK (sucursal IN ('uki:arica','uki:serena','romo:serena')),
 id uuid NOT NULL,
 fecha_entrega date NOT NULL,
 hora_entrega text NOT NULL CHECK (hora_entrega ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 recibe text NOT NULL CHECK (length(recibe) BETWEEN 2 AND 100),
 partidas jsonb NOT NULL CHECK (jsonb_typeof(partidas)='array' AND jsonb_array_length(partidas) BETWEEN 1 AND 30),
 subtotal integer NOT NULL CHECK (subtotal BETWEEN 1 AND 100000000),
 delivery integer NOT NULL CHECK (delivery BETWEEN 0 AND 1000000),
 creado_en timestamptz NOT NULL DEFAULT now(),
 creado_por text NOT NULL,
 pagado_en timestamptz,
 pagado_por text,
 huella text NOT NULL CHECK (length(huella)=64),
 PRIMARY KEY(sucursal,id),
 CHECK ((pagado_en IS NULL) = (pagado_por IS NULL))
);
CREATE INDEX IF NOT EXISTS ventas_fondo_aparte_v1_entregas ON public.ventas_fondo_aparte_v1(sucursal,fecha_entrega DESC,hora_entrega DESC);
REVOKE ALL ON public.ventas_fondo_aparte_v1 FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE (pagado_en,pagado_por) ON public.ventas_fondo_aparte_v1 TO romos_app_service;
