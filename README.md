# PrintPass

Impresión autoservicio con micropagos CoDi®. El cliente sube su PDF desde el celular, el sistema cuenta las páginas, genera un QR CoDi real con la API de pey y, cuando llega el webhook de pago, la orden aparece sola en la cola del mostrador con su número de turno.

- Vista cliente: `/`
- Vista mostrador: `/mostrador`

## Stack

Next.js 16 (App Router, Route Handlers) · React 19 · TypeScript · Tailwind CSS 4 · Upstash Redis · pdf-lib · qrcode.react · lucide-react · standardwebhooks.

## Flujo

1. `POST /api/orders` (multipart: `file`, `printType`, `isDemoMode`). El servidor vuelve a contar las páginas con pdf-lib y calcula el monto. No confía en el precio que manda el navegador. Después llama a `POST https://api.pey.mx/codi/qr` y guarda la orden `PENDIENTE` en Redis.
2. El cliente hace polling cada 2 s a `GET /api/orders/[id]`.
3. Pey envía `codi.qr.payment_received` a `POST /api/webhook/pey`. El servidor verifica la firma con Standard Webhooks, deduplica por `webhook-id`, busca la orden por `codiQrId`, valida el monto y la marca como `PAGADO`.
4. `/mostrador` hace polling a `GET /api/orders`, abre o imprime el PDF (`GET /api/orders/[id]/file`, disponible solo si la orden ya está pagada) y marca la orden como entregada con `PATCH /api/orders/[id]`, que la pasa a `IMPRESA`.

Precios: B/N $1.00/página, color $3.00/página. Modo Demo: $0.01 MXN fijo. Los QR expiran en 10 minutos. Las órdenes y los PDFs se borran de Redis después de 3 días.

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
