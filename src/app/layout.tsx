import type { Metadata, Viewport } from "next";
import { Lilita_One, Nunito } from "next/font/google";
import "./globals.css";

const lilita = Lilita_One({ weight: "400", subsets: ["latin"], variable: "--font-lilita", display: "swap" });
const nunito = Nunito({ weight: ["600", "800"], subsets: ["latin"], variable: "--font-nunito", display: "swap" });

export const metadata: Metadata = {
  title: "PokéQuiz do Carvalhobot",
  description:
    "Quiz de Pokémon para jogar revezando no mesmo celular, com perguntas de múltipla escolha, pontos por velocidade e uma Pokébola que abre no final.",
  applicationName: "PokéQuiz",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "PokéQuiz", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#14275e",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${lilita.variable} ${nunito.variable}`}>
      <body>{children}</body>
    </html>
  );
}
