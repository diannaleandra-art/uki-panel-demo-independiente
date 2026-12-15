-- Historial cifrado del cliente. No contiene pedidos de operación ni modifica pagos.
CREATE TABLE IF NOT EXISTS public.uki_historial_privado_v1 (
 account_hash text PRIMARY KEY CHECK(account_hash ~ '^[0-9a-f]{64}$'),
 proof_hash text UNIQUE NOT NULL CHECK(proof_hash ~ '^[0-9a-f]{64}$'),
 blob text NOT NULL CHECK(length(blob)<=220000),
 version bigint NOT NULL CHECK(version>0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '30 days'
);
