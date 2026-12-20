# Control obligatorio de estabilidad (Uki / Romo)
Este control es parte del build y no modifica pedidos, catálogo administrado, fotos, caja ni inventario.
La referencia fue tomada de la versión publicada y confirmada el 19-12-2026 (Chile). Los hashes de Git detectan desapariciones, sobrescrituras o regresiones accidentales en archivos críticos. Los datos administrados desde los paneles permanecen fuera del manifiesto: no restaurar ni reemplazar catálogos o fotos por un despliegue.
## Antes de actualizar
1. Partir del commit que realmente sirve producción; conservar el despliegue anterior. Revisar diferencias de los tres locales y ambos paneles.
2. Si se toca un archivo protegido, revisar su diff funcional, ejecutar las pruebas específicas y actualizar exclusivamente las huellas de los archivos **intencionalmente aprobados** en `scripts/guardia-publicacion.json`. No regenerar todo el manifiesto ni excluir archivos/pruebas para obtener un build verde.
3. Ejecutar `node scripts/guardia-publicacion.cjs`. Una ausencia, cambio sin revisar o prueba fallida debe detener el build. Nunca ejecutar pruebas contra datos de producción.
4. Comprobar en una versión candidata el envío único, persistencia/recepción, marca y sucursal, seguimiento y cambio de estados (3 cartas), total y medios de pago, reintento sin duplicados, delivery, timbre e impresión, caja/cierre, inventario y administración de promociones/fotos en ambos paneles. Usar prueba aislada; no cobrar, imprimir ni preparar un pedido real para validar.
5. Comparar el inventario de promociones y referencias de imágenes vigentes de cada local con la versión anterior; confirmar su lectura y administración sin reemplazar datos. Los conteos pueden cambiar por decisión del administrador y no son constantes.
6. Promover únicamente el candidato probado y autorizado, nunca una rama antigua. Verificar las tres cartas y los dos paneles publicados; consultar errores y conservar la versión anterior para una recuperación dirigida si es necesario.
## Límites
El build no puede probar por sí solo toda la operación en vivo ni impedir que un administrador privilegiado elimine el control. No confundir una prueba local o una compilación verde con una recepción real confirmada. Si cualquier comprobación previa falla, no publicar.
