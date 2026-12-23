"use client";

import { useSyncExternalStore } from "react";
import Dashboard from "../components/Dashboard";
import "./models.css";
import "./graph.css";
import "./graph-prompt.css";

const subscribe = () => () => {};
export default function Page() {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  return ready ? <Dashboard /> : <main className="wrap empty">Swarm…</main>;
}

