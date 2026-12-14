import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Política de privacidad · eat4fun" };

export default function Privacidad() {
  return (
    <LegalPage title="Política de privacidad" updated="13 de diciembre de 2026">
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
          <strong>Tu perfil y datos de salud:</strong> fecha de nacimiento, sexo para los cálculos, estatura, peso,
          objetivo, deportes, alergias, restricciones, alimentos que no te gustan y, si lo marcas, condiciones de salud
          (diabetes, hipertensión, enfermedad renal, embarazo o lactancia, trastorno alimentario). También tus medidas y
          evaluaciones de composición corporal. Son datos sensibles: los tratamos solo con tu autorización expresa, que
          queda registrada con fecha y versión de este texto.
        </li>
        <li>
          <strong>Lo que ingresas en la app:</strong> preferencias, entrenamientos, cambios de comidas, lo que le pides
          recordar al asistente y tus conversaciones con él.
        </li>
        <li>
          <strong>Tus autorizaciones:</strong> cuándo aceptaste o retiraste el tratamiento de datos de salud y el uso de
          IA en la nube.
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
        <li>Vultr: servidor donde se guardan la app y la base de datos, ubicado en São Paulo, Brasil.</li>
        <li>Cloudflare: red y seguridad del sitio.</li>
        <li>Google: inicio de sesión con Google.</li>
        <li>Brevo: envío del enlace para entrar por correo (recibe tu correo).</li>
        <li>
          Mercado Pago: procesa el pago si eliges pagar en línea (recibe tu correo y el monto). Los datos de tu tarjeta
          los maneja Mercado Pago; eat4fun no los ve ni los guarda. Guardamos solo la fecha, el monto y el estado del pago.
        </li>
        <li>
          Google Gemini: responde en el asistente solo si activas «Permitir IA en la nube» (durante el registro o en tu
          perfil). Recibe el mensaje que escribes o la foto que envías, los últimos mensajes de la conversación, un
          resumen del día (objetivo, tipo de día, entrenamientos y comidas del plan), las restricciones de alimentos que
          declaraste (sin diagnósticos), lo que le pediste recordar, tu primer nombre o apodo y, si preguntas por tu
          progreso, tus mediciones de peso y composición corporal. No recibe tu correo ni las condiciones de salud que
          marcaste. Las fotos no se guardan en eat4fun. Sin ese permiso, el asistente responde con el motor de eat4fun,
          sin IA en la nube.
        </li>
      </ul>

      <h2>Dónde se guardan tus datos</h2>
      <p>
        Tu cuenta, tu perfil, tus datos de salud y tu registro de comidas se guardan en un servidor de Vultr ubicado en
        São Paulo, Brasil, fuera de Chile. Es una transferencia internacional de datos personales: el servidor es de uso
        exclusivo de eat4fun, la conexión va cifrada y el acceso está limitado a la administración de eat4fun. Las copias
        de respaldo se guardan cifradas. Si agregamos una copia en otro país, lo indicaremos aquí antes de hacerlo. Los
        proveedores de la lista de arriba pueden procesar los datos que reciben en otros países, según sus propias
        condiciones.
      </p>

      <h2>Datos de salud</h2>
      <p>
        Los usamos solo para calcular y adaptar tu plan: por ejemplo, para no calcular un déficit de energía en embarazo,
        lactancia, bajo peso o trastornos alimentarios, y para excluir alimentos por alergias o restricciones. eat4fun
        está en prueba: no entrega diagnósticos, no indica medicamentos y no reemplaza a un profesional de la salud. Las
        reglas nutricionales todavía no tienen revisión de un nutricionista.
      </p>

      <h2>Cuánto tiempo los guardamos</h2>
      <p>
        Mientras tengas tu cuenta. Las conversaciones con el asistente quedan hasta que empieces una nueva o elimines la
        cuenta. Al eliminarla se borran tus datos de inmediato; las copias de respaldo se eliminan al rotar
        (hasta 14 días) y, si alguna vez hay que restaurar una copia, tu cuenta eliminada se vuelve a eliminar. Los registros de pago se conservan sin tu nombre por obligaciones tributarias. Para que la prueba gratis sea una sola vez por persona, al crear la cuenta guardamos una huella cifrada de tu correo (no el correo) por 24 meses, aunque elimines la cuenta. Para frenar registros automáticos guardamos 30 días una huella de la dirección IP (no la IP) de cada intento de registro.
      </p>

      <h2>Tus derechos</h2>
      <p>
        En tu perfil puedes descargar todos tus datos, retirar el permiso de IA en la nube y eliminar tu cuenta, aunque
        tu cuenta esté pausada. También puedes pedir acceso, corrección o eliminación escribiendo a{" "}
        <a href="mailto:eat4funchile@gmail.com">eat4funchile@gmail.com</a>. Respondemos dentro de 15 días hábiles,
        conforme a la ley chilena de protección de datos personales. Este texto es preliminar y está pendiente de
        revisión legal.
      </p>

      <h2>Edad mínima</h2>
      <p>eat4fun es solo para mayores de 18 años.</p>

      <h2>Cambios</h2>
      <p>Si cambiamos esta política, actualizaremos la fecha de arriba y te avisaremos en la app.</p>
    </LegalPage>
  );
}
