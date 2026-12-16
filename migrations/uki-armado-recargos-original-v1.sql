-- Aditiva, sin cambios a precios históricos, inventario, pedidos ni caja.
CREATE TABLE IF NOT EXISTS public.uki_armado_recargos_original_v1 (
 branch text NOT NULL CHECK(branch IN ('arica','serena')),
 category text NOT NULL CHECK(category IN ('vegetal','proteina','envoltura')),
 name_key text NOT NULL, scope text NOT NULL CHECK(scope IN ('classic','premium','monthly','handroll','burger','gohan','burgerExtraProtein','burgerExtraVegetal')),
 name text NOT NULL CHECK(length(name) BETWEEN 2 AND 70), surcharge integer NOT NULL CHECK(surcharge BETWEEN 0 AND 50000),
 available boolean NOT NULL, active boolean NOT NULL DEFAULT true,
 version bigint NOT NULL CHECK(version>0), updated_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(branch,category,name_key,scope)
);
