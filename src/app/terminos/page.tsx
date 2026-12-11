import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Términos de uso · eat4fun" };

export default function Terminos() {
  return (
    <LegalPage title="Términos de uso" updated="11 de diciembre de 2026">
      <p>
        Al crear una cuenta en eat4fun aceptas estos términos. La app está en etapa de prueba y puede cambiar,
        fallar o perder datos.
      </p>
      <h2>Uso</h2>
      <ul>
        <li>Debes ser mayor de 18 años.</li>
        <li>Eres responsable de tu cuenta y de lo que ingresas.</li>
        <li>No uses la app para dañar el servicio ni a otras personas.</li>
      </ul>
      <h2>No es consejo médico</h2>
      <p>
        Los planes, cálculos y respuestas del asistente son orientativos y pueden contener errores. No reemplazan la
        evaluación de un nutricionista, médico u otro profesional de la salud.
      </p>
      <h2>Prueba y pago</h2>
      <p>
        Cada cuenta nueva tiene una prueba gratis de 5 días. Después, el uso cuesta $5.000 por 30 días, que puedes pagar
        en persona o en línea con Mercado Pago. No hay cobro automático: cada pago cubre 30 días y, si no renuevas, la
        cuenta se pausa sin borrar tus datos. Si cambiamos el precio, te avisaremos antes.
      </p>
      <h2>Fin del servicio</h2>
      <p>
        Puedes dejar de usar eat4fun y pedir el borrado de tu cuenta cuando quieras. Podemos suspender cuentas que hagan
        mal uso del servicio.
      </p>
      <h2>Contacto</h2>
      <p>
        <a href="mailto:eat4funchile@gmail.com">eat4funchile@gmail.com</a>
      </p>
    </LegalPage>
  );
}
