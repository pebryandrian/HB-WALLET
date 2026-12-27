"use client";

import { useEffect } from "react";

/**
 * Last-resort boundary for errors thrown in the root layout.
 * Must render its own document and cannot rely on app theme variables,
 * so the palette values are repeated explicitly.
 */
export default function GlobalError({ error, reset }: { error: unknown; reset?: () => void }) {
  useEffect(() => {
    console.error("Global error");
  }, [error]);

  return (
    <html lang="id">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          background: "#FFF6E0",
          color: "#111111",
          fontFamily: "system-ui, -apple-system, sans-serif",
          padding: 24,
        }}
      >
        <main
          style={{
            maxWidth: 360,
            textAlign: "center",
            background: "#FFFFFF",
            border: "2px solid #111111",
            borderRadius: 24,
            boxShadow: "6px 6px 0 0 #111111",
            padding: 24,
          }}
        >
          <h1 style={{ fontSize: 20, margin: "0 0 8px" }}>HB Wallet mengalami kendala</h1>
          <p style={{ margin: "0 0 20px", fontSize: 14, color: "#4F4837" }}>
            Datamu tetap aman. Muat ulang halaman untuk mencoba lagi.
          </p>
          {reset ? (
            <button
              type="button"
              onClick={() => reset()}
              style={{
                minHeight: 44,
                padding: "0 20px",
                borderRadius: 12,
                border: "2px solid #111111",
                background: "#FFD233",
                color: "#111111",
                fontSize: 15,
                fontWeight: 700,
                boxShadow: "3px 3px 0 0 #111111",
                cursor: "pointer",
              }}
            >
              Muat ulang
            </button>
          ) : null}
        </main>
      </body>
    </html>
  );
}
