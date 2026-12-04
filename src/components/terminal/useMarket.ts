"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Attribution } from "@/engine/attribution";
import type { PresetResult } from "@/engine/feed";
import type { ShockParams } from "@/engine/fundamental";
import type { Indicator } from "@/engine/economicReleases";
import type { UserOrder, UserQueueResult } from "@/engine/simulation";
import type { StrategySpec } from "@/engine/strategy";
import type { RunData } from "@/lib/glassbox/python";
import { applyFrame, type MarketState } from "@/lib/marketState";
import type { MarketFailure } from "@/lib/marketFailure";
import type { FromWorker, ToWorker } from "@/worker/protocol";

export type MarketStatus = { readonly kind: "opening" } | { readonly kind: "live"; readonly market: MarketState } | { readonly kind: "error"; readonly failure: MarketFailure; readonly message: string };

/** A silent worker should reach the same Restart screen as a worker that reports an error. */
const FRAME_TIMEOUT_MS = 15_000;

/** What to run. A new `runId` restarts the same scenario and seed from the open (RERUN). */
export interface RunSpec {
  readonly seed: number;
  readonly scenarioId: string;
  readonly runId: number;
  /** A strategy to start at the open (RERUN and SEED keep the student's strategy running). */
  readonly strategy?: StrategySpec | null;
}

export interface MarketControls {
  /** Multiples of real time. */
  readonly speed: number;
  readonly paused: boolean;
  /**
   * Sim ms the worker must not run past: it checks before every tick, so a mission holding at a
   * headline's time stops one tick before the headline lands, before any agent can trade on it.
   */
  readonly holdAt?: number;
}

export interface MarketHandlers {
  /** A headline was accepted, or refused (too soon after the last one, or not numbers). */
  readonly onShockResult: (result: PresetResult) => void;
  /** An order or cancel was queued, or refused (bad size, queue full). What it did arrives in the next frames. */
  readonly onOrderResult: (result: UserQueueResult) => void;
  /** The worker answered a WHO request for a window (a clicked candle). */
  readonly onWho: (attribution: Attribution) => void;
  /** The strategy's run data arrived, for the glass box's download. */
  readonly onRunData: (data: RunData | null) => void;
}

/**
 * Starts the simulation worker for a run and asks it for one frame per animation frame. The
 * next request goes out only after the previous frame has arrived, so frames never queue up. While
 * the tab is hidden the browser stops animation frames, so the market pauses with it. Nothing starts
 * until `run` is known (the page reads the link first), so the market is never built twice.
 */
export function useMarket(run: RunSpec | null, controls: MarketControls, handlers: MarketHandlers) {
  // The status is tagged with the run that produced it, so a restart (RERUN, SEED, SCN) reads as
  // "opening" at once, with no state set inside the effect, and a late frame from the old market is ignored.
  // `attempt` counts Restarts after a failure: a fresh worker on the same run.
  const [attempt, setAttempt] = useState(0);
  const key = run === null ? null : `${run.scenarioId}:${run.seed}:${run.runId}:${attempt}`;
  const [held, setHeld] = useState<{ key: string | null; status: MarketStatus }>({ key: null, status: { kind: "opening" } });
  const status: MarketStatus = held.key === key ? held.status : { kind: "opening" };
  const handlersRef = useRef(handlers);
  // Read through refs so a speed change or a pause takes effect on the next frame without restarting the market.
  const controlsRef = useRef(controls);
  useEffect(() => {
    handlersRef.current = handlers;
    controlsRef.current = controls;
  });
  const workerRef = useRef<Worker | null>(null);
  // Read when a run starts, not a reason to restart one.
  const strategyRef = useRef(run?.strategy ?? null);
  useEffect(() => {
    strategyRef.current = run?.strategy ?? null;
  });

  const seed = run?.seed;
  const scenarioId = run?.scenarioId;
  const runId = run?.runId;
  useEffect(() => {
    if (seed === undefined || scenarioId === undefined) return;
    const runKey = `${scenarioId}:${seed}:${runId}:${attempt}`;
    const setStatus = (status: MarketStatus) => setHeld({ key: runKey, status });
    const worker = new Worker(new URL("../../worker/sim.worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
    const send = (msg: ToWorker) => worker.postMessage(msg);
    let market: MarketState | null = null;
    let raf = 0;
    let timer = 0;
    let watchdog = 0;
    let stopped = false;
    let failed = false;
    let awaitingFrame = false;
    const clearWatchdog = () => {
      window.clearTimeout(watchdog);
      watchdog = 0;
    };
    const fail = (failure: MarketFailure, message: string) => {
      if (stopped || failed) return;
      failed = true;
      clearWatchdog();
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
      setStatus({ kind: "error", failure, message });
    };
    const watchFrame = () => {
      clearWatchdog();
      if (document.visibilityState === "hidden") return;
      watchdog = window.setTimeout(() => {
        if (document.visibilityState === "hidden") return;
        fail("message", "The simulation worker did not send a frame within 15 seconds.");
      }, FRAME_TIMEOUT_MS);
    };
    const requestFrame = () => {
      if (stopped || failed || awaitingFrame) return;
      const { speed, paused, holdAt } = controlsRef.current;
      awaitingFrame = true;
      watchFrame();
      send(holdAt === undefined ? { type: "frame", speed, paused } : { type: "frame", speed, paused, holdAt });
    };
    // Nothing is moving while paused or held at `holdAt`.
    const still = () => {
      const { paused, holdAt } = controlsRef.current;
      return paused || (holdAt !== undefined && market !== null && market.frame.time >= holdAt);
    };

    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      if (stopped || failed) return;
      const msg = event.data;
      if (msg.type === "error") {
        fail("engine", msg.message);
        return;
      }
      if (msg.type === "shock") {
        handlersRef.current.onShockResult(msg.result);
        return;
      }
      if (msg.type === "order") {
        handlersRef.current.onOrderResult(msg.result);
        return;
      }
      if (msg.type === "who") {
        handlersRef.current.onWho(msg.attribution);
        return;
      }
      if (msg.type === "runData") {
        handlersRef.current.onRunData(msg.data);
        return;
      }
      if (!awaitingFrame) return;
      awaitingFrame = false;
      clearWatchdog();
      market = applyFrame(market, msg.frame);
      setStatus({ kind: "live", market });
      // Paused: nothing is moving, so check back a few times a second instead of every animation frame.
      if (still()) timer = window.setTimeout(requestFrame, 100);
      else raf = requestAnimationFrame(requestFrame);
    };
    worker.onerror = (event) => {
      fail("load", event.message);
    };
    worker.onmessageerror = () => {
      fail("message", "a message from the worker could not be read");
    };
    const onVisibilityChange = () => {
      if (!awaitingFrame || failed) return;
      if (document.visibilityState === "hidden") clearWatchdog();
      else watchFrame();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    const strategy = strategyRef.current;
    awaitingFrame = true;
    watchFrame();
    send(strategy ? { type: "start", seed, scenarioId, strategy } : { type: "start", seed, scenarioId });

    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      clearWatchdog();
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      worker.terminate();
      workerRef.current = null;
    };
  }, [seed, scenarioId, runId, attempt]);

  const post = useCallback((msg: ToWorker) => workerRef.current?.postMessage(msg), []);
  return {
    status,
    /** After a failure: start a fresh worker on the same scenario and seed, from the open. */
    restart: useCallback(() => setAttempt((n) => n + 1), []),
    sendShock: useCallback((code: string) => post({ type: "shock", code }), [post]),
    sendRelease: useCallback((indicator: Indicator, actual: number | null) => post({ type: "release", indicator, ...(actual === null ? {} : { actual }) }), [post]),
    sendParams: useCallback((shock: ShockParams, label: string) => post({ type: "shockParams", shock, label }), [post]),
    requestWho: useCallback((from: number, to: number) => post({ type: "who", from, to }), [post]),
    sendCustomShock: useCallback((fairValuePct: number, panicSensitivity: number, durationSec: number) => post({ type: "customShock", fairValuePct, panicSensitivity, durationSec }), [post]),
    sendOrder: useCallback((order: UserOrder) => post({ type: "order", order }), [post]),
    sendCancel: useCallback(() => post({ type: "cancelOrders" }), [post]),
    sendStrategy: useCallback((spec: StrategySpec) => post({ type: "startStrategy", spec }), [post]),
    sendStopStrategy: useCallback(() => post({ type: "stopStrategy" }), [post]),
    requestRunData: useCallback(() => post({ type: "runData" }), [post]),
  };
}
