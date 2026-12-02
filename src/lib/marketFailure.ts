/**
 * How the simulation can stop, named for the person looking at the screen (D-097). The worker never
 * crashes silently: every way it can fail maps to one of these, shown with its detail and a Restart.
 */
export type MarketFailure = "load" | "engine" | "message";

const NAMES: Readonly<Record<MarketFailure, string>> = {
  load: "The simulation worker failed to load",
  engine: "The engine stopped on an error",
  message: "Lost contact with the simulation worker",
};

/** The failure's name, and its detail as one clean sentence fragment (never empty). */
export function describeFailure(failure: MarketFailure, detail: string | undefined): { name: string; detail: string } {
  const text = (detail ?? "").trim().replace(/^Uncaught\s+/, "").replace(/\.$/, "");
  return { name: NAMES[failure], detail: text === "" ? "no detail was reported" : text };
}
