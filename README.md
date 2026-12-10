# eat4fun

> Antes llamada NutriPlan (cambio de nombre del 10/12/2026, ADR-008). El repositorio sigue en `CheloSoarzo/nutriplan`.

Plataforma de nutrición adaptada al entrenamiento, para Templo M y otros gimnasios.

**Estado: Fase 1 — prototipo navegable con asistente de IA local (0.2.0).** Datos ficticios, sin base de datos ni servicios externos por defecto.
Arquitectura aprobada: propuesta v0.3 + registro de decisiones en [`docs/adr`](docs/adr/README.md). Plan de trabajo en [`docs/roadmap.md`](docs/roadmap.md).

## Lector de informes (OCR local)

`npm install` copia los archivos del OCR a `public/ocr` (no se versionan). La lectura de informes de bioimpedancia ocurre en el navegador, sin servicios externos. Ver ADR-009.

## Asistente con IA (Ollama, gratis y local)

El asistente funciona sin configurar nada (modo simulado). Para conversar con IA real en tu computador:

1. Instala Ollama desde https://ollama.com (gratis, código abierto).
2. Descarga el modelo: `ollama pull qwen3:8b` (con 8 GB de RAM usa `qwen3:4b` y ponlo en `OLLAMA_MODEL`).
3. Deja Ollama abierto y corre la app (`npm run dev`). Con `AI_PROVIDER=auto` (por defecto) la app lo detecta sola; en el asistente verás "IA local".

Opcional: `cp .env.example .env.local` para cambiar proveedor o modelo. Las claves de Groq, Gemini o Cloudflare van **solo** en `.env.local` (nunca en el repositorio) y solo se usan si activas "Permitir IA en la nube" en Perfil → Privacidad. Ver ADR-010.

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
npm run test:e2e    # recorre las 18 pantallas en claro y oscuro (iPhone) y 13 flujos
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
  app/api/chat/        Endpoint local del asistente (las claves solo se leen aquí)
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
