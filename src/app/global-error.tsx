"use client";

// Último recurso si falla el diseño general de la app.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="es-CL">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#0b0b0c", color: "#f4f4f5", margin: 0 }}>
        <main style={{ maxWidth: 420, margin: "0 auto", minHeight: "100dvh", display: "flex", flexDirection: "column", justifyContent: "center", padding: 24, textAlign: "center" }}>
          <p style={{ fontSize: 20, fontWeight: 600 }}>Algo falló al abrir eat4fun</p>
          <p style={{ fontSize: 14, opacity: 0.7 }}>Recarga la página. {error.digest ? `(código ${error.digest})` : ""}</p>
          <button
            onClick={() => window.location.reload()}
            style={{ marginTop: 24, height: 48, borderRadius: 16, border: 0, background: "#c6f432", color: "#0b0b0c", fontSize: 15, fontWeight: 600 }}
          >
            Recargar
          </button>
        </main>
      </body>
    </html>
  );
}
