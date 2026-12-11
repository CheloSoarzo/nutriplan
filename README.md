# eat4fun

> Antes llamada NutriPlan (cambio de nombre del 10/12/2026, ADR-008). El repositorio sigue en `CheloSoarzo/nutriplan`.

Plataforma de nutrición adaptada al entrenamiento, para Templo M y otros gimnasios.

**Estado: Fase 1 — prototipo con cuentas, base de datos y asistente de IA (0.5.0).** Datos ficticios. La IA es una API externa de pago por consumo (Gemini 3.1 Flash-Lite) llamada solo desde el servidor.
Arquitectura aprobada: propuesta v0.3 + registro de decisiones en [`docs/adr`](docs/adr/README.md). Plan de trabajo en [`docs/roadmap.md`](docs/roadmap.md).

## Lector de informes (OCR local)

`npm install` copia los archivos del OCR a `public/ocr` (no se versionan). La lectura de informes de bioimpedancia ocurre en el navegador, sin servicios externos. Ver ADR-009.

## Asistente con IA (Gemini 3.1 Flash-Lite, pago por consumo)

La IA se llama **desde el servidor** de eat4fun, nunca desde el teléfono, y ningún modelo corre en tu computador (ADR-011, ADR-012). Sin clave, el asistente funciona igual con el **respaldo del sistema** (sin IA, marcado en cada respuesta).

1. Entra a https://aistudio.google.com con tu cuenta de Google → **Get API key → Create API key**.
2. Activa la facturación del proyecto (**Billing / Set up billing**, cuenta de facturación de Google Cloud). Sin ella, la API usa el nivel gratis, que puede usar los datos para mejorar productos de Google.
3. Tope mensual: https://aistudio.google.com/spend → **Monthly spend cap → USD 50**. Es experimental y se aplica con ~10 min de atraso: el backend también bloquea al llegar a USD 50 estimados (`AI_BUDGET_BLOCK_USD`).
4. Alerta: https://console.cloud.google.com/billing → **Budgets & alerts** → USD 50, avisos al 50, 90 y 100 % (solo avisa).
5. No actives Vertex AI, Grounding ni otras APIs de pago.
6. En la carpeta del proyecto: `cp .env.example .env.local` (si no lo tienes) y pega la clave en `GEMINI_API_KEY=`.
7. Reinicia la app (`npm run dev`). En Hoy, el asistente dirá "IA · Gemini". El modelo por defecto es `gemini-3.1-flash-lite` (2.5 Flash-Lite ya no se entrega a cuentas nuevas); se cambia con `GEMINI_MODEL`.

Datos: en desarrollo solo datos ficticios (`AI_DATA_MODE=ficticios`). Topes, límites y precios en `.env.local` (ver `.env.example`). Consumo y costo por usuario en Perfil → Consumo de IA. Groq (`GROQ_API_KEY`, plan gratis) y OpenAI (`OPENAI_API_KEY`, GPT-6 Luna) siguen disponibles como alternativas.

## Cuentas y base de datos (Etapa B)

Requiere Docker Desktop (gratis para uso personal y empresas chicas).

```bash
npm run db:up        # PostgreSQL local en Docker (solo en este computador)
npm run db:migrate   # crea o actualiza las tablas
npm run dev
```

En `.env.local`: `DATABASE_URL` (ya viene en `.env.example`), y para Google, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (Google Cloud → Google Auth Platform → Clients, tipo Web, redirect `http://localhost:3000/api/auth/callback/google`). Sin Google igual puedes entrar con el enlace por correo: en desarrollo aparece en la terminal y en http://localhost:3000/dev/correos. Para `npm run start` o `start:lan` hace falta `BETTER_AUTH_SECRET` (`openssl rand -hex 32`); para entrar desde el iPhone, pon `BETTER_AUTH_URL=http://IP-DEL-MAC:3000`.

## Ejecutar localmente

Requisitos: Node.js 20.9 o superior (probado con Node 22).

```bash
npm install
npm run dev
```

Abre **http://localhost:3000**. Para verlo como teléfono en el computador, usa las herramientas de desarrollo del navegador en vista móvil.

### Verlo en tu iPhone (misma red Wi-Fi)

```bash
npm run build
npm run start:lan
```

Luego, en el iPhone, abre `http://IP-DE-TU-COMPUTADOR:3000` (en macOS la IP aparece en Ajustes del Sistema → Red; en Windows, con `ipconfig`). Para que se vea como app: Safari → Compartir → **Agregar a pantalla de inicio**. Solo es accesible dentro de tu red local.

## Pruebas

```bash
npm run typecheck   # TypeScript
npm test            # pruebas unitarias del núcleo (Vitest)
npx playwright install chromium   # solo la primera vez
npm run test:e2e    # recorre las 19 pantallas en claro y oscuro (iPhone) y 16 flujos
```

Las capturas quedan en `test-results/screens/{light,dark}/`.

## Estructura

```
src/
  app/                 Rutas (Next.js App Router)
    page.tsx           1  Bienvenida
    anamnesis/         2  Anamnesis progresiva
    personalidad/      3  Selección de personalidad y trato
    (app)/hoy/         4  Dashboard diario
    (app)/plan/        5  Minuta semanal  · plan/calendario/ 6 Calendario
    (app)/compras/     7  Lista de supermercado
    (app)/meal-prep/   8  Meal prep
    (app)/asistente/   9  Asistente conversacional
    (app)/registro/    10 Registro rápido (cámara, voz, texto, código) · resultado/ 11 Resultado editable
    (app)/entrenamiento/ 12 Registro de entrenamiento
    (app)/progreso/    13 Progreso y composición corporal · progreso/inbody/ 17 Agregar InBody
    (app)/ajustes/     14 Configuración del usuario
    org/templo-m/      15 Panel básico de Templo M
    (app)/comida/[id]/ 16 Detalle de comida con preparación
    (app)/medidas/     18 Medidas antropométricas
  core/                Dominio puro, sin BD ni IA: nutrición, tipo de día, composición corporal y personalidad (con pruebas)
  ai/                  Asistente: orquestador, herramientas del motor, verificador, instrucciones y proveedores (ADR-010)
  app/api/             Asistente, memoria, sesión y métricas (las claves solo se leen en el servidor)
  server/              Sesión firmada, almacenamiento por usuario (.data/, temporal), límites y métricas
  adapters/ai.ts       Interfaces de visión y voz (simuladas) y parser local de texto
  mocks/               Datos ficticios (catálogo aproximado, semana de plan, usuario, gimnasio)
  components/          Interfaz compartida
docs/                  ADR, roadmap e informe de la Fase 1
tests/e2e/             Pruebas de navegador (Playwright)
```

## Reglas del proyecto

- Sin despliegues, commits remotos, contrataciones ni solicitudes de acceso comercial sin autorización.
- Estrategia bootstrap: herramientas gratuitas y open source primero (ADR-001).
- Los datos de `src/mocks` son ficticios y no deben usarse como información verificada.
