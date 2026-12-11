import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Política de privacidad · eat4fun" };

export default function Privacidad() {
  return (
    <LegalPage title="Política de privacidad" updated="11 de diciembre de 2026">
      <p>
        eat4fun es una app de planificación de comidas y entrenamiento en etapa de prueba, administrada desde Viña
        del Mar, Chile. Esta política explica qué datos usamos y para qué.
      </p>

      <h2>Qué datos guardamos</h2>
      <ul>
        <li>
          <strong>Tu cuenta:</strong> nombre, correo y foto de perfil. Si entras con Google, Google nos entrega solo esos
          datos (permisos openid, email y profile). No accedemos a tu Gmail, contactos ni archivos.
        </li>
        <li>
          <strong>Lo que ingresas en la app:</strong> preferencias, comidas, entrenamientos, medidas y conversaciones con el
          asistente.
        </li>
        <li>
          <strong>Datos técnicos:</strong> sesión, fecha de acceso y métricas de uso del asistente (cantidad de llamadas,
          tiempos y costos), sin el contenido de tus mensajes.
        </li>
      </ul>

      <h2>Para qué los usamos</h2>
      <p>
        Solo para que la app funcione: iniciar sesión, calcular tu plan, responder en el asistente y controlar el gasto.
        No vendemos tus datos, no los usamos para publicidad y no los compartimos con terceros fuera de los proveedores
        indicados abajo.
      </p>

      <h2>Proveedores que procesan datos</h2>
      <ul>
        <li>Vultr: servidor donde se guardan la app y la base de datos.</li>
        <li>Cloudflare: red y seguridad del sitio.</li>
        <li>Google: inicio de sesión con Google.</li>
        <li>Brevo: envío del enlace para entrar por correo (recibe tu correo).</li>
        <li>
          Mercado Pago: procesa el pago si eliges pagar en línea (recibe tu correo y el monto). Los datos de tu tarjeta
          los maneja Mercado Pago; eat4fun no los ve ni los guarda. Guardamos solo la fecha, el monto y el estado del pago.
        </li>
        <li>
          Google Gemini: responde en el asistente solo si activas «Permitir IA en la nube» en tu perfil. Recibe el
          mensaje que escribes o la foto que envías en ese momento.
        </li>
      </ul>

      <h2>Datos de salud</h2>
      <p>
        eat4fun está en prueba. Te pedimos no ingresar información médica sensible. La app no entrega diagnósticos ni
        reemplaza a un profesional de la salud.
      </p>

      <h2>Tus derechos</h2>
      <p>
        Puedes pedir acceso, corrección o eliminación de tus datos y de tu cuenta escribiendo a{" "}
        <a href="mailto:eat4funchile@gmail.com">eat4funchile@gmail.com</a>. Respondemos dentro de 15 días hábiles,
        conforme a la ley chilena de protección de datos personales.
      </p>

      <h2>Edad mínima</h2>
      <p>eat4fun es solo para mayores de 18 años.</p>

      <h2>Cambios</h2>
      <p>Si cambiamos esta política, actualizaremos la fecha de arriba y te avisaremos en la app.</p>
    </LegalPage>
  );
}
