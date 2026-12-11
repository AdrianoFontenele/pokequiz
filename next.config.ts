import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const seguranca = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
      // CSP mínima: impede embutir o app em outro site e restringe base, plugins e formulários.
      // (script-src fica de fora por causa dos scripts inline do Next; entra depois com nonce.)
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
    ];
    return [
      { source: "/(.*)", headers: seguranca },
      // respostas das partidas nunca ficam em cache (nem as de erro)
      { source: "/api/rooms/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      { source: "/api/rooms", headers: [{ key: "Cache-Control", value: "no-store" }] },
      { source: "/api/games", headers: [{ key: "Cache-Control", value: "no-store" }] },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
