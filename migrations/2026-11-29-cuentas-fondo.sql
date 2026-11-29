CREATE TABLE IF NOT EXISTS public.ventas_fondo_clientes_v1 (
 sucursal text NOT NULL CHECK (sucursal IN ('uki:arica','uki:serena','romo:serena')),
 id uuid NOT NULL,
 nombre text NOT NULL CHECK (length(nombre) BETWEEN 2 AND 100),
 creado_por text NOT NULL,
 creado_en timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(sucursal,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS fondo_clientes_nombre_v1 ON public.ventas_fondo_clientes_v1(sucursal,lower(nombre));
CREATE TABLE IF NOT EXISTS public.ventas_fondo_abonos_v1 (
 sucursal text NOT NULL,
 id uuid NOT NULL,
 cliente_id uuid NOT NULL,
 fecha date NOT NULL,
 monto integer NOT NULL CHECK (monto BETWEEN 1 AND 100000000),
 nota text NOT NULL DEFAULT '' CHECK (length(nota)<=100),
 creado_por text NOT NULL,
 creado_en timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(sucursal,id),
 FOREIGN KEY(sucursal,cliente_id) REFERENCES public.ventas_fondo_clientes_v1(sucursal,id)
);
CREATE INDEX IF NOT EXISTS fondo_abonos_cuenta_v1 ON public.ventas_fondo_abonos_v1(sucursal,cliente_id,fecha);
ALTER TABLE public.ventas_fondo_aparte_v1 ADD COLUMN IF NOT EXISTS cliente_id uuid;
ALTER TABLE public.ventas_fondo_aparte_v1 ADD CONSTRAINT fondo_venta_cliente_v1 FOREIGN KEY (sucursal,cliente_id) REFERENCES public.ventas_fondo_clientes_v1(sucursal,id);
ALTER TABLE public.ventas_fondo_aparte_v1 ADD COLUMN IF NOT EXISTS responsable text CHECK (length(responsable) BETWEEN 2 AND 100);
CREATE INDEX IF NOT EXISTS fondo_ventas_cuenta_v1 ON public.ventas_fondo_aparte_v1(sucursal,cliente_id,fecha_entrega) WHERE cliente_id IS NOT NULL;
REVOKE ALL ON public.ventas_fondo_clientes_v1, public.ventas_fondo_abonos_v1 FROM PUBLIC;
GRANT SELECT, INSERT ON public.ventas_fondo_clientes_v1, public.ventas_fondo_abonos_v1 TO romos_app_service;
GRANT UPDATE (cliente_id,responsable) ON public.ventas_fondo_aparte_v1 TO romos_app_service;
