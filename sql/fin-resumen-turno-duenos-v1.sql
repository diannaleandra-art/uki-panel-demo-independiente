BEGIN;
CREATE TABLE IF NOT EXISTS public.fin_resumen_turno_duenos_v1 (
 store_id text PRIMARY KEY CHECK (store_id IN ('uki:arica','uki:serena','romo:serena')),
 revision bigint NOT NULL CHECK (revision BETWEEN 1 AND 9007199254740991),
 fecha_operativa date NOT NULL,
 en_curso integer NOT NULL CHECK (en_curso BETWEEN 0 AND 100000),
 por_cobrar integer NOT NULL CHECK (por_cobrar BETWEEN 0 AND 100000),
 cobrado bigint NOT NULL CHECK (cobrado BETWEEN 0 AND 1000000000000),
 recibido_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.fin_resumen_turno_duenos_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fin_resumen_turno_duenos_v1 FROM PUBLIC;
COMMIT;
