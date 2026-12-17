-- Lote 6D. No ejecutar en producción antes de pruebas integrales.
-- Funciones verificadas en el catálogo de la base activa el 16-12-2026.
-- Si alguna cambió, abortar toda la transacción: nunca sobreescribir una versión nueva.
BEGIN;
DO $guard$
BEGIN
 IF md5(pg_get_functiondef(to_regprocedure('public.uki_confirmar_regalo_piloto_v1(text,text,text,integer,integer,boolean,text)'))) IS DISTINCT FROM 'ff27e83c57d1bfb13d201225a751d67d' THEN RAISE EXCEPTION 'Cambió función uki_confirmar_regalo_piloto_v1; revisar migración'; END IF;
 IF md5(pg_get_functiondef(to_regprocedure('public.uki_confirmar_regalo_sucursal_v2(text,text,text,integer,integer,boolean,text)'))) IS DISTINCT FROM 'b576fde14d2f8cf7bf186db195ca0d66' THEN RAISE EXCEPTION 'Cambió función uki_confirmar_regalo_sucursal_v2; revisar migración'; END IF;
 IF md5(pg_get_functiondef(to_regprocedure('public.uki_consultar_sorpresa_carrito_v1(text,text,text,integer,integer)'))) IS DISTINCT FROM 'f9a5a3fd02f4147e7c58d6a237ed986b' THEN RAISE EXCEPTION 'Cambió función uki_consultar_sorpresa_carrito_v1; revisar migración'; END IF;
 IF md5(pg_get_functiondef(to_regprocedure('public.uki_premio_carro_v1(jsonb,integer,integer)'))) IS DISTINCT FROM '6261ec1ced90bda283895e4a181a0875' THEN RAISE EXCEPTION 'Cambió función uki_premio_carro_v1; revisar migración'; END IF;
 IF md5(pg_get_functiondef(to_regprocedure('public.uki_reservar_sorpresa_carta_v1(uuid,text,text,text)'))) IS DISTINCT FROM '2b33b43c93acfcd0b439758769cae216' THEN RAISE EXCEPTION 'Cambió función uki_reservar_sorpresa_carta_v1; revisar migración'; END IF;
 IF md5(pg_get_functiondef(to_regprocedure('public.uki_preparar_regalo_caja_carta_v1(uuid,text,text,integer,integer,text,boolean)'))) IS DISTINCT FROM '5007e08a73031ce86e52a32fe91f0381' THEN RAISE EXCEPTION 'Cambió preparación regalo v1'; END IF;
 IF md5(pg_get_functiondef(to_regprocedure('public.uki_preparar_regalo_caja_carta_v2(text,uuid,text,text,integer,integer,text,boolean)'))) IS DISTINCT FROM '15dfe0b418ecfd6eda2294878e05e05b' THEN RAISE EXCEPTION 'Cambió preparación regalo v2'; END IF;
 IF md5(pg_get_functiondef(to_regprocedure('public.uki_vincular_sorpresa_carrito_v1(uuid)'))) IS DISTINCT FROM '39a07e4c09ea18fb5e02ea31d621647f' THEN RAISE EXCEPTION 'Cambió vinculación carrito'; END IF;
 IF EXISTS (SELECT 1 FROM (VALUES ('uki_regalos_piloto_v1'),('uki_regalos_sucursales_v2')) t(tabla)
  WHERE (SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c WHERE c.conrelid=to_regclass('public.'||t.tabla) AND c.conname=t.tabla||'_beneficio_check')
   IS DISTINCT FROM 'CHECK ((beneficio = ANY (ARRAY[''ninguno''::text, ''12-piezas''::text, ''2-korokes''::text, ''5-porciento''::text, ''koroke-sorpresa''::text])))')
 THEN RAISE EXCEPTION 'Cambió restricción de beneficios'; END IF;
END;
$guard$;
-- Regalos físicos de preparación fija (sin elección de ingredientes ni recargos).
CREATE FUNCTION public.uki_regalo_nombre_producto_v1(p_sku text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog','public' AS $nombre$
 SELECT CASE p_sku
  WHEN 'dish:korokes-4' THEN '4 korokes'
  WHEN 'dish:gyozas-pollo' THEN 'Gyozas de pollo'
  WHEN 'dish:gyozas-camaron' THEN 'Gyozas de camarón'
  WHEN 'dish:alitas-papas' THEN 'Alitas fritas con papas'
  WHEN 'dish:papitas' THEN 'Papitas fritas'
  WHEN 'dish:pollo-furay' THEN 'Pollo furay con papas'
 ELSE NULL END
$nombre$;
CREATE FUNCTION public.uki_regalos_validar_productos_v1(p jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'pg_catalog','public' AS $validar$
DECLARE item jsonb; skus text[]:=ARRAY[]::text[]; k text;
BEGIN
 IF jsonb_typeof(p) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF jsonb_array_length(p)>6 THEN RETURN false; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p) LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
  IF NOT (item ?& ARRAY['sku','quantity','min','cap'])
    OR EXISTS (SELECT 1 FROM jsonb_object_keys(item) AS k(clave) WHERE clave NOT IN ('sku','quantity','min','cap')) THEN RETURN false; END IF;
  k:=item->>'sku';
  IF public.uki_regalo_nombre_producto_v1(k) IS NULL OR k=ANY(skus) THEN RETURN false; END IF;
  IF jsonb_typeof(item->'quantity') IS DISTINCT FROM 'number' OR item->>'quantity' !~ '^[0-9]{1,7}$'
   OR jsonb_typeof(item->'min') IS DISTINCT FROM 'number' OR item->>'min' !~ '^[0-9]{1,7}$'
   OR jsonb_typeof(item->'cap') IS DISTINCT FROM 'number' OR item->>'cap' !~ '^[0-9]{1,7}$' THEN RETURN false; END IF;
  IF (item->>'quantity')::int NOT BETWEEN 1 AND 5 OR (item->>'min')::int NOT BETWEEN 100 AND 3000000
   OR (item->>'cap')::int NOT BETWEEN 0 AND 1000 THEN RETURN false; END IF;
  skus:=array_append(skus,k);
 END LOOP;
 RETURN true;
END $validar$;
-- Conserva reglas históricas; no cambia ninguna decisión anterior.
ALTER TABLE public.uki_regalos_piloto_v1
 ADD COLUMN producto_sorpresa jsonb,
 DROP CONSTRAINT uki_regalos_piloto_v1_beneficio_check,
 ADD CONSTRAINT uki_regalos_piloto_v1_beneficio_check CHECK(beneficio IN ('ninguno','12-piezas','2-korokes','5-porciento','koroke-sorpresa','producto-sorpresa')),
 ADD CONSTRAINT uki_regalos_piloto_v1_producto_sorpresa_check CHECK((beneficio='producto-sorpresa')=(producto_sorpresa IS NOT NULL));
ALTER TABLE public.uki_regalos_sucursales_v2
 ADD COLUMN producto_sorpresa jsonb,
 DROP CONSTRAINT uki_regalos_sucursales_v2_beneficio_check,
 ADD CONSTRAINT uki_regalos_sucursales_v2_beneficio_check CHECK(beneficio IN ('ninguno','12-piezas','2-korokes','5-porciento','koroke-sorpresa','producto-sorpresa')),
 ADD CONSTRAINT uki_regalos_sucursales_v2_producto_sorpresa_check CHECK((beneficio='producto-sorpresa')=(producto_sorpresa IS NOT NULL));
CREATE FUNCTION public.uki_regalo_producto_confirmado_v1(p_scope text,p_pedido text) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path TO 'pg_catalog','public' AS $snap$
 SELECT producto_sorpresa FROM public.uki_regalos_piloto_v1 WHERE p_scope='serena' AND sucursal=p_scope AND pedido=p_pedido
 UNION ALL
 SELECT producto_sorpresa FROM public.uki_regalos_sucursales_v2 WHERE p_scope IN ('arica','romo') AND sucursal=p_scope AND pedido=p_pedido
$snap$;
-- Solo candidatos de regalos nuevos: respetar agotados y retirados de carta.
-- No se consulta disponibilidad para invalidar un premio ya adjudicado.
-- Romo sólo admite SKU afirmados por la lectura comercial oficial de esta consulta.
CREATE FUNCTION public.uki_regalo_producto_disponible_v1(p_scope text,p_sku text) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path TO 'pg_catalog','public' AS $stock$
BEGIN
 IF public.uki_regalo_nombre_producto_v1(p_sku) IS NULL THEN RETURN false; END IF;
 IF p_scope='romo' THEN
  RETURN p_sku=ANY(COALESCE(string_to_array(current_setting('uki.regalos_romostock',true),','),ARRAY[]::text[]));
 END IF;
 IF p_scope IS NULL OR p_scope NOT IN ('arica','serena') THEN RETURN false; END IF;
 -- Si todavía no se puede comprobar disponibilidad comercial completa, excluir
 -- solo este tipo nuevo de premio físico. No bloquear los cuatro beneficios existentes.
 IF to_regclass('public.uki_carta_items_v1') IS NULL OR
    to_regclass('public.uki_carta_visibilidad_v1') IS NULL THEN RETURN false; END IF;
 RETURN NOT EXISTS (SELECT 1 FROM public.uki_carta_items_v1
                     WHERE branch=p_scope AND sku=p_sku AND available IS NOT TRUE)
    AND NOT EXISTS (SELECT 1 FROM public.uki_carta_visibilidad_v1
                     WHERE branch=p_scope AND sku=p_sku AND visible IS NOT TRUE);
END;
$stock$;
REVOKE ALL ON FUNCTION public.uki_regalo_nombre_producto_v1(text),public.uki_regalos_validar_productos_v1(jsonb),
 public.uki_regalo_producto_confirmado_v1(text,text),public.uki_regalo_producto_disponible_v1(text,text) FROM PUBLIC;
-- Un ajuste por local, sin retroactividad. No se reescriben decisiones.
CREATE TABLE public.uki_regalos_reglas_panel_v1 (
 scope text PRIMARY KEY CHECK(scope IN ('arica','serena','romo')),
 version integer NOT NULL CHECK(version>=1),
 chance integer NOT NULL CHECK(chance BETWEEN 0 AND 100),
 discount integer NOT NULL CHECK(discount BETWEEN 1 AND 50),
 products jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(public.uki_regalos_validar_productos_v1(products)),
 ever_min integer NOT NULL CHECK(ever_min BETWEEN 100 AND 11001),
 ever_min12 integer NOT NULL CHECK(ever_min12 BETWEEN 100 AND 30001),
 min12 integer NOT NULL CHECK(min12 BETWEEN 100 AND 3000000),
 min2 integer NOT NULL CHECK(min2 BETWEEN 100 AND 3000000),
 min5 integer NOT NULL CHECK(min5 BETWEEN 100 AND 3000000),
 min1 integer NOT NULL CHECK(min1 BETWEEN 100 AND 3000000),
 cap12 integer NOT NULL CHECK(cap12 BETWEEN 0 AND 1000),
 cap2 integer NOT NULL CHECK(cap2 BETWEEN 0 AND 1000),
 cap5 integer NOT NULL CHECK(cap5 BETWEEN 0 AND 1000),
 cap1 integer NOT NULL CHECK(cap1 BETWEEN 0 AND 1000),
 updated_by text NOT NULL CHECK(length(updated_by) BETWEEN 1 AND 200),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.uki_regalos_reglas_auditoria_v1 (
 scope text NOT NULL CHECK(scope IN ('arica','serena','romo')),
 version integer NOT NULL CHECK(version>=1),
 anterior jsonb NOT NULL,
 nueva jsonb NOT NULL,
 updated_by text NOT NULL CHECK(length(updated_by) BETWEEN 1 AND 200),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(scope,version)
);
REVOKE ALL ON public.uki_regalos_reglas_panel_v1,public.uki_regalos_reglas_auditoria_v1 FROM PUBLIC;
-- Sin filas nuevas, los resultados son exactamente los anteriores. Los mínimos son inclusivos.
CREATE FUNCTION public.uki_regalos_reglas_v1(p_scope text)
 RETURNS TABLE(version integer,chance integer,discount integer,min12 integer,min2 integer,min5 integer,min1 integer,cap12 integer,cap2 integer,cap5 integer,cap1 integer,products jsonb)
 LANGUAGE sql STABLE SET search_path TO 'pg_catalog','public'
 AS $rules$
 SELECT COALESCE(r.version,0),COALESCE(r.chance,20),COALESCE(r.discount,5),COALESCE(r.min12,30001),COALESCE(r.min2,20000),COALESCE(r.min5,18001),COALESCE(r.min1,11001),COALESCE(r.cap12,3),COALESCE(r.cap2,5),COALESCE(r.cap5,5),COALESCE(r.cap1,5),COALESCE(r.products,'[]'::jsonb)
 FROM (SELECT p_scope AS scope WHERE p_scope IN ('arica','serena','romo')) s
 LEFT JOIN public.uki_regalos_reglas_panel_v1 r ON r.scope=s.scope
 $rules$;
-- Guardado y auditoría juntos, sin escribir en premios, carritos ni pedidos.
CREATE FUNCTION public.uki_regalos_guardar_reglas_v1(p_scope text,p_expected integer,p_values jsonb,p_uid text)
 RETURNS TABLE(version integer)
 LANGUAGE plpgsql SET search_path TO 'pg_catalog','public'
 AS $save$
 DECLARE actual record; siguiente integer; previo jsonb; productos_nuevos jsonb; piso_productos integer;
 BEGIN
 IF p_scope IS NULL OR p_scope NOT IN ('arica','serena','romo') OR p_expected IS NULL OR p_expected<0
 OR p_uid IS NULL OR length(p_uid) NOT BETWEEN 1 AND 200 OR jsonb_typeof(p_values) IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'Configuración inválida' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('uki-regalos-reglas-v1:'||p_scope));
 SELECT * INTO actual FROM public.uki_regalos_reglas_v1(p_scope);
 IF actual.version IS DISTINCT FROM p_expected THEN RETURN; END IF;
 productos_nuevos:=COALESCE(p_values->'products',actual.products);
 IF NOT public.uki_regalos_validar_productos_v1(productos_nuevos) THEN RAISE EXCEPTION 'Regalos de productos inválidos' USING ERRCODE='22023'; END IF;
 SELECT COALESCE(min((x->>'min')::int),11001) INTO piso_productos FROM jsonb_array_elements(productos_nuevos) x;
 previo:=to_jsonb(actual)-'version';
 siguiente:=p_expected+1;
 INSERT INTO public.uki_regalos_reglas_panel_v1(scope,version,chance,discount,products,ever_min,ever_min12,min12,min2,min5,min1,cap12,cap2,cap5,cap1,updated_by)
 VALUES(p_scope,siguiente,(p_values->>'chance')::integer,(p_values->>'discount')::integer,productos_nuevos,LEAST(11001,piso_productos,(p_values->>'min12')::integer,(p_values->>'min2')::integer,(p_values->>'min5')::integer,(p_values->>'min1')::integer),LEAST(30001,(p_values->>'min12')::integer),(p_values->>'min12')::integer,(p_values->>'min2')::integer,(p_values->>'min5')::integer,(p_values->>'min1')::integer,(p_values->>'cap12')::integer,(p_values->>'cap2')::integer,(p_values->>'cap5')::integer,(p_values->>'cap1')::integer,p_uid)
 ON CONFLICT(scope) DO UPDATE SET version=EXCLUDED.version,chance=EXCLUDED.chance,discount=EXCLUDED.discount,products=EXCLUDED.products,ever_min=LEAST(uki_regalos_reglas_panel_v1.ever_min,EXCLUDED.ever_min),ever_min12=LEAST(uki_regalos_reglas_panel_v1.ever_min12,EXCLUDED.ever_min12),min12=EXCLUDED.min12,min2=EXCLUDED.min2,min5=EXCLUDED.min5,min1=EXCLUDED.min1,cap12=EXCLUDED.cap12,cap2=EXCLUDED.cap2,cap5=EXCLUDED.cap5,cap1=EXCLUDED.cap1,
 updated_by=EXCLUDED.updated_by,updated_at=now();
 INSERT INTO public.uki_regalos_reglas_auditoria_v1(scope,version,anterior,nueva,updated_by)
 VALUES(p_scope,siguiente,previo,(SELECT to_jsonb(r)-'version' FROM public.uki_regalos_reglas_v1(p_scope) r),p_uid);
 RETURN QUERY SELECT siguiente;
 END
 $save$;
REVOKE ALL ON FUNCTION public.uki_regalos_reglas_v1(text),public.uki_regalos_guardar_reglas_v1(text,integer,jsonb,text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.uki_confirmar_regalo_piloto_v1(p_sucursal text, p_pedido text, p_canal text, p_productos integer, p_elegible_5 integer, p_tiene_otro boolean, p_variante text)
 RETURNS TABLE(beneficio text, descuento integer, dia date, variante text)
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
 d date := (clock_timestamp() AT TIME ZONE 'America/Santiago')::date;
 previo public.uki_regalos_piloto_v1%ROWTYPE;
 elegido text := 'ninguno';
 monto integer := 0;
 n12 integer;
 n2 integer;
 n5 integer;
 n1 integer;
 opciones text[] := ARRAY[]::text[];
 reglas record;
 candidato jsonb; producto_elegido jsonb; usados integer;
BEGIN
 IF p_sucursal IS DISTINCT FROM 'serena' OR p_pedido IS NULL OR p_pedido !~ '^[a-zA-Z0-9:_-]{12,120}$'
    OR p_canal IS NULL OR p_canal NOT IN ('delivery','retiro','local')
    OR p_productos IS NULL OR p_productos NOT BETWEEN 0 AND 100000000
    OR (p_elegible_5 IS NOT NULL AND p_elegible_5 NOT BETWEEN 0 AND p_productos)
    OR p_tiene_otro IS NULL OR (p_variante IS NOT NULL AND p_variante NOT IN ('pollo','kanicama','vegetariano')) THEN
   RAISE EXCEPTION 'Pedido inválido para beneficio' USING ERRCODE='22023';
 END IF;
 -- Serializar el mismo pedido incluso si se reintenta después de medianoche.
 PERFORM pg_advisory_xact_lock(hashtext('uki-regalos-pedido-v1:'||p_sucursal||':'||p_pedido));
 SELECT r.* INTO previo FROM public.uki_regalos_piloto_v1 r WHERE r.sucursal=p_sucursal AND r.pedido=p_pedido;
 IF FOUND THEN
   IF ROW(previo.canal,previo.productos,previo.elegible_5,previo.tiene_otro)
      IS DISTINCT FROM ROW(p_canal,p_productos,p_elegible_5,p_tiene_otro)
      OR (previo.beneficio='12-piezas' AND previo.variante IS DISTINCT FROM p_variante) THEN
     RAISE EXCEPTION 'Este pedido ya tiene una decisión con otros importes' USING ERRCODE='22023';
   END IF;
   RETURN QUERY SELECT previo.beneficio,previo.descuento,previo.dia,previo.variante;
   RETURN;
 END IF;
 -- La configuración es una instantánea por sorteo; nunca se consulta para un pedido repetido.
 PERFORM pg_advisory_xact_lock(hashtext('uki-regalos-reglas-v1:'||p_sucursal));
 SELECT * INTO reglas FROM public.uki_regalos_reglas_v1(p_sucursal);
 -- Un solo contador por sucursal y día, no uno por modalidad.
 PERFORM pg_advisory_xact_lock(hashtext('uki-regalos-cupos-v1:'||p_sucursal||':'||d::text));
 SELECT count(*) FILTER(WHERE r.beneficio='12-piezas'),
        count(*) FILTER(WHERE r.beneficio='2-korokes'),
        count(*) FILTER(WHERE r.beneficio='5-porciento'),
        count(*) FILTER(WHERE r.beneficio='koroke-sorpresa')
 INTO n12,n2,n5,n1 FROM public.uki_regalos_piloto_v1 r WHERE r.sucursal=p_sucursal AND r.dia=d
  AND NOT EXISTS (SELECT 1 FROM public.uki_carta_solicitudes_live c
   WHERE r.pedido='carta:'||c.id::text AND c.estado='rechazada'
     AND c.datos ? 'regaloPilotoAdelantoV1' AND NOT (c.datos ? 'regaloPilotoCierreV1'))
  AND NOT EXISTS (SELECT 1 FROM public.uki_sorpresa_carrito_v1 a
   WHERE a.sucursal=r.sucursal AND r.pedido='carro:'||a.id::text AND (a.pedido_id IS NOT NULL OR a.vence<=now()));
 IF NOT p_tiene_otro THEN
   IF p_productos>=reglas.min12 AND n12<reglas.cap12 THEN opciones:=array_append(opciones,'12-piezas'); END IF;
   IF p_productos>=reglas.min2 AND n2<reglas.cap2 THEN opciones:=array_append(opciones,'2-korokes'); END IF;
   IF p_elegible_5>=reglas.min5 AND n5<reglas.cap5 THEN opciones:=array_append(opciones,'5-porciento'); END IF;
   IF p_productos>=reglas.min1 AND n1<reglas.cap1 THEN opciones:=array_append(opciones,'koroke-sorpresa'); END IF;
   FOR candidato IN SELECT value FROM jsonb_array_elements(reglas.products) LOOP
    IF (candidato->>'cap')::int=0 OR p_productos<(candidato->>'min')::int OR
       NOT public.uki_regalo_producto_disponible_v1(p_sucursal,candidato->>'sku') THEN CONTINUE; END IF;
    -- Cuenta por SKU, no por una campaña editable; borrar y volver a crear no resetea el cupo.
    SELECT count(*) INTO usados FROM public.uki_regalos_piloto_v1 r
     WHERE r.sucursal=p_sucursal AND r.dia=d AND r.beneficio='producto-sorpresa'
      AND r.producto_sorpresa->>'sku'=candidato->>'sku'
      AND NOT EXISTS (SELECT 1 FROM public.uki_carta_solicitudes_live c
       WHERE r.pedido='carta:'||c.id::text AND c.estado='rechazada'
        AND c.datos ? 'regaloPilotoAdelantoV1' AND NOT (c.datos ? 'regaloPilotoCierreV1'))
      AND NOT EXISTS (SELECT 1 FROM public.uki_sorpresa_carrito_v1 a
       WHERE a.sucursal=r.sucursal AND r.pedido='carro:'||a.id::text AND (a.pedido_id IS NOT NULL OR a.vence<=now()));
    IF usados<(candidato->>'cap')::int THEN opciones:=array_append(opciones,'producto:'||(candidato->>'sku')); END IF;
   END LOOP;
   -- Una oportunidad por pedido, sin importar cuantos beneficios califican.
   -- Cualquiera de los disponibles tiene la misma oportunidad al ganar.
   -- En un cierre antiguo sin sorteo previo, solo exigir elección si las
   -- 12 piezas realmente pueden participar (mínimo, cupo y probabilidad).
   -- Antes del azar: un rechazo por falta de variante no permite redibujar.
   IF p_variante IS NULL AND reglas.chance>0 AND '12-piezas'=ANY(opciones) THEN
     RAISE EXCEPTION 'Selecciona pollo, kanicama o vegetariano para las 12 piezas' USING ERRCODE='22023';
   END IF;
   IF cardinality(opciones)>0 AND random()<reglas.chance::numeric/100 THEN
     elegido:=opciones[1+floor(random()*cardinality(opciones))::integer];
     IF left(elegido,9)='producto:' THEN
      SELECT value INTO candidato FROM jsonb_array_elements(reglas.products) WHERE value->>'sku'=substr(elegido,10);
      IF NOT FOUND THEN RAISE EXCEPTION 'Producto de regalo no reconocido'; END IF;
      producto_elegido:=jsonb_build_object('sku',candidato->>'sku','nombre',public.uki_regalo_nombre_producto_v1(candidato->>'sku'),
       'cantidad',(candidato->>'quantity')::int,'minRequired',(candidato->>'min')::int);
      elegido:='producto-sorpresa';
     END IF;
     IF elegido='12-piezas' AND p_variante IS NULL THEN
       RAISE EXCEPTION 'Elige el relleno de las 12 piezas' USING ERRCODE='22023';
     END IF;
     IF elegido='5-porciento' THEN monto:=round(p_elegible_5::numeric*reglas.discount/100); END IF;
   END IF;
 END IF;
 INSERT INTO public.uki_regalos_piloto_v1(sucursal,pedido,dia,canal,productos,elegible_5,tiene_otro,beneficio,descuento,variante,producto_sorpresa)
 VALUES(p_sucursal,p_pedido,d,p_canal,p_productos,p_elegible_5,p_tiene_otro,elegido,monto,CASE WHEN elegido='12-piezas' THEN p_variante END,producto_elegido);
 RETURN QUERY SELECT elegido,monto,d,CASE WHEN elegido='12-piezas' THEN p_variante END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.uki_confirmar_regalo_sucursal_v2(p_sucursal text, p_pedido text, p_canal text, p_productos integer, p_elegible_5 integer, p_tiene_otro boolean, p_variante text)
 RETURNS TABLE(beneficio text, descuento integer, dia date, variante text)
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
 d date := (clock_timestamp() AT TIME ZONE 'America/Santiago')::date;
 previo public.uki_regalos_sucursales_v2%ROWTYPE;
 elegido text := 'ninguno';
 monto integer := 0;
 n12 integer;
 n2 integer;
 n5 integer;
 n1 integer;
 opciones text[] := ARRAY[]::text[];
 reglas record;
 candidato jsonb; producto_elegido jsonb; usados integer;
BEGIN
 IF (p_sucursal IS NULL OR p_sucursal NOT IN ('arica','romo')) OR p_pedido IS NULL OR p_pedido !~ '^[a-zA-Z0-9:_-]{12,120}$'
    OR p_canal IS NULL OR p_canal NOT IN ('delivery','retiro','local')
    OR p_productos IS NULL OR p_productos NOT BETWEEN 0 AND 100000000
    OR (p_elegible_5 IS NOT NULL AND p_elegible_5 NOT BETWEEN 0 AND p_productos)
    OR p_tiene_otro IS NULL OR (p_variante IS NOT NULL AND p_variante NOT IN ('pollo','kanicama','vegetariano')) THEN
   RAISE EXCEPTION 'Pedido inválido para beneficio' USING ERRCODE='22023';
 END IF;
 -- Serializar el mismo pedido incluso si se reintenta después de medianoche.
 PERFORM pg_advisory_xact_lock(hashtext('uki-regalos-pedido-v2:'||p_sucursal||':'||p_pedido));
 SELECT r.* INTO previo FROM public.uki_regalos_sucursales_v2 r WHERE r.sucursal=p_sucursal AND r.pedido=p_pedido;
 IF FOUND THEN
   IF ROW(previo.canal,previo.productos,previo.elegible_5,previo.tiene_otro)
      IS DISTINCT FROM ROW(p_canal,p_productos,p_elegible_5,p_tiene_otro)
      OR (previo.beneficio='12-piezas' AND previo.variante IS DISTINCT FROM p_variante) THEN
     RAISE EXCEPTION 'Este pedido ya tiene una decisión con otros importes' USING ERRCODE='22023';
   END IF;
   RETURN QUERY SELECT previo.beneficio,previo.descuento,previo.dia,previo.variante;
   RETURN;
 END IF;
 -- La configuración es una instantánea por sorteo; nunca se consulta para un pedido repetido.
 PERFORM pg_advisory_xact_lock(hashtext('uki-regalos-reglas-v1:'||p_sucursal));
 SELECT * INTO reglas FROM public.uki_regalos_reglas_v1(p_sucursal);
 -- Un solo contador por sucursal y día, no uno por modalidad.
 PERFORM pg_advisory_xact_lock(hashtext('uki-regalos-cupos-v2:'||p_sucursal||':'||d::text));
 SELECT count(*) FILTER(WHERE r.beneficio='12-piezas'),
        count(*) FILTER(WHERE r.beneficio='2-korokes'),
        count(*) FILTER(WHERE r.beneficio='5-porciento'),
        count(*) FILTER(WHERE r.beneficio='koroke-sorpresa')
 INTO n12,n2,n5,n1 FROM public.uki_regalos_sucursales_v2 r WHERE r.sucursal=p_sucursal AND r.dia=d
  AND NOT EXISTS (SELECT 1 FROM public.uki_carta_solicitudes_live c
   WHERE r.pedido='carta:'||c.id::text AND c.estado='rechazada'
     AND c.datos ? 'regaloPilotoAdelantoV1' AND NOT (c.datos ? 'regaloPilotoCierreV1'))
  AND NOT EXISTS (SELECT 1 FROM public.uki_sorpresa_carrito_v1 a
   WHERE a.sucursal=r.sucursal AND r.pedido='carro:'||a.id::text AND (a.pedido_id IS NOT NULL OR a.vence<=now()));
 IF NOT p_tiene_otro THEN
   IF p_productos>=reglas.min12 AND n12<reglas.cap12 THEN opciones:=array_append(opciones,'12-piezas'); END IF;
   IF p_productos>=reglas.min2 AND n2<reglas.cap2 THEN opciones:=array_append(opciones,'2-korokes'); END IF;
   IF p_elegible_5>=reglas.min5 AND n5<reglas.cap5 THEN opciones:=array_append(opciones,'5-porciento'); END IF;
   IF p_productos>=reglas.min1 AND n1<reglas.cap1 THEN opciones:=array_append(opciones,'koroke-sorpresa'); END IF;
   FOR candidato IN SELECT value FROM jsonb_array_elements(reglas.products) LOOP
    IF (candidato->>'cap')::int=0 OR p_productos<(candidato->>'min')::int OR
       NOT public.uki_regalo_producto_disponible_v1(p_sucursal,candidato->>'sku') THEN CONTINUE; END IF;
    -- Cuenta por SKU, no por una campaña editable; borrar y volver a crear no resetea el cupo.
    SELECT count(*) INTO usados FROM public.uki_regalos_sucursales_v2 r
     WHERE r.sucursal=p_sucursal AND r.dia=d AND r.beneficio='producto-sorpresa'
      AND r.producto_sorpresa->>'sku'=candidato->>'sku'
      AND NOT EXISTS (SELECT 1 FROM public.uki_carta_solicitudes_live c
       WHERE r.pedido='carta:'||c.id::text AND c.estado='rechazada'
        AND c.datos ? 'regaloPilotoAdelantoV1' AND NOT (c.datos ? 'regaloPilotoCierreV1'))
      AND NOT EXISTS (SELECT 1 FROM public.uki_sorpresa_carrito_v1 a
       WHERE a.sucursal=r.sucursal AND r.pedido='carro:'||a.id::text AND (a.pedido_id IS NOT NULL OR a.vence<=now()));
    IF usados<(candidato->>'cap')::int THEN opciones:=array_append(opciones,'producto:'||(candidato->>'sku')); END IF;
   END LOOP;
   -- Una oportunidad por pedido, sin importar cuantos beneficios califican.
   -- Cualquiera de los disponibles tiene la misma oportunidad al ganar.
   -- En un cierre antiguo sin sorteo previo, solo exigir elección si las
   -- 12 piezas realmente pueden participar (mínimo, cupo y probabilidad).
   -- Antes del azar: un rechazo por falta de variante no permite redibujar.
   IF p_variante IS NULL AND reglas.chance>0 AND '12-piezas'=ANY(opciones) THEN
     RAISE EXCEPTION 'Selecciona pollo, kanicama o vegetariano para las 12 piezas' USING ERRCODE='22023';
   END IF;
   IF cardinality(opciones)>0 AND random()<reglas.chance::numeric/100 THEN
     elegido:=opciones[1+floor(random()*cardinality(opciones))::integer];
     IF left(elegido,9)='producto:' THEN
      SELECT value INTO candidato FROM jsonb_array_elements(reglas.products) WHERE value->>'sku'=substr(elegido,10);
      IF NOT FOUND THEN RAISE EXCEPTION 'Producto de regalo no reconocido'; END IF;
      producto_elegido:=jsonb_build_object('sku',candidato->>'sku','nombre',public.uki_regalo_nombre_producto_v1(candidato->>'sku'),
       'cantidad',(candidato->>'quantity')::int,'minRequired',(candidato->>'min')::int);
      elegido:='producto-sorpresa';
     END IF;
     IF elegido='12-piezas' AND p_variante IS NULL THEN
       RAISE EXCEPTION 'Elige el relleno de las 12 piezas' USING ERRCODE='22023';
     END IF;
     IF elegido='5-porciento' THEN monto:=round(p_elegible_5::numeric*reglas.discount/100); END IF;
   END IF;
 END IF;
 INSERT INTO public.uki_regalos_sucursales_v2(sucursal,pedido,dia,canal,productos,elegible_5,tiene_otro,beneficio,descuento,variante,producto_sorpresa)
 VALUES(p_sucursal,p_pedido,d,p_canal,p_productos,p_elegible_5,p_tiene_otro,elegido,monto,CASE WHEN elegido='12-piezas' THEN p_variante END,producto_elegido);
 RETURN QUERY SELECT elegido,monto,d,CASE WHEN elegido='12-piezas' THEN p_variante END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.uki_consultar_sorpresa_carrito_v1(p_scope text, p_token text, p_ip text, p_bruto integer, p_elegible integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 DECLARE a public.uki_sorpresa_carrito_v1%ROWTYPE; l record; premio jsonb; reglas record; minimo integer;
 BEGIN
 IF p_scope NOT IN ('serena','arica','romo') OR p_token !~ '^[a-f0-9]{64}$' OR p_ip !~ '^[a-f0-9]{64}$'
 OR p_bruto NOT BETWEEN 0 AND 3000000 OR p_elegible NOT BETWEEN 0 AND p_bruto THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('uki-azar-token:'||p_scope||':'||p_token));
 SELECT * INTO a FROM public.uki_sorpresa_carrito_v1 WHERE sucursal=p_scope AND token_hash=p_token FOR UPDATE;
 IF NOT FOUND THEN
   IF p_bruto<100 THEN RETURN NULL; END IF;
   PERFORM pg_advisory_xact_lock(hashtext('uki-azar-ip:'||p_ip));
   IF (SELECT count(*) FROM public.uki_sorpresa_carrito_v1 WHERE ip_hash=p_ip AND creado>now()-interval '10 minutes')>=15
    THEN RETURN NULL; END IF;
   -- Si un local elevó los mínimos o pausó sus regalos, no consumir el único
   -- intento en un carrito que aún no cumple ninguna condición configurada.
   PERFORM pg_advisory_xact_lock(hashtext('uki-regalos-reglas-v1:'||p_scope));
   SELECT * INTO reglas FROM public.uki_regalos_reglas_v1(p_scope);
   IF reglas.chance=0 OR NOT (
     (reglas.cap12>0 AND p_bruto>=reglas.min12) OR
     (reglas.cap2>0 AND p_bruto>=reglas.min2) OR
     (reglas.cap5>0 AND p_elegible>=reglas.min5) OR
     (reglas.cap1>0 AND p_bruto>=reglas.min1)
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(reglas.products) x
       WHERE (x->>'cap')::int>0 AND p_bruto>=(x->>'min')::int AND public.uki_regalo_producto_disponible_v1(p_scope,x->>'sku'))
   ) THEN RETURN NULL; END IF;
   INSERT INTO public.uki_sorpresa_carrito_v1(sucursal,token_hash,ip_hash) VALUES(p_scope,p_token,p_ip) RETURNING * INTO a;
   IF p_scope='serena' THEN
    SELECT * INTO l FROM public.uki_confirmar_regalo_piloto_v1(p_scope,'carro:'||a.id::text,'retiro',p_bruto,p_elegible,false,'pollo');
   ELSE
    SELECT * INTO l FROM public.uki_confirmar_regalo_sucursal_v2(p_scope,'carro:'||a.id::text,'retiro',p_bruto,p_elegible,false,'pollo');
   END IF;
   -- Confirmar adquiere el mismo bloqueo de reglas que el guardado; se mantiene hasta COMMIT.
   SELECT * INTO reglas FROM public.uki_regalos_reglas_v1(p_scope);
   minimo:=CASE l.beneficio WHEN '12-piezas' THEN reglas.min12 WHEN '2-korokes' THEN reglas.min2
    WHEN '5-porciento' THEN reglas.min5 WHEN 'koroke-sorpresa' THEN reglas.min1 ELSE NULL END;
   a.resultado:=jsonb_build_object('tipo',l.beneficio,'descuento',l.descuento,'minRequired',minimo,'rulesVersion',reglas.version,'discountRate',CASE WHEN l.beneficio='5-porciento' THEN reglas.discount END);
   IF l.beneficio='producto-sorpresa' THEN
    a.resultado:=a.resultado||jsonb_build_object('producto',public.uki_regalo_producto_confirmado_v1(p_scope,'carro:'||a.id::text));
   END IF;
   UPDATE public.uki_sorpresa_carrito_v1 SET resultado=a.resultado WHERE id=a.id;
 END IF;
 premio:=CASE WHEN a.vence<=now() OR a.pedido_id IS NOT NULL THEN '{"tipo":"ninguno","descuento":0}'::jsonb
   ELSE public.uki_premio_carro_v1(a.resultado,p_bruto,p_elegible) END;
 RETURN premio||jsonb_build_object('venceEn',a.vence,'expirado',a.vence<=now(),'utilizado',a.pedido_id IS NOT NULL);
 END $function$;

CREATE OR REPLACE FUNCTION public.uki_premio_carro_v1(r jsonb, b integer, e integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 BEGIN
  CASE r->>'tipo'
  WHEN '12-piezas' THEN IF b>=greatest(100,coalesce((r->>'minRequired')::integer,30001)) THEN RETURN jsonb_build_object('tipo','12-piezas','descuento',0); END IF;
  WHEN '2-korokes' THEN IF b>=greatest(100,coalesce((r->>'minRequired')::integer,20000)) THEN RETURN jsonb_build_object('tipo','2-korokes','descuento',0); END IF;
  WHEN '5-porciento' THEN IF e>=greatest(100,coalesce((r->>'minRequired')::integer,18001)) THEN RETURN jsonb_build_object('tipo','5-porciento','descuento',round(e::numeric*coalesce((r->>'discountRate')::integer,5)/100)::integer,'porcentaje',coalesce((r->>'discountRate')::integer,5)); END IF;
  WHEN 'koroke-sorpresa' THEN IF b>=greatest(100,coalesce((r->>'minRequired')::integer,11001)) THEN RETURN jsonb_build_object('tipo','koroke-sorpresa','descuento',0); END IF;
  WHEN 'producto-sorpresa' THEN
   IF jsonb_typeof(r->'producto')='object' AND b>=greatest(100,(r#>>'{producto,minRequired}')::int)
      AND public.uki_regalo_nombre_producto_v1(r#>>'{producto,sku}')=r#>>'{producto,nombre}'
      AND (r#>>'{producto,cantidad}')::int BETWEEN 1 AND 5
   THEN RETURN jsonb_build_object('tipo','producto-sorpresa','descuento',0,'producto',(r->'producto')-'minRequired'); END IF;
  ELSE NULL;
  END CASE;
  RETURN '{"tipo":"ninguno","descuento":0}'::jsonb;
 END $function$;

CREATE FUNCTION public.uki_regalos_pisos_ui_v1(p_scope text)
 RETURNS TABLE(minimo integer,min12 integer)
 LANGUAGE sql STABLE SET search_path TO 'pg_catalog','public'
 AS $pisos$
 SELECT COALESCE(r.ever_min,11001),COALESCE(r.ever_min12,30001)
 FROM (SELECT p_scope AS scope WHERE p_scope IN ('arica','serena','romo')) s
 LEFT JOIN public.uki_regalos_reglas_panel_v1 r ON r.scope=s.scope
 $pisos$;
 REVOKE ALL ON FUNCTION public.uki_regalos_pisos_ui_v1(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.uki_reservar_sorpresa_carta_v1(p_id uuid, p_branch text, p_key text, p_scope text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 DECLARE s public.uki_carta_solicitudes_live%ROWTYPE; e jsonb; l record; r jsonb;
   base integer; elegible integer; v text;
 BEGIN
  IF p_scope NOT IN ('serena','arica','romo') OR p_branch NOT IN ('serena','arica')
   OR p_id IS NULL OR p_key IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO s FROM public.uki_carta_solicitudes_live
   WHERE id=p_id AND branch=p_branch AND request_key=p_key FOR UPDATE;
  IF NOT FOUND OR s.estado NOT IN ('pendiente','aceptada') OR
   (CASE WHEN left(s.request_key,4)='RMO_' AND s.datos->>'marcaCarta'='romo' THEN 'romo' ELSE s.branch END)
    IS DISTINCT FROM p_scope THEN RETURN NULL; END IF;
  r:=s.datos#>'{regaloPilotoCierreV1,resultado}';
  IF r IS NOT NULL THEN RETURN r; END IF;
  IF s.datos ? 'sorteoCarritoV1' THEN RETURN public.uki_vincular_sorpresa_carrito_v1(p_id); END IF;
  r:=s.datos->'regaloPilotoAdelantoV1';
  IF r IS NOT NULL OR s.estado<>'pendiente' THEN RETURN r; END IF;
  e:=s.datos->'regaloPilotoEntradaV1';
  IF e IS NULL OR e->>'version' IS DISTINCT FROM '1' OR e->>'candidatoCierre' IS DISTINCT FROM 'true'
     OR e->>'canal' NOT IN ('delivery','retiro','local') THEN RETURN NULL; END IF;
  IF (s.datos->>'pagoPreferido' IN ('transferencia','edenred','junaeb')
      AND e->>'edenredSinTransferencia' IS DISTINCT FROM 'true')
     AND e->>'pagoDiferido' IS DISTINCT FROM 'true' THEN RETURN NULL; END IF;
  SELECT sum((x->>'total')::integer),coalesce(sum((x->>'total')::integer)
   FILTER(WHERE x->>'promocionMes'='false'),0)
   INTO base,elegible FROM jsonb_array_elements(e->'lineas') x;
  IF base<100 OR base IS DISTINCT FROM (e->>'subtotal')::integer OR base>s.total_indicado THEN RETURN NULL; END IF;
  -- Cuando todavía no hay relleno, el valor técnico no se publica ni llega a cocina.
  -- Si ganan 12 piezas se registra el relleno real al confirmar el pedido.
  v:=e->>'variante';
  IF p_scope='serena' THEN
   SELECT * INTO l FROM public.uki_confirmar_regalo_piloto_v1(p_scope,'carta:'||p_id::text,e->>'canal',
     base,elegible,(e->>'solicitaBienvenida')::boolean,coalesce(v,'pollo'));
  ELSE
   SELECT * INTO l FROM public.uki_confirmar_regalo_sucursal_v2(p_scope,'carta:'||p_id::text,e->>'canal',
     base,elegible,(e->>'solicitaBienvenida')::boolean,coalesce(v,'pollo'));
  END IF;
  r:=jsonb_build_object('tipo',l.beneficio,'descuento',l.descuento,'variante',
       CASE WHEN l.beneficio='12-piezas' THEN v END);
  IF l.beneficio='producto-sorpresa' THEN
   r:=r||jsonb_build_object('producto',public.uki_regalo_producto_confirmado_v1(p_scope,'carta:'||p_id::text)-'minRequired');
  END IF;
  UPDATE public.uki_carta_solicitudes_live SET datos=jsonb_set(datos,'{regaloPilotoAdelantoV1}',r) WHERE id=p_id;
  RETURN r;
 END;
 $function$;
CREATE OR REPLACE FUNCTION public.uki_preparar_regalo_caja_carta_v1(p_id uuid, p_hash text, p_canal text, p_subtotal integer, p_envio integer, p_variante text, p_compatible boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
 s public.uki_carta_solicitudes_live%ROWTYPE;
 e jsonb;
 c jsonb;
 a jsonb;
 comprobante text;
 l record;
 base integer;
 elegible integer;
 opcion text;
 resultado jsonb;
BEGIN
 SELECT * INTO s FROM public.uki_carta_solicitudes_live
 WHERE id=p_id AND branch='serena' AND estado='pendiente' AND reserva_token_hash=p_hash
   AND reserva_hasta>now() AND left(request_key,4)<>'RMO_' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva de carta no vigente' USING ERRCODE='22023'; END IF;
 e := s.datos->'regaloPilotoEntradaV1';
 IF e IS NULL OR e->>'version' IS DISTINCT FROM '1' OR e->>'candidatoCierre' IS DISTINCT FROM 'true'
 THEN RETURN NULL; END IF;
 -- Garantiza que no se reajuste un monto que la carta pudo haber indicado transferir.
 IF (s.datos->>'pagoPreferido'='transferencia' OR
     (s.datos->>'pagoPreferido'='edenred' AND e->>'edenredSinTransferencia' IS DISTINCT FROM 'true'))
    AND e->>'pagoDiferido' IS DISTINCT FROM 'true'
 THEN RETURN NULL; END IF;
 IF p_canal NOT IN ('delivery','retiro','local') OR p_subtotal<1 OR p_envio<0
    OR (p_canal<>'delivery' AND p_envio<>0) THEN
   RAISE EXCEPTION 'Importes de caja no válidos' USING ERRCODE='22023';
 END IF;
 comprobante:=format('%s:%s:%s',p_canal,p_subtotal,p_envio);
 a:=s.datos->'regaloPilotoAdelantoV1';
 IF a IS NULL AND s.datos ? 'sorteoCarritoV1' THEN a:=public.uki_vincular_sorpresa_carrito_v1(p_id); END IF;
 c:=s.datos->'regaloPilotoCierreV1';
 IF c IS NOT NULL THEN
   IF p_compatible IS NOT TRUE OR c->>'comprobante' IS DISTINCT FROM comprobante THEN
     RAISE EXCEPTION 'La solicitud ya tiene otro total confirmado. Revisa la cuenta original' USING ERRCODE='22023';
   END IF;
   RETURN c->'resultado';
 END IF;
 IF p_compatible IS NOT TRUE OR e->>'canal' IS DISTINCT FROM p_canal OR (e->>'subtotal')::integer IS DISTINCT FROM p_subtotal
    OR s.total_indicado IS DISTINCT FROM p_subtotal+p_envio
 THEN
   IF a IS NOT NULL AND a->>'tipo'<>'ninguno' THEN
    RAISE EXCEPTION 'Esta solicitud tiene una sorpresa reservada. Revisa el pedido original antes de cambiarlo' USING ERRCODE='22023';
   END IF;
   RETURN NULL;
 END IF;
 SELECT sum((x->>'total')::integer), coalesce(sum((x->>'total')::integer)
  FILTER(WHERE x->>'promocionMes'='false'),0)
 INTO base,elegible FROM jsonb_array_elements(e->'lineas') x;
 IF base IS DISTINCT FROM p_subtotal THEN RETURN NULL; END IF;
 opcion:=coalesce(nullif(p_variante,''),e->>'variante',a->>'variante');
 IF a->>'preparacion' IN ('pollo-palta-panko','pollo-cebolla-panko') THEN opcion:='pollo'; END IF;
 IF a IS NOT NULL THEN
   IF a->>'tipo'='12-piezas' THEN
     IF opcion IS NULL THEN
       RAISE EXCEPTION 'Elige el relleno de las 12 piezas que ganó el cliente' USING ERRCODE='22023';
     END IF;
     UPDATE public.uki_regalos_piloto_v1 SET variante=opcion
      WHERE sucursal='serena' AND pedido='carta:'||p_id::text AND beneficio='12-piezas';
     IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró la sorpresa reservada' USING ERRCODE='22023'; END IF;
   END IF;
   resultado:=jsonb_build_object('tipo',a->>'tipo','descuento',(a->>'descuento')::integer,
     'variante',CASE WHEN a->>'tipo'='12-piezas' THEN opcion END,'preparacion',a->>'preparacion');
   IF a->>'tipo'='producto-sorpresa' THEN resultado:=resultado||jsonb_build_object('producto',a->'producto'); END IF;
 ELSE
  SELECT * INTO l FROM public.uki_confirmar_regalo_piloto_v1('serena','carta:'||p_id::text,p_canal,
    base,elegible,(e->>'solicitaBienvenida')::boolean,opcion);
  resultado:=jsonb_build_object('tipo',l.beneficio,'descuento',l.descuento,'variante',l.variante);
   IF l.beneficio='producto-sorpresa' THEN resultado:=resultado||jsonb_build_object('producto',public.uki_regalo_producto_confirmado_v1('serena','carta:'||p_id::text)-'minRequired'); END IF;
 END IF;
 UPDATE public.uki_carta_solicitudes_live SET datos=jsonb_set(datos,'{regaloPilotoCierreV1}',
  jsonb_build_object('comprobante',comprobante,'resultado',resultado))
 WHERE id=p_id;
 RETURN resultado;
END;
$function$;
CREATE OR REPLACE FUNCTION public.uki_preparar_regalo_caja_carta_v2(p_branch text, p_id uuid, p_hash text, p_canal text, p_subtotal integer, p_envio integer, p_variante text, p_compatible boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
 s public.uki_carta_solicitudes_live%ROWTYPE;
 alcance text;
 e jsonb;
 c jsonb;
 a jsonb;
 comprobante text;
 l record;
 base integer;
 elegible integer;
 opcion text;
 resultado jsonb;
BEGIN
 SELECT * INTO s FROM public.uki_carta_solicitudes_live
 WHERE id=p_id AND branch=p_branch AND estado='pendiente' AND reserva_token_hash=p_hash AND reserva_hasta>now()
   AND ((branch='arica' AND left(request_key,4)<>'RMO_') OR (branch='serena' AND left(request_key,4)='RMO_' AND datos->>'marcaCarta'='romo')) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva de carta no vigente' USING ERRCODE='22023'; END IF;
 alcance:=CASE WHEN s.branch='arica' THEN 'arica' ELSE 'romo' END;
 e := s.datos->'regaloPilotoEntradaV1';
 IF e IS NULL OR e->>'version' IS DISTINCT FROM '1' OR e->>'candidatoCierre' IS DISTINCT FROM 'true'
 THEN RETURN NULL; END IF;
 -- Garantiza que no se reajuste un monto que la carta pudo haber indicado transferir.
 IF (s.datos->>'pagoPreferido'='transferencia' OR
     (s.datos->>'pagoPreferido' IN ('edenred','junaeb') AND e->>'edenredSinTransferencia' IS DISTINCT FROM 'true'))
    AND e->>'pagoDiferido' IS DISTINCT FROM 'true'
 THEN RETURN NULL; END IF;
 IF p_canal NOT IN ('delivery','retiro','local') OR p_subtotal<1 OR p_envio<0
    OR (p_canal<>'delivery' AND p_envio<>0) THEN
   RAISE EXCEPTION 'Importes de caja no válidos' USING ERRCODE='22023';
 END IF;
 comprobante:=format('%s:%s:%s',p_canal,p_subtotal,p_envio);
 a:=s.datos->'regaloPilotoAdelantoV1';
 IF a IS NULL AND s.datos ? 'sorteoCarritoV1' THEN a:=public.uki_vincular_sorpresa_carrito_v1(p_id); END IF;
 c:=s.datos->'regaloPilotoCierreV1';
 IF c IS NOT NULL THEN
   IF p_compatible IS NOT TRUE OR c->>'comprobante' IS DISTINCT FROM comprobante THEN
     RAISE EXCEPTION 'La solicitud ya tiene otro total confirmado. Revisa la cuenta original' USING ERRCODE='22023';
   END IF;
   RETURN c->'resultado';
 END IF;
 IF p_compatible IS NOT TRUE OR e->>'canal' IS DISTINCT FROM p_canal OR (e->>'subtotal')::integer IS DISTINCT FROM p_subtotal
    OR s.total_indicado IS DISTINCT FROM p_subtotal+p_envio
 THEN
   IF a IS NOT NULL AND a->>'tipo'<>'ninguno' THEN
    RAISE EXCEPTION 'Esta solicitud tiene una sorpresa reservada. Revisa el pedido original antes de cambiarlo' USING ERRCODE='22023';
   END IF;
   RETURN NULL;
 END IF;
 SELECT sum((x->>'total')::integer), coalesce(sum((x->>'total')::integer)
  FILTER(WHERE x->>'promocionMes'='false'),0)
 INTO base,elegible FROM jsonb_array_elements(e->'lineas') x;
 IF base IS DISTINCT FROM p_subtotal THEN RETURN NULL; END IF;
 opcion:=coalesce(nullif(p_variante,''),e->>'variante',a->>'variante');
 IF a->>'preparacion' IN ('pollo-palta-panko','pollo-cebolla-panko') THEN opcion:='pollo'; END IF;
 IF a IS NOT NULL THEN
   IF a->>'tipo'='12-piezas' THEN
     IF opcion IS NULL THEN
       RAISE EXCEPTION 'Elige el relleno de las 12 piezas que ganó el cliente' USING ERRCODE='22023';
     END IF;
     UPDATE public.uki_regalos_sucursales_v2 SET variante=opcion
      WHERE sucursal=alcance AND pedido='carta:'||p_id::text AND beneficio='12-piezas';
     IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró la sorpresa reservada' USING ERRCODE='22023'; END IF;
   END IF;
   resultado:=jsonb_build_object('tipo',a->>'tipo','descuento',(a->>'descuento')::integer,
     'variante',CASE WHEN a->>'tipo'='12-piezas' THEN opcion END,'preparacion',a->>'preparacion');
   IF a->>'tipo'='producto-sorpresa' THEN resultado:=resultado||jsonb_build_object('producto',a->'producto'); END IF;
 ELSE
  SELECT * INTO l FROM public.uki_confirmar_regalo_sucursal_v2(alcance,'carta:'||p_id::text,p_canal,
    base,elegible,(e->>'solicitaBienvenida')::boolean,opcion);
  resultado:=jsonb_build_object('tipo',l.beneficio,'descuento',l.descuento,'variante',l.variante);
   IF l.beneficio='producto-sorpresa' THEN resultado:=resultado||jsonb_build_object('producto',public.uki_regalo_producto_confirmado_v1(alcance,'carta:'||p_id::text)-'minRequired'); END IF;
 END IF;
 UPDATE public.uki_carta_solicitudes_live SET datos=jsonb_set(datos,'{regaloPilotoCierreV1}',
  jsonb_build_object('comprobante',comprobante,'resultado',resultado))
 WHERE id=p_id;
 RETURN resultado;
END;
$function$;

-- Contexto transaccional de disponibilidad Romo. No se escribe un espejo de stock.
-- Los llamadores originales siguen aceptados, pero no asignan otros productos Romo.
CREATE FUNCTION public.uki_regalos_romostock_context_v1(p_skus text[]) RETURNS void
LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $ctx$
BEGIN
 IF p_skus IS NULL OR COALESCE(array_ndims(p_skus),1)<>1 OR cardinality(p_skus)>6 OR (SELECT count(DISTINCT x.sku) FROM unnest(p_skus) AS x(sku))<>cardinality(p_skus) OR EXISTS(SELECT 1 FROM unnest(p_skus) AS x(sku) WHERE public.uki_regalo_nombre_producto_v1(x.sku) IS NULL)
 THEN RAISE EXCEPTION 'Disponibilidad de regalo inválida'; END IF;
 PERFORM set_config('uki.regalos_romostock',COALESCE(array_to_string(p_skus,','),''),true);
END $ctx$;
CREATE FUNCTION public.uki_consultar_sorpresa_carrito_stock_v1(p_scope text,p_token text,p_ip text,p_bruto integer,p_elegible integer,p_skus text[]) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $stockcart$
DECLARE r jsonb;
BEGIN
 IF p_scope IS DISTINCT FROM 'romo' THEN RAISE EXCEPTION 'Local inválido'; END IF;
 PERFORM public.uki_regalos_romostock_context_v1(p_skus);
 r:=public.uki_consultar_sorpresa_carrito_v1(p_scope,p_token,p_ip,p_bruto,p_elegible);
 PERFORM set_config('uki.regalos_romostock','',true);
 RETURN r;
END $stockcart$;
CREATE FUNCTION public.uki_reservar_sorpresa_carta_stock_v1(p_id uuid,p_branch text,p_key text,p_scope text,p_skus text[]) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $stockreserve$
DECLARE r jsonb;
BEGIN
 IF p_scope IS DISTINCT FROM 'romo' OR p_branch IS DISTINCT FROM 'serena' THEN RAISE EXCEPTION 'Local inválido'; END IF;
 PERFORM public.uki_regalos_romostock_context_v1(p_skus);
 r:=public.uki_reservar_sorpresa_carta_v1(p_id,p_branch,p_key,p_scope);
 PERFORM set_config('uki.regalos_romostock','',true);
 RETURN r;
END $stockreserve$;
CREATE FUNCTION public.uki_confirmar_regalo_sucursal_stock_v2(p_scope text,p_pedido text,p_canal text,p_productos integer,p_elegible integer,p_otro boolean,p_variante text,p_skus text[])
RETURNS TABLE(beneficio text,descuento integer,dia date,variante text)
LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $stockconfirm$
BEGIN
 IF p_scope IS DISTINCT FROM 'romo' THEN RAISE EXCEPTION 'Local inválido'; END IF;
 PERFORM public.uki_regalos_romostock_context_v1(p_skus);
 RETURN QUERY SELECT * FROM public.uki_confirmar_regalo_sucursal_v2(p_scope,p_pedido,p_canal,p_productos,p_elegible,p_otro,p_variante);
 PERFORM set_config('uki.regalos_romostock','',true);
END $stockconfirm$;
CREATE FUNCTION public.uki_preparar_regalo_caja_carta_stock_v2(p_branch text,p_id uuid,p_hash text,p_canal text,p_subtotal integer,p_envio integer,p_variante text,p_compatible boolean,p_skus text[]) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $stockprepare$
DECLARE r jsonb;
BEGIN
 IF p_branch IS DISTINCT FROM 'serena' THEN RAISE EXCEPTION 'Local inválido'; END IF;
 PERFORM public.uki_regalos_romostock_context_v1(p_skus);
 r:=public.uki_preparar_regalo_caja_carta_v2(p_branch,p_id,p_hash,p_canal,p_subtotal,p_envio,p_variante,p_compatible);
 PERFORM set_config('uki.regalos_romostock','',true);
 RETURN r;
END $stockprepare$;
REVOKE ALL ON FUNCTION public.uki_regalos_romostock_context_v1(text[]),
 public.uki_consultar_sorpresa_carrito_stock_v1(text,text,text,integer,integer,text[]),
 public.uki_reservar_sorpresa_carta_stock_v1(uuid,text,text,text,text[]),
 public.uki_confirmar_regalo_sucursal_stock_v2(text,text,text,integer,integer,boolean,text,text[]),
 public.uki_preparar_regalo_caja_carta_stock_v2(text,uuid,text,text,integer,integer,text,boolean,text[]) FROM PUBLIC;
COMMIT;
