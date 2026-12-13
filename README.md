# Porvenir Caja

Punto de venta del local, para Linux Mint con lector de código de barras USB.

## Instalar (una sola vez)

1. En el computador de la caja, abre el navegador y entra a
   **https://github.com/davidriveros-coder/sistemapos/releases/latest**
2. Haz clic en el archivo que termina en **.deb**. Se guarda en la carpeta **Descargas**.
3. Abre **Descargas** y haz **doble clic** en el archivo.
4. Presiona **Instalar paquete** y escribe la contraseña del computador.
5. Abre el menú de Mint, busca **Porvenir Caja** (también está en *Oficina*) y ábrela.
6. Para tenerla en el escritorio: en el menú, clic derecho sobre *Porvenir Caja* → **Añadir al escritorio**.

La primera vez necesitas internet para entrar con tu correo y contraseña.
Después la caja abre aunque no haya internet.

## Actualizar

1. Cierra Porvenir Caja.
2. Entra a la misma dirección y descarga el archivo **.deb** nuevo.
3. Doble clic → **Instalar** (o *Actualizar / Reinstalar paquete*).

No pierdes nada: los productos, las ventas y las ventas pendientes se conservan.
No hace falta desinstalar antes.

## Probar el lector

Abre el **Editor de textos** y escanea un producto. Debe aparecer el número y el
cursor debe bajar a la línea siguiente. Si no baja, en el manual del lector busca
el código para **agregar Enter** al final y escanéalo.

## Uso diario

| Tecla | Qué hace |
|---|---|
| F1 | Vender |
| F2 | Productos: registrar, mercadería que llega, corregir stock |
| F3 | Reportes: cierre de caja, ganancia, anular, poco stock |
| F4 | Calculadora de precios de sacos |
| F11 | Pantalla completa |

**Vender:** escanea cada producto y presiona **Enter** (con el campo vacío) o **F9**
para cobrar. Elige 1 Efectivo, 2 Débito, 3 Crédito o 4 Transferencia.
En efectivo escribe con cuánto paga y la caja muestra el vuelto.

- **12\*** y Enter: pone 12 unidades en la línea elegida.
- **+** y **−**: suma o resta. **Supr**: quita la línea. **↑ ↓**: elige la línea.
- Productos por peso: escribe los **gramos** (350 = 0,35 kg).

**Registrar:** presiona F2 y escanea. Si el producto existe, escribe cuántos
llegaron. Si no existe, se abre la ficha para crearlo. **F6** crea un producto sin
código. Solo aparece en la tienda web si marcas **Mostrar en la tienda web**.

## Sin internet

Puedes seguir vendiendo. Arriba se ve cuántas ventas están **pendientes de enviar**;
se envían solas al volver internet, sin duplicarse. Registrar productos, ver
reportes y anular ventas sí necesitan internet.

No presiones **Salir** si no hay internet: no podrías volver a entrar.

## Si algo falla

- **"Falta aplicar la actualización de la base de datos":** falta ejecutar el
  archivo SQL en Supabase.
- **"Esta cuenta no tiene permiso":** el correo no está en la lista de administradores.
- **"No se pudo enviar la venta":** la venta sigue guardada. Anota el mensaje y pide ayuda.
- **"Revisar: Stock negativo":** se vendió más de lo anotado. Corrígelo con un conteo.

---

Para quien mantenga el programa: el instalador se crea solo (pestaña *Actions*)
con cada cambio en `main`. Para publicar una versión nueva, sube el número
`version` en `package.json`.
