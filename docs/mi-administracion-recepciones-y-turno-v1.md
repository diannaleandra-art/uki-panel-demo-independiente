# Recepciones y caja del turno en Mi Administración

Preparado en dos ramas de trabajo. No se desplegó, no se aplicaron migraciones ni se accedió a registros reales para las pruebas.

## Qué se incorpora

- **Finanzas → Mercadería recibida.** Buscar por bodega y fechas, abrir el folio y tocar **Ver compra y pago**. Si la factura ya está en Finanzas, se ofrecen coincidencias exactas de folio dentro del alcance de la bodega. El dueño verifica el proveedor y confirma el vínculo. Se muestra el estado de la compra original y las cantidades recibidas y pendientes ya guardadas por el equipo. No se replica la compra, no se registra pago y no se escribe en inventario. Quitar el vínculo solo elimina la asociación.
- **Hoy.** Regimiento Arica, Uki La Serena y Romo La Serena tienen cifras por caja. La bodega compartida se presenta una sola vez y no suma cajas. **En curso** cuenta pedidos del turno guardados y no entregados ni cancelados. **Por cobrar** usa el contador de pedidos pendientes del panel. **Cobrado** usa el importe registrado en el turno, no el saldo bancario ni el cierre. No cuenta solicitudes de carta sin aceptar. Se distingue un cero confirmado de un local sin datos y se indica la fecha operativa y hora del último registro.
- El panel operativo envía solo un resumen numérico después de confirmar el respaldo, mediante el acceso Google existente. No envía folios de pedidos, nombres, teléfonos ni desglose de medios. El servidor solo acepta una revisión superior a la última de ese mismo local y no toca la caja ni el cierre. Mi Administración consulta al abrir Hoy y hasta cada 30 segundos mientras está visible.
- Se conserva la retirada de la asignación de responsables que no se solicitó. No se alteran Finanzas, el historial de cierres ni los avisos existentes por esta integración.

## Verificación y publicación separada

1. Las pruebas normales de Mi Administración/Uki y Romo pasan. Se probaron las dos migraciones con PostgreSQL aislado y datos de ejemplo. La suite histórica de publicación de Romo tiene los mismos 11 fallos en el punto de partida y en la rama modificada. Comparar la línea base de la rama de producción antes de publicar.
2. Una vez autorizada la publicación, revisar las ramas activas. La de Romo lleva únicamente el emisor, el puente confirmado y la prueba correspondiente. No mezclar su rama completa con la de Uki.
3. Las migraciones `sql/fin-compra-recepcion-v1.sql` y `sql/fin-resumen-turno-duenos-v1.sql` pertenecen a la base privada de Finanzas, no a la de inventario. El resumen se habilita solo en el servicio de Finanzas con `UKI_RESUMEN_TURNO_DUENOS_ENABLED=true`, de forma independiente al control de consumo. Mientras siga desactivado, la sección informa que aún no hay resumen habilitado. El vínculo no agrega ningún permiso a trabajadores.
4. En la verificación posterior, comparar una recepción ya registrada con su factura y el estado de pago. Luego abrir los paneles autenticados y comparar los tres resúmenes con su caja del turno. Revisar que la fecha anterior esté identificada y que un local sin señal no figure con $0. Probar en el celular sin registrar pedidos ni pagos ficticios en producción.
