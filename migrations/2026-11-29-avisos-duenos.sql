BEGIN;
CREATE TABLE IF NOT EXISTS public.fin_avisos_dispositivos_v1(
 endpoint_hash text PRIMARY KEY CHECK (endpoint_hash ~ '^[a-f0-9]{64}$'),
 principal_hash text NOT NULL CHECK (principal_hash ~ '^[a-f0-9]{64}$'),
 subscription jsonb NOT NULL CHECK (jsonb_typeof(subscription)='object'),
 updated_at timestamptz NOT NULL DEFAULT now(),
 last_test_at timestamptz
);
CREATE TABLE IF NOT EXISTS public.fin_avisos_entregas_v1(
 event_hash text NOT NULL CHECK (event_hash ~ '^[a-f0-9]{64}$'),
 endpoint_hash text NOT NULL CHECK (endpoint_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (event_hash,endpoint_hash)
);
REVOKE ALL ON public.fin_avisos_dispositivos_v1,public.fin_avisos_entregas_v1 FROM PUBLIC;
COMMIT;
