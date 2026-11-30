# Organización de Mi Administración

- **Ventas.** La navegación principal abre Ventas y cierres. El filtro común controla el período y el local del cuadro diario y de los cierres. Hay un acceso al saldo de efectivo acumulado de cada caja, que no depende del período de ventas. Estadísticas conserva su ruta desde Ventas.
- **Informes.** Hay una vista previa antes de compartir o exportar. Muestra el período, local, ventas, gastos, pendientes de todas las fechas y resultado preliminar. No cambia la cobertura del archivo: cierres automáticos Uki y movimientos de Finanzas. Los cierres automáticos Romo se siguen consultando dentro de Ventas.
- **Hoy.** El resumen de pedidos y cobros se conserva. Los gastos, entradas y traspasos de efectivo son del libro de efectivo acumulado. Los traspasos muestran por separado lo que entró y salió. Mercadería usa la bitácora de inventario y muestra una sola bodega La Serena cuando está configurada como compartida. El encabezado distingue un saldo actual de los movimientos de hoy (hora Chile).
- **Finanzas.** El mismo selector permite elegir una sucursal o «General · sin sucursal». General se guarda con la sucursal nula, bajo el negocio y la razón social elegidos.
- **Operación locales.** Contiene recetas y costos, el inventario y los accesos de mercadería. No se altera ninguna receta.

La nueva consulta de actividad requiere la sesión privada de dueños. Reutiliza los registros de la base de inventario de Uki y la lectura del libro de caja oficial de Romo, manteniendo su control de rol. No cambia balances, no altera escrituras y no requiere migraciones. Una consulta indisponible o incompleta no se presenta como un cero confirmado. Verificar los tres permisos de caja después de publicar, sin crear pedidos ni pagos de prueba.

Preparado localmente sin publicar. Comprobación con la suite de Node y consultas PostgreSQL sobre datos ficticios.
