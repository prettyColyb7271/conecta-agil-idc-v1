"use client";

const boton = { display: "inline-flex", borderRadius: 6, background: "#5885b1", color: "#fff", padding: "8px 16px", fontSize: 14, fontWeight: 600, textDecoration: "none", border: 0, cursor: "pointer" } as const;

export default function ErrorGlobal({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es">
      <body style={{ margin: 0, minHeight: "100vh", background: "#dbe8f5", color: "#0d1f33", fontFamily: "system-ui, sans-serif" }}>
        <header style={{ background: "#0d1f33", padding: "8px 16px" }}>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" aria-label="Volver al inicio">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo_blanco_1.png" alt="IDC Sistemas Eléctricos" style={{ height: 32, width: "auto", display: "block" }} />
          </a>
        </header>
        <main style={{ display: "flex", justifyContent: "center", padding: 16 }}>
          <section style={{ width: "100%", maxWidth: 560, border: "1px solid #8fb0d1", borderRadius: 8, overflow: "hidden" }}>
            <h2 style={{ margin: 0, background: "#5885b1", color: "#fff", padding: "8px 16px", fontSize: 14 }}>Algo salió mal</h2>
            <div style={{ background: "#b6cde3", padding: 16 }}>
              <p style={{ margin: 0, fontSize: 14 }}>Tuvimos un problema al mostrar esta pantalla. Tus datos no se perdieron. Intenta de nuevo; si sigue pasando, avisa a tu Gestor IDC.</p>
              <div style={{ marginTop: 16, display: "flex", flexWrap: "wrap", gap: 12 }}>
                <button type="button" onClick={() => reset()} style={boton}>Intentar de nuevo</button>
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                <a href="/" style={boton}>Volver al inicio</a>
              </div>
              {error.digest && <p style={{ fontSize: 12 }}>Código de referencia: {error.digest}</p>}
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
