-- Solo Mi Administración. No modifica usuarios, permisos, caja ni stock.
BEGIN;
CREATE TABLE IF NOT EXISTS public.fin_responsables_local_v1 (
 sucursal_id uuid PRIMARY KEY REFERENCES public.fin_sucursales(id) ON DELETE RESTRICT,
 responsables jsonb NOT NULL CHECK (jsonb_typeof(responsables)='object'),
 version integer NOT NULL DEFAULT 1 CHECK (version>0),
 actualizado_en timestamptz NOT NULL DEFAULT now(),
 actualizado_por text NOT NULL
);
ALTER TABLE public.fin_responsables_local_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fin_responsables_local_v1 FROM PUBLIC;
-- Ejecutar con el rol propietario de la base privada de Mi Administración.
COMMIT;
