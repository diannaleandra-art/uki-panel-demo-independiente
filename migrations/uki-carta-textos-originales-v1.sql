-- Sólo texto comercial. No toca productos originales, recetas, precios, pedidos ni caja.
CREATE TABLE IF NOT EXISTS public.uki_carta_textos_originales_v1 (
 branch text NOT NULL CHECK(branch IN ('arica','serena')),
 sku text NOT NULL CHECK(sku ~ '^(dish|pizza|monthly|topping):[a-zA-Z0-9_-]{1,110}$'),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 2 AND 90),
 description text NOT NULL DEFAULT '' CHECK(length(description)<=500),
 active boolean NOT NULL DEFAULT true,
 version bigint NOT NULL CHECK(version>0),
 updated_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(branch,sku)
);
