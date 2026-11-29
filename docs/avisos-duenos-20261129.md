# Avisos privados de cierres e inventario

El registro comercial conserva su respuesta y su lógica. Tras recibir una constancia nueva
de cierre de Uki o Romo, o guardar un informe final de inventario de Uki, el servidor remite
solo marca, tipo de aviso y una referencia al panel de administración. En La Serena el
inventario compartido ya se registra mediante la ruta central de Uki. El envío no depende de
que el trabajador pulse «Compartir WhatsApp». El aviso nunca incluye montos ni datos de clientes.

## Preparación

- Aplicar la migración aditiva de avisos a la base privada de Mi Administración.
  Confirmar permisos de lectura, alta y baja de suscripciones y de marcas de entrega para
  el rol ya autorizado del panel. Las tablas no se exponen públicamente.
- En el proyecto Uki, configurar `AVISOS_DUENOS_PUBLIC_KEY`,
  `AVISOS_DUENOS_PRIVATE_KEY` y `AVISOS_DUENOS_EVENT_SECRET`. El secreto interno
  es un valor aleatorio hexadecimal de 64 caracteres, nunca se incluye en el cliente.
- Configurar el mismo secreto interno en Romo. La clave privada Web Push permanece solo
  en Uki. Activar `AVISOS_DUENOS_ENABLED=true` en cada proyecto al entrar en prueba operativa.
  Sin esta variable ambos productores no envían nada.
- En Uki se recomienda configurar `AVISOS_DUENOS_ALERTAR_DESDE` con el instante de activación ISO/UTC. Así se ignoran los cierres históricos importados tras activar y se conservan avisos de cierres nuevos sincronizados con retraso. Si se omite, solo notifican los cierres de Uki de los últimos 30 minutos.
- Las ramas QA no despliegan automáticamente. Validar dependencias y migración de forma
  aislada antes de preparar publicación. Los envíos en preview quedan inhabilitados.
- En el iPhone, abrir Mi Administración como app desde su icono de inicio, desbloquear con
  Google y PIN, activar avisos, pedir una prueba y comprobar la pantalla bloqueada.
  Validar un recibo de cierre por marca y uno de inventario compartido.

El envío es posterior al guardado y no es parte de la transacción de caja. Usa dos intentos
de comunicación internos y una marca por dispositivo y recibo. Un fallo no bloquea ni
replica cierres. No se recuperan históricamente los avisos que nunca alcanzaron el receptor.
