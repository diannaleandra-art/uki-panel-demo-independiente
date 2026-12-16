-- Extiende solamente el tipo de catálogo de productos personalizados, no inventario ni pedidos.
BEGIN;
ALTER TABLE public.uki_carta_productos_custom_v1
 DROP CONSTRAINT IF EXISTS uki_carta_productos_custom_v1_kind_check,
 DROP CONSTRAINT IF EXISTS uki_carta_productos_custom_v1_group_key_check,
 DROP CONSTRAINT IF EXISTS uki_carta_productos_custom_v1_check,
 DROP CONSTRAINT IF EXISTS uki_carta_productos_custom_v1_tipos_adicionales_v4;
ALTER TABLE public.uki_carta_productos_custom_v1
 ADD CONSTRAINT uki_carta_productos_custom_v1_tipos_adicionales_v4 CHECK(
  (kind='pizza' AND group_key='pizzas' AND branch='arica') OR
  (kind='dish' AND group_key='entradas') OR
  (kind='extra' AND group_key='salsas') OR
  (kind='topping' AND group_key='fusion')
 );
CREATE UNIQUE INDEX IF NOT EXISTS uki_carta_adicionales_nombre_uq_v4
 ON public.uki_carta_productos_custom_v1 (branch,kind,lower(trim(name)))
 WHERE kind IN ('extra','topping');
COMMIT;
