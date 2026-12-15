# Especificación Maestra del Proyecto: PrintPass
**Impresión Autoservicio con Micropagos CoDi (API de Pey)**  
**Evento:** Hackatón México 2026 (Pey, AI Builders México y SpaceXAI)  
**Fecha límite de entrega:** Hoy, 15 de diciembre de 2026 a las 23:59 (hora CDMX)  
**Modalidad:** Participación individual (1 integrante)

---

## 1. Contexto del Hackatón y Requisitos Obligatorios

### 1.1 Reglas Técnicas Clave
* **Integración real con la API de Pey (CoDi):** La aplicación debe generar al menos un **Mensaje de Cobro CoDi** (código QR) real mediante la API de Pey y **reaccionar automáticamente a su resultado** usando webhooks de estatus. No se permiten simulaciones ni integraciones decorativas.
* **Ambiente Productivo:** Debe funcionar en **ambiente productivo** usando la API Key ya vinculada a la cuenta bancaria de pruebas en producción (`PRUEBAS C` — CLABE `012180015826225713`, titular Ramón Orraca Lascurain), la cual permite realizar pagos reales de **$0.01 MXN** con activación inmediata.
* **Restricción de nombre:** El nombre del proyecto **no** debe incluir las palabras "Pey" ni "CoDi" (por eso se usa **PrintPass**).
* **Disponibilidad:** La demo pública y el video deben permanecer en línea al menos hasta el **19 de diciembre de 2026** (fecha de anuncio de resultados).

### 1.2 Entregables Obligatorios en `pey.build/portal`
1. **Nombre y descripción del proyecto (máx. 500 palabras):** Qué hace, qué problema resuelve en México y cómo aprovecha explícitamente la API de Pey.
2. **Demo Pública:** URL funcional en producción (Vercel) accesible sin invitación ni registro obligatorio.
3. **Video de demostración (máx. 3 minutos):** Enlace público (YouTube "No listado" o Loom) mostrando el flujo completo de un cobro CoDi real de $0.01 MXN (sin cortes en el momento del pago y la reacción automática del webhook).
4. **Instrucciones de prueba (máx. 1,000 palabras):** Guía paso a paso para que el jurado pruebe la app.
5. **Declaración de componentes previos o de terceros:** Indicar qué librerías/componentes externos se usaron o declarar que el código es nuevo.
6. **Lista final de integrantes:** Cuenta del participante vinculada como representante único.
7. **Opcionales recomendados:** Repositorio de código (GitHub) y presentación/sitio web.

### 1.3 Criterios de Evaluación del Jurado (Rúbrica Oficial)
* **Uso de CoDi y del API de Pey (30% — 1er criterio de desempate):** Aprovechar lo que solo CoDi hace posible: **0% de comisión, micropagos reales e inmediatez**.
* **Impacto y relevancia (25% — 2do criterio de desempate):** Resolver un problema cotidiano y masivo en México.
* **Ejecución técnica (15%):** Solidez del sistema en producción (evaluado en proporción al tamaño del equipo, favoreciendo equipos de 1 persona).
* **Experiencia y diseño (15%):** Fluidez y claridad en el momento del pago.
* **Originalidad (15%):** Propuesta fresca frente a proyectos genéricos (como puntos de venta básicos o divisores de cuentas).

---

## 2. Contexto de la Idea: PrintPass

### 2.1 El Problema Real en México
En universidades, papelerías, cafés internet y centros de copiado en México, imprimir 2 o 5 hojas suele generar filas largas y cuellos de botella: el cliente envía su archivo por WhatsApp o USB, el encargado debe abrirlo, contar las páginas, cobrar en efectivo y dar cambio de monedas.  
Las terminales bancarias tradicionales (Clip, Mercado Pago, etc.) no son viables para cobrar **$2.00 o $5.00 MXN** debido a sus comisiones (~3.5% + IVA) y a que igual requieren a una persona operando la terminal.

### 2.2 La Solución
**PrintPass** es una plataforma web de **impresión autoservicio con micropagos CoDi**.  
El cliente sube su PDF desde su celular sin crear cuenta, el sistema cuenta automáticamente las páginas, calcula el costo exacto y genera un **código QR CoDi** con 0% de comisión. En el segundo exacto en que el cliente paga desde su app bancaria, el **webhook de Pey** notifica al servidor y el documento pasa automáticamente a la **Cola de Impresión del Mostrador**, listo para imprimirse y entregarse con un número de turno único.

### 2.3 Por qué destaca en el Hackatón
* **Justificación perfecta del micropago:** Sin 0% de comisión, cobrar $1.00–$5.00 MXN por impresiones no es rentable.
* **100% funcional sin simular hardware:** El PDF es real, el conteo de páginas es real, el cobro de $0.01 MXN (en Modo Demo) es real y la cola de impresión en vivo es real.
* **Alineado a la nueva Ley de Economía Digital:** Lleva pagos electrónicos sin comisión a comercios locales cotidianos.

---

## 3. Flujo Detallado de la Aplicación

La aplicación cuenta con **dos vistas principales** accesibles desde una barra superior limpia (para facilitar pruebas en pantalla dividida durante el video y la evaluación del jurado):

### 3.1 Vista Cliente (`/`)
1. **Carga de archivo:** El usuario arrastra y suelta (o selecciona) un archivo `.pdf`.
2. **Lectura y conteo automático:** En el navegador, `pdf-lib` lee el PDF y extrae el número exacto de páginas y el nombre del archivo.
3. **Configuración de impresión:**
   * Selección de tipo: **Blanco y Negro ($1.00 MXN / página)** o **Color ($3.00 MXN / página)**.
   * **Switch "Modo Demo ($0.01 MXN)":** Interruptor visible y claramente etiquetado para pruebas reales en producción (fija el total en `$0.01 MXN` sin importar el número de páginas).
4. **Generación del cobro CoDi:**
   * El usuario hace clic en **"Pagar con CoDi"**.
   * El frontend envía `POST /api/orders` con los metadatos de la orden (nombre del archivo, páginas, tipo de impresión, monto total y el archivo en base64 o URL temporal si es ligero).
   * El backend llama a la API de Pey para generar el Mensaje de Cobro CoDi, guarda la orden en Redis con estado `PENDIENTE` y devuelve el `orderId`, el número de turno (ej. `#A-104`) y los datos del QR.
5. **Espera y confirmación en tiempo real:**
   * Se muestra el **código QR CoDi** en pantalla junto con el monto exacto y un indicador de estado *"Esperando pago..."*.
   * El frontend realiza *polling* cada **2 segundos** a `GET /api/orders/[id]`.
6. **Reacción automática al pago:**
   * El cliente escanea el QR desde su app bancaria y autoriza el pago.
   * Pey dispara una petición `POST` a `/api/webhook/pey`.
   * El backend actualiza el estado de la orden en Redis a `PAGADO`.
   * En el siguiente ciclo de *polling* (máx. 2 segundos), la pantalla del cliente cambia automáticamente (sin recargar) a una tarjeta de confirmación verde con su **número de turno**, comprobante de pago y mensaje: *"¡Pago confirmado! Tu archivo ya está en la cola de impresión."*

### 3.2 Vista Mostrador / Cola de Impresión (`/mostrador`)
1. **Monitor en vivo:** Realiza *polling* cada **2 segundos** a `GET /api/orders` para mostrar todas las órdenes en tiempo real.
2. **Secciones claras:**
   * **Listas para imprimir (`PAGADO`):** Resaltadas en verde en la parte superior. Muestran número de turno, nombre del archivo, cantidad de páginas, tipo (B/N o Color) y hora de pago.
   * **Pendientes de pago (`PENDIENTE`):** Sección secundaria o colapsable para transparencia operativa.
   * **Entregadas (`IMPRESA`):** Historial de órdenes completadas.
3. **Acciones del mostrador:**
   * Botón **"Imprimir / Ver PDF"**: Abre el documento o dispara `window.print()` para demostrar el flujo real.
   * Botón **"Marcar como entregada"**: Envía `PATCH /api/orders/[id]` para cambiar el estado a `IMPRESA`.

---

## 4. Arquitectura Técnica

Se utiliza una arquitectura **Serverless Full-Stack** optimizada para desplegar en minutos en **Vercel**, evitando problemas de servidores dormidos (*cold starts* largos) o configuración manual de WebSockets y certificados SSL.

```text
[ Navegador Cliente (/) ] ──(1) POST /api/orders──▶ [ Next.js API Routes (Vercel) ]
         │                                                     │          │
         │ (4) Polling c/2s                           (2) Crea QR CoDi    (3) Guarda orden
         │ GET /api/orders/[id]                                ▼          ▼
         │                                            [ API de Pey ]  [ Upstash Redis ]
         │                                                     │          ▲
         │                                            (5) Usuario paga    │
         │                                            (6) Webhook POST    │ (7) Actualiza
         │                                            /api/webhook/pey ───┘ estado a PAGADO
         ▼
[ Pantalla Cliente se desbloquea ]     [ Vista Mostrador (/mostrador) hace polling c/2s y muestra orden PAGADA ]
```

### 4.1 Endpoints del Backend (Next.js App Router)
| Método | Ruta | Función |
| :--- | :--- | :--- |
| `POST` | `/api/orders` | Crea la orden (`PENDIENTE`) en Upstash Redis, llama a la API de Pey para generar el cobro CoDi y devuelve el QR + `orderId`. |
| `GET` | `/api/orders` | Devuelve la lista de órdenes ordenadas por fecha (más recientes primero) para la vista `/mostrador`. |
| `GET` | `/api/orders/[id]` | Devuelve el estado actual de una orden específica para el *polling* de la vista cliente. |
| `PATCH` | `/api/orders/[id]` | Actualiza el estado de una orden de `PAGADO` a `IMPRESA` desde el mostrador. |
| `POST` | `/api/webhook/pey` | Recibe la notificación oficial de Pey, identifica el cobro correspondiente y actualiza el estado de la orden en Redis a `PAGADO`. Responde `200 OK` de inmediato. |

### 4.2 Modelo de Datos en Upstash Redis
Cada orden se almacena como objeto JSON (por ejemplo bajo la clave `order:{id}` y su ID registrado en una lista o conjunto `orders:list`):
```json
{
  "id": "ord_1765824000",
  "turno": "A-104",
  "fileName": "tarea_calculo.pdf",
  "pageCount": 4,
  "printType": "bw",
  "isDemoMode": true,
  "amount": 0.01,
  "status": "PENDIENTE",
  "peyPaymentId": "pey_cobro_xyz",
  "qrData": "...",
  "createdAt": "2026-12-15T19:30:00.000Z",
  "paidAt": null
}
```

### 4.3 Variables de Entorno (`.env.local` y Vercel)
* `PEY_API_KEY`: Clave secreta de la API Key `PRUEBA` vinculada a `PRUEBAS C`.
* `PEY_API_URL`: URL base del API de Pey en producción (según `docs.pey.mx`).
* `UPSTASH_REDIS_REST_URL`: URL REST inyectada por Vercel Storage / Upstash.
* `UPSTASH_REDIS_REST_TOKEN`: Token REST inyectado por Vercel Storage / Upstash.

---

## 5. Stack Tecnológico (Lenguajes y Librerías)

### Frontend
* **Lenguaje:** TypeScript (`.ts`, `.tsx`).
* **Framework:** Next.js (App Router) + React.
* **Estilos:** Tailwind CSS.
* **Iconografía:** `lucide-react`.
* **Lectura de PDFs:** `pdf-lib` (para contar páginas directamente en el navegador sin saturar el servidor).
* **Renderizado de QR:** `qrcode.react` (o etiqueta `<img>` si Pey devuelve la imagen QR en base64/URL).

### Backend & Infraestructura
* **Lenguaje:** TypeScript (Next.js Route Handlers en `/app/api/...`).
* **Base de Datos / Estado en vivo:** Upstash Redis (`@upstash/redis`) — ideal para entorno *serverless* con latencia mínima.
* **Hosting y HTTPS automático:** Vercel (despliegue continuo desde GitHub).
* **Pasarela de pagos:** API de Pey (CoDi en producción + Webhooks).

---

## 6. Lineamientos de Diseño (UI / UX)

* **Idioma y tono:** 100% en español de México, directo, claro y amigable (sin jerga técnica en la vista del cliente).
* **Estética:** Minimalista, moderna y limpia (estilo SaaS/Fintech actual). Fondo neutro (`bg-slate-50`), tarjetas blancas con bordes sutiles (`border-slate-200`, `rounded-2xl`, sombras suaves).
* **Paleta de estados (semántica):**
  * **Acción principal / CoDi:** Azul o índigo vibrante (`indigo-600` / `blue-600`).
  * **Pendiente de pago:** Ámbar (`amber-500` / `amber-50`) con animación sutil de pulso.
  * **Pago confirmado / Lista para imprimir:** Verde esmeralda (`emerald-600` / `emerald-50`) con ícono de palomita y transición suave.
* **Diseño responsivo y pensado para la demo:**
  * Barra de navegación superior fija con el logo **PrintPass** y dos pestañas claras: **Cliente (`/`)** y **Mostrador (`/mostrador`)** (incluyendo un badge contador de órdenes pagadas listas para imprimir).
  * La vista cliente debe lucir excelente tanto en celular como en la mitad izquierda de una pantalla dividida durante la grabación del video.
  * El switch de **"Modo Demo ($0.01 MXN)"** debe ser fácil de encontrar para que el jurado pueda probar el flujo real sin gastar más de un centavo.