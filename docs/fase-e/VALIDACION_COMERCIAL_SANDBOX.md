# eat4fun — Validación comercial en sandbox (fase E3)

Fecha: 13/12/2026. **No se hizo ningún cobro real ni se tocó Mercado Pago.** `salesEnabled` sigue en `false`. Todo lo
de abajo usa un Mercado Pago **simulado** en las pruebas automáticas (sin red). La prueba con el sandbox real de Mercado
Pago necesita credenciales de prueba en staging y autorización.

## 1. Candados de cobro

| Regla | Implementación | Prueba |
|---|---|---|
| Tener un token de Mercado Pago no basta para cobrar | `checkoutAllowed`: hace falta `salesEnabled` o `MP_SANDBOX=1` | `mercadopago.test` «sin salesEnabled ni MP_SANDBOX=1…» |
| **`MP_SANDBOX=1` nunca cobra con credenciales reales** mientras `salesEnabled=false` | `checkoutPermitted`: solo acepta tokens `TEST-…` o una cuenta que Mercado Pago marque como `test_user` (consulta `/users/me`, guardada 1 hora por huella del token). Ante error, sin red o respuesta rara: **bloquea** y deja un registro `[pagos]` | `mercadopago.test` «MP_SANDBOX=1 nunca abre un cobro con credenciales reales…» (TEST-, test_user, token real, error 500, sin red) |
| La pantalla `/cuenta` muestra el botón de pago con la misma regla | `checkoutPermitted` | build + E2E de cuenta |
| Checkout con origen ajeno | `foreignOrigin` → 403 | E2E CSRF |

## 2. Escenarios del aviso (webhook) validados con Mercado Pago simulado

| Escenario | Resultado esperado | Estado |
|---|---|---|
| Orden creada → pagada | Activa 30 días | ✓ prueba |
| Aviso repetido del mismo pago | No suma dos veces | ✓ prueba |
| **8 avisos simultáneos** del mismo pago | Una sola activación; una sola fila en el registro de auditoría (`sistema:mercadopago`) | ✓ prueba nueva E3 |
| Renovación con días vigentes | Los 30 días se suman al vencimiento vigente | ✓ prueba nueva E3 |
| Monto pagado distinto del cobrado | No activa | ✓ prueba |
| **Aviso atrasado** («created» después de «processed») | El pago sigue pagado | ✓ prueba nueva E3 |
| Orden que Mercado Pago no conoce | Error, el aviso responde 500 y Mercado Pago reintenta; no cambia nada | ✓ prueba nueva E3 |
| Id de orden con caracteres extraños | Se ignora sin llamar a Mercado Pago | ✓ prueba nueva E3 |
| Firma inválida o sin secreto | 401 | ✓ prueba |
| **Reembolso** | El pago queda «refunded»; **el acceso ya otorgado no se quita solo** | ✓ prueba (comportamiento actual) — **decisión pendiente** del propietario: ¿quitar los días al reembolsar? |
| Cuenta eliminada con pago | El pago queda sin nombre (obligación tributaria) | ✓ prueba (fase A) |
| Avisos durante una ventana de mantenimiento | 503 → Mercado Pago reintenta después | ✓ `proxy.test` + prueba manual local |

## 3. Pendiente con el sandbox real (requiere autorización)

1. En staging: credenciales de prueba de la app «eat4fun», `MP_SANDBOX=1`, webhook de staging (URL aparte).
2. Pagar con las tarjetas de prueba de Mercado Pago (aprobada, rechazada, pendiente) y comprobar estado, días y registro
   de auditoría. No se usan tarjetas reales.
3. Verificar la firma real (`x-signature`) con el secreto del webhook de prueba.
4. Antes, resolver los puntos de pagos del informe privado de la auditoría del servidor.

## 4. Preparación tributaria y márgenes (preliminar, sin revisión contable)

| Modalidad | Precio con IVA | Neto sin IVA (19 %) | Comisión MP estimada (3,19 % + IVA sobre el bruto) | IA estimada (tope por persona $300) | Margen antes de servidor y otros |
|---|---|---|---|---|---|
| Individual | $5.000 | $4.202 | ≈ $190 | ≤ $300 | ≈ $3.712 |
| Dúo (2) | $7.990 | $6.714 | ≈ $303 | ≤ $600 (tope del grupo) | ≈ $5.811 |
| Familia (hasta 4) | $12.990 | $10.916 | ≈ $493 | ≤ $1.200 (tope del grupo) | ≈ $9.223 |

Las comisiones vienen de tasas publicadas (11/12/2026) y deben confirmarse en la cuenta de Mercado Pago. Para emitir
boletas electrónicas (SII) hace falta definir quién emite (persona natural o empresa) y con qué sistema, y revisarlo con
un contador. **No se configuró nada.**
