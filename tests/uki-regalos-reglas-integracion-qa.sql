-- Ejecutar exclusivamente en una rama aislada, después de aplicar la migración.
-- En una sesión QA, SET application_name='uki-regalos-reglas-qa'; luego ejecutar este archivo.
-- Nunca ejecutar en producción. Todas las pruebas se revierten al final.
BEGIN;
DO $qa$
DECLARE
 cfg record; base_cfg jsonb; scope text; premio record; anterior record; cart jsonb;
 token text; ip text; key text; ver integer; fallback jsonb; sku text; product_cfg jsonb; snap jsonb; vis_previa jsonb; sku_prueba text;
BEGIN
 IF current_setting('application_name') IS DISTINCT FROM 'uki-regalos-reglas-qa' THEN
  RAISE EXCEPTION 'Prueba exclusiva de rama aislada';
 END IF;
 FOREACH scope IN ARRAY ARRAY['serena','arica','romo'] LOOP
  SELECT * INTO cfg FROM public.uki_regalos_reglas_v1(scope);
  base_cfg:=to_jsonb(cfg)-'version';
  -- Un único beneficio disponible, azar determinista 100% y mínimo más alto.
  SELECT g.version INTO ver FROM public.uki_regalos_guardar_reglas_v1(scope,cfg.version,
   base_cfg||'{"chance":100,"min1":25000,"cap1":1000,"cap12":0,"cap2":0,"cap5":0}'::jsonb,'qa-reglas') g;
  IF ver IS DISTINCT FROM cfg.version+1 THEN RAISE EXCEPTION 'No guardó %',scope; END IF;
  IF EXISTS(SELECT 1 FROM public.uki_regalos_guardar_reglas_v1(scope,cfg.version,base_cfg,'qa-reglas')) THEN
   RAISE EXCEPTION 'CAS permitió sobreescribir %',scope; END IF;
  -- Carrito aún no elegible no consume el intento.
  token:=encode(sha256(convert_to(scope||clock_timestamp()::text,'UTF8')),'hex');
  ip:=encode(sha256(convert_to('qa-ip:'||token,'UTF8')),'hex');
  cart:=public.uki_consultar_sorpresa_carrito_v1(scope,token,ip,24999,24999);
  IF cart IS NOT NULL THEN RAISE EXCEPTION 'Carrito prematuro %',scope; END IF;
  -- Se usa una prueba que presupone menos de 1000 korokes adjudicados hoy en la rama.
  cart:=public.uki_consultar_sorpresa_carrito_v1(scope,token,ip,25000,25000);
  IF cart->>'tipo' IS DISTINCT FROM 'koroke-sorpresa' THEN RAISE EXCEPTION 'No respetó mínimo inclusivo %',scope; END IF;
  key:='qa:'||token;
  IF scope='serena' THEN
   SELECT * INTO premio FROM public.uki_confirmar_regalo_piloto_v1(scope,key,'delivery',25000,25000,false,null);
  ELSE
   SELECT * INTO premio FROM public.uki_confirmar_regalo_sucursal_v2(scope,key,'delivery',25000,25000,false,null);
  END IF;
  IF premio.beneficio IS DISTINCT FROM 'koroke-sorpresa' THEN RAISE EXCEPTION 'No eligió regalo de la prueba interna %',scope; END IF;
  -- Pausar todos y subir mínimos NO invalida un premio decidido anteriormente.
  SELECT g.version INTO ver FROM public.uki_regalos_guardar_reglas_v1(scope,ver,
   base_cfg||'{"chance":0,"min1":50000,"cap1":0}'::jsonb,'qa-reglas') g;
  cart:=public.uki_consultar_sorpresa_carrito_v1(scope,token,ip,25000,25000);
  IF cart->>'tipo' IS DISTINCT FROM 'koroke-sorpresa' THEN RAISE EXCEPTION 'Regalo previo desapareció %',scope; END IF;
  IF scope='serena' THEN
   SELECT * INTO anterior FROM public.uki_confirmar_regalo_piloto_v1(scope,key,'delivery',25000,25000,false,null);
   SELECT * INTO premio FROM public.uki_confirmar_regalo_piloto_v1(scope,key||'n','retiro',50000,50000,false,'pollo');
  ELSE
   SELECT * INTO anterior FROM public.uki_confirmar_regalo_sucursal_v2(scope,key,'delivery',25000,25000,false,null);
   SELECT * INTO premio FROM public.uki_confirmar_regalo_sucursal_v2(scope,key||'n','retiro',50000,50000,false,'pollo');
  END IF;
  IF anterior.beneficio IS DISTINCT FROM 'koroke-sorpresa' OR premio.beneficio IS DISTINCT FROM 'ninguno' THEN
   RAISE EXCEPTION 'Repetición o pausa incorrecta %',scope; END IF;
  -- Activar únicamente descuento con mínimo inferior al original.
  SELECT g.version INTO ver FROM public.uki_regalos_guardar_reglas_v1(scope,ver,
   base_cfg||'{"chance":100,"discount":10,"min5":1000,"cap5":1000,"cap12":0,"cap2":0,"cap1":0}'::jsonb,'qa-reglas') g;
  token:=encode(sha256(convert_to(scope||clock_timestamp()::text,'UTF8')),'hex');
  ip:=encode(sha256(convert_to('qa-ip:'||token,'UTF8')),'hex');
  cart:=public.uki_consultar_sorpresa_carrito_v1(scope,token,ip,1200,999);
  IF cart IS NOT NULL THEN RAISE EXCEPTION 'Promos incluidas indebidamente %',scope; END IF;
  cart:=public.uki_consultar_sorpresa_carrito_v1(scope,token,ip,1200,1000);
  IF cart->>'tipo' IS DISTINCT FROM '5-porciento' OR (cart->>'descuento')::int IS DISTINCT FROM 100
     OR (cart->>'porcentaje')::int IS DISTINCT FROM 10 THEN RAISE EXCEPTION 'Tasa o piso incorrecto %',scope; END IF;
  SELECT g.version INTO ver FROM public.uki_regalos_guardar_reglas_v1(scope,ver,
   base_cfg||'{"chance":100,"discount":20,"min5":20000,"cap5":1000,"cap12":0,"cap2":0,"cap1":0}'::jsonb,'qa-reglas') g;
  cart:=public.uki_consultar_sorpresa_carrito_v1(scope,token,ip,1200,1000);
  IF (cart->>'descuento')::int IS DISTINCT FROM 100 OR (cart->>'porcentaje')::int IS DISTINCT FROM 10
     THEN RAISE EXCEPTION 'Reserva perdió condiciones de sorteo %',scope; END IF;
  IF (SELECT minimo FROM public.uki_regalos_pisos_ui_v1(scope)) IS DISTINCT FROM 1000
     THEN RAISE EXCEPTION 'Piso de reserva histórica incorrecto %',scope; END IF;

  -- Prueba de un premio adicional determinista. Simular la lista oficial sólo en esta transacción QA.
  IF scope='romo' THEN PERFORM public.uki_regalos_romostock_context_v1(ARRAY['dish:papitas']); END IF;
  SELECT k INTO sku FROM unnest(ARRAY['dish:papitas','dish:gyozas-pollo','dish:gyozas-camaron','dish:korokes-4','dish:alitas-papas','dish:pollo-furay']) k
   WHERE public.uki_regalo_producto_disponible_v1(scope,k) LIMIT 1;
  IF sku IS NULL THEN RAISE EXCEPTION 'Preparar stock de prueba para %',scope; END IF;
  product_cfg:=jsonb_build_object('sku',sku,'quantity',2,'min',1000,'cap',1000);
  IF public.uki_regalos_validar_productos_v1(jsonb_build_array(product_cfg,product_cfg)) THEN
   RAISE EXCEPTION 'Aceptó SKU duplicado'; END IF;
  SELECT g.version INTO ver FROM public.uki_regalos_guardar_reglas_v1(scope,ver,
   base_cfg||'{"chance":100,"cap12":0,"cap2":0,"cap5":0,"cap1":0}'::jsonb||jsonb_build_object('products',jsonb_build_array(product_cfg)),'qa-reglas') g;
  IF scope='romo' THEN
   PERFORM set_config('uki.regalos_romostock','',true);
   token:=encode(sha256(convert_to(scope||'agotado'||clock_timestamp()::text,'UTF8')),'hex');
   ip:=encode(sha256(convert_to('qa-ip:'||token,'UTF8')),'hex');
   IF public.uki_consultar_sorpresa_carrito_stock_v1(scope,token,ip,1000,1000,ARRAY[]::text[]) IS NOT NULL
    THEN RAISE EXCEPTION 'Romo sorteó un producto sin disponibilidad'; END IF;
   IF public.uki_regalo_producto_disponible_v1(scope,sku) THEN RAISE EXCEPTION 'Contexto de stock quedó activo'; END IF;
   PERFORM public.uki_regalos_romostock_context_v1(ARRAY[sku]);
  ELSE
   -- Solo en QA aislado: ocultar temporalmente el producto de esta sucursal.
   sku_prueba:=sku;
   SELECT to_jsonb(v) INTO vis_previa FROM public.uki_carta_visibilidad_v1 v
    WHERE v.branch=scope AND v.sku=sku_prueba;
   IF vis_previa IS NULL THEN
    INSERT INTO public.uki_carta_visibilidad_v1(branch,sku,visible,version,updated_by)
     VALUES(scope,sku_prueba,false,1,'qa-reglas');
   ELSE
    UPDATE public.uki_carta_visibilidad_v1 v SET visible=false
     WHERE v.branch=scope AND v.sku=sku_prueba;
   END IF;
   IF public.uki_regalo_producto_disponible_v1(scope,sku) THEN
    RAISE EXCEPTION 'Uki admitió regalo de producto retirado %',scope; END IF;
   token:=encode(sha256(convert_to(scope||'retirado'||clock_timestamp()::text,'UTF8')),'hex');
   ip:=encode(sha256(convert_to('qa-ip:'||token,'UTF8')),'hex');
   IF public.uki_consultar_sorpresa_carrito_v1(scope,token,ip,1000,1000) IS NOT NULL THEN
    RAISE EXCEPTION 'Uki sorteó producto retirado %',scope; END IF;
   IF vis_previa IS NULL THEN
    DELETE FROM public.uki_carta_visibilidad_v1 v WHERE v.branch=scope AND v.sku=sku_prueba;
   ELSE
    UPDATE public.uki_carta_visibilidad_v1 v SET visible=(vis_previa->>'visible')::boolean
      WHERE v.branch=scope AND v.sku=sku_prueba;
   END IF;
   IF NOT public.uki_regalo_producto_disponible_v1(scope,sku) THEN
    RAISE EXCEPTION 'No se recuperó disponibilidad al restaurar visibilidad %',scope; END IF;
  END IF;
  token:=encode(sha256(convert_to(scope||clock_timestamp()::text,'UTF8')),'hex');
  ip:=encode(sha256(convert_to('qa-ip:'||token,'UTF8')),'hex');
  IF public.uki_consultar_sorpresa_carrito_v1(scope,token,ip,999,999) IS NOT NULL THEN RAISE EXCEPTION 'Nuevo premio prematuro'; END IF;
  cart:=public.uki_consultar_sorpresa_carrito_v1(scope,token,ip,1000,1000);
  IF cart->>'tipo' IS DISTINCT FROM 'producto-sorpresa' OR (cart#>>'{producto,cantidad}')::int IS DISTINCT FROM 2 OR
   cart#>>'{producto,sku}' IS DISTINCT FROM sku OR (cart->>'descuento')::int IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'Premio de producto incorrecto %',scope; END IF;
  key:='qa:'||token;
  IF scope='serena' THEN
   SELECT * INTO premio FROM public.uki_confirmar_regalo_piloto_v1(scope,key,'delivery',1000,1000,false,null);
  ELSE
   SELECT * INTO premio FROM public.uki_confirmar_regalo_sucursal_v2(scope,key,'delivery',1000,1000,false,null);
  END IF;
  snap:=public.uki_regalo_producto_confirmado_v1(scope,key);
  IF premio.beneficio IS DISTINCT FROM 'producto-sorpresa' OR (snap->>'cantidad')::int IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Premio interno incorrecto %',scope; END IF;
  -- Quitar la regla conserva el premio previo tanto en el carrito como en el pedido.
  SELECT g.version INTO ver FROM public.uki_regalos_guardar_reglas_v1(scope,ver,
   base_cfg||'{"chance":0,"products":[]}'::jsonb,'qa-reglas') g;
  cart:=public.uki_consultar_sorpresa_carrito_v1(scope,token,ip,1000,1000);
  IF (cart#>>'{producto,cantidad}')::int IS DISTINCT FROM 2 OR public.uki_regalo_producto_confirmado_v1(scope,key) IS DISTINCT FROM snap THEN
   RAISE EXCEPTION 'Premio previo cambió %',scope; END IF;
  IF scope='romo' THEN PERFORM set_config('uki.regalos_romostock','',true); END IF;
 END LOOP;
 -- Un carrito anterior a la migración conserva el criterio histórico.
 fallback:=public.uki_premio_carro_v1('{"tipo":"5-porciento","descuento":0}'::jsonb,20000,18001);
 IF fallback->>'tipo' IS DISTINCT FROM '5-porciento' OR (fallback->>'descuento')::int IS DISTINCT FROM 900 THEN
  RAISE EXCEPTION 'Compatibilidad de carrito anterior rota'; END IF;
END
$qa$;
ROLLBACK;
