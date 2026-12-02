import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MissionRunner } from "@/components/mission/MissionRunner";
import { missionById, MISSIONS } from "@/lib/missions";

/** Every mission is known at build time: one static page each (D-098). */
export function generateStaticParams() {
  return MISSIONS.map((m) => ({ id: m.id }));
}

export async function generateMetadata(props: PageProps<"/mission/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const m = missionById(id);
  return { title: m === undefined ? "MarketLab" : `${m.title} · MarketLab` };
}

export default async function MissionPage(props: PageProps<"/mission/[id]">) {
  const { id } = await props.params;
  const mission = missionById(id);
  if (mission === undefined) notFound();
  return <MissionRunner missionId={mission.id} />;
}
