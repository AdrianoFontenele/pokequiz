import type { Metadata } from "next";
import RoomPlayer from "@/components/RoomPlayer";

export const metadata: Metadata = {
  title: "PokéQuiz: entrar na sala",
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <RoomPlayer code={code.toUpperCase()} />;
}
