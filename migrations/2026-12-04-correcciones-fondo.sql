-- Solo fondo aparte. Conserva el movimiento original en la auditoría; no toca pedidos ni caja.
ALTER TABLE public.ventas_fondo_aparte_v1
 ADD COLUMN IF NOT EXISTS revision_fondo integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS anulado_en timestamptz;
ALTER TABLE public.ventas_fondo_abonos_v1
 ADD COLUMN IF NOT EXISTS revision_fondo integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS anulado_en timestamptz;
CREATE TABLE IF NOT EXISTS public.ventas_fondo_correcciones_v1 (
 sucursal text NOT NULL CHECK (sucursal IN ('uki:arica','uki:serena','romo:serena')),
 id uuid NOT NULL,
 cliente_id uuid NOT NULL,
 movimiento_id uuid NOT NULL,
 tipo text NOT NULL CHECK (tipo IN ('compra','abono')),
 accion text NOT NULL CHECK (accion IN ('editar','anular')),
 motivo text NOT NULL CHECK (length(motivo) BETWEEN 3 AND 200),
 actor text NOT NULL,
 anterior jsonb NOT NULL,
 nuevo jsonb NOT NULL,
 creado_en timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(sucursal,id),
 FOREIGN KEY(sucursal,cliente_id) REFERENCES public.ventas_fondo_clientes_v1(sucursal,id)
);
CREATE INDEX IF NOT EXISTS fondo_correcciones_cliente_v1
 ON public.ventas_fondo_correcciones_v1(sucursal,cliente_id,creado_en DESC);
REVOKE ALL ON public.ventas_fondo_correcciones_v1 FROM PUBLIC;
