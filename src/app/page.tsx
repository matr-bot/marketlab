import { Landing } from "@/components/landing/Landing";
import { Proof } from "@/components/landing/Proof";
import { DEMO_SEED } from "@/engine/demoMarket";
import { FREE_PLAY } from "@/engine/scenarios";
import { AGENT_MODELS, crowdCounts } from "@/lib/models";

/** The landing page (D-100): financial press for the event-driven direction. Static: nothing here varies per visit. */
export default function Home() {
  const crowd = crowdCounts();
  return <Landing agents={crowd.total} models={AGENT_MODELS.map((m) => ({ ...m, count: crowd.byType[m.type] ?? 0 }))} demoSeed={DEMO_SEED} build={{ version: process.env.NEXT_PUBLIC_APP_VERSION ?? "", sha: process.env.NEXT_PUBLIC_GIT_SHA ?? "" }} proof={<Proof terminal={`/terminal?scn=${FREE_PLAY.id}&seed=${DEMO_SEED}`} />} />;
}
