-- Asociación exclusivamente administrativa. No modifica compras ni inventario.
BEGIN;
CREATE TABLE IF NOT EXISTS public.fin_compra_recepcion_v1 (
 bodega text NOT NULL CHECK(bodega IN ('arica','serena')),
 rut_emisor text NOT NULL,
 tipo_doc text NOT NULL,
 folio text NOT NULL,
 compra_id uuid NOT NULL REFERENCES public.fin_movimientos(id) ON DELETE CASCADE,
 vinculado_por text NOT NULL,
 vinculado_en timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (bodega,rut_emisor,tipo_doc,folio),
 UNIQUE (bodega,compra_id)
);
ALTER TABLE public.fin_compra_recepcion_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fin_compra_recepcion_v1 FROM PUBLIC;
COMMIT;
