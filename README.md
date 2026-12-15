# PrintPass

Impresión autoservicio con micropagos CoDi®. El cliente sube su PDF, el sistema cuenta las páginas y genera un cobro CoDi real con la API de pey. Cuando llega el webhook de pago, la orden aparece sola en la cola del mostrador con su número de turno.

- Vista cliente: `/`
- Vista mostrador: `/mostrador`

## Dos formas de pagar

| Método | Cómo paga el cliente | Cuándo conviene |
| --- | --- | --- |
| **Cobro a mi celular** (`POST /codi/pn`) | Escribe su número y le llega el cobro a la app de su banco. Autoriza sin escanear nada. | Cuando sube el PDF desde su propio celular, por ejemplo en una papelería pequeña sin pantalla para el cliente. En celulares es la opción preseleccionada. |
| **Código QR** (`POST /codi/qr`) | Escanea el QR con la app de su banco. | Cuando el cobro se muestra en otra pantalla: una computadora, una tablet en el mostrador o un kiosco. En computadora es la opción preseleccionada. |

Mientras la orden no esté pagada, el cliente puede cambiar de método, mandar el cobro a otro número o renovar un cobro vencido sin volver a subir el PDF. El turno se conserva.

## Stack

Next.js 16 (App Router, Route Handlers) · React 19 · TypeScript · Tailwind CSS 4 · Upstash Redis · pdf-lib · qrcode.react · lucide-react · standardwebhooks.

## Flujo

1. `POST /api/orders` (multipart: `file`, `printType`, `isDemoMode`, `method` = `qr` o `push`, y `phone` si es `push`). El servidor vuelve a contar las páginas con pdf-lib y calcula el monto. No confía en el precio que manda el navegador. Después llama a `POST https://api.pey.mx/codi/qr` o `/codi/pn` y guarda la orden `PENDIENTE` en Redis.
2. El cliente hace polling cada 2 s a `GET /api/orders/[id]`. Si quiere otro método, `POST /api/orders/[id]/cobro` genera un cobro nuevo para la misma orden.
3. Pey envía `codi.qr.payment_received` o `codi.pn.payment_received` a `POST /api/webhook/pey`. El servidor verifica la firma con Standard Webhooks y deduplica por `webhook-id`. Busca la orden por `codiQrId` (QR) o por el `transactionId` que devolvió Pey al enviar la notificación, con `numRef` como respaldo. Valida el monto y la marca como `PAGADO`.
4. `/mostrador` hace polling a `GET /api/orders`, abre o imprime el PDF (`GET /api/orders/[id]/file`, disponible solo si la orden ya está pagada) y marca la orden como entregada con `PATCH /api/orders/[id]`, que la pasa a `IMPRESA`.

Precios: B/N $1.00/página, color $3.00/página. Modo Demo: $0.01 MXN fijo. Los cobros expiran en 10 minutos. Las órdenes y los PDFs se borran de Redis después de 3 días.

Del celular solo se guardan los últimos 4 dígitos. Cada número puede recibir como máximo 4 cobros cada 15 minutos, para que el formulario público no sirva para mandar cobros repetidos a números ajenos.

## Configuración

Copia `.env.example` a `.env.local` y llena:

| Variable | Descripción |
| --- | --- |
| `PEY_API_KEY` | API key de pey (portal.pey.mx → Desarrollador) |
| `PEY_API_URL` | `https://api.pey.mx` |
| `PEY_WEBHOOK_SECRET` | Secreto `whsec_…` que te da el portal al crear el webhook |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | También se aceptan `KV_REST_API_URL` / `KV_REST_API_TOKEN` |

Sin credenciales de Redis la app usa memoria local, y esto solo funciona en desarrollo. En Vercel la app falla si faltan. En producción el webhook rechaza las peticiones si falta `PEY_WEBHOOK_SECRET`.

```bash
npm install
npm run dev
```

## Despliegue en Vercel

1. Importa el repo en Vercel.
2. En **Storage**, crea una base Upstash Redis y conéctala al proyecto. Esto inyecta las variables de Redis.
3. Agrega `PEY_API_KEY`, `PEY_API_URL` y `PEY_WEBHOOK_SECRET` en Settings → Environment Variables, y vuelve a desplegar.
4. En portal.pey.mx → Desarrollador → engrane de la API key, registra el webhook `https://<tu-dominio>.vercel.app/api/webhook/pey`. Copia el secreto en `PEY_WEBHOOK_SECRET` y vuelve a desplegar.
5. Prueba con el Modo Demo encendido: sube un PDF, paga $0.01 desde tu app bancaria y confirma que el cliente y el mostrador cambian solos. Si no cambian, revisa los "Webhook Logs" en el portal.

## Componentes de terceros

El código de la aplicación es nuevo y se escribió para el hackatón. Se generó a partir de `create-next-app`. Usa las librerías open source listadas en el Stack y el API de pey.
