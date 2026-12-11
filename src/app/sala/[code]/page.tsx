import type { Metadata } from "next";
import Game from "@/components/Game";

export const metadata: Metadata = {
  title: "PokéQuiz: entrar na sala",
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <Game initialRoom={code.toUpperCase()} />;
}
