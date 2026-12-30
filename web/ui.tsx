import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { Fact, Rank } from "./store";

export const repo = "https://github.com/Jiarun-han/TracePilot";
export const dataset = "https://huggingface.co/datasets/phamquiluan/RCAEval";
export const fmt = (n: number) => n.toLocaleString("en-US");
export const pad = (n: number) => String(n).padStart(2, "0");
export const clock = (s: number) =>
  new Date(s * 1000).toISOString().slice(11, 19);
export const serviceName = (s: string) =>
  s.replace(/service$/, "").replace("productcatalog", "product catalog");
export const percent = (n: number, d: number) =>
  d ? ((n * 100) / d).toFixed(1) + "%" : "—";
export const rel = (n: number) => (n > 0 ? "+" : "") + n + "m";
export const inWindow = (m: number, h: number) => m >= -h && m < h;

export type Slot = Fact | undefined;
export function minuteSlots(rows: Fact[], rank: Rank): Slot[] {
  const slots = new Array<Slot>(24).fill(undefined);
  for (const f of rows) {
    if (f.service === rank.service && f.op === rank.op)
      slots[f.minute + 12] = f;
  }
  return slots;
}

export function Stepper({
  unit,
  previous,
  next,
}: {
  unit: string;
  previous?: () => void;
  next?: () => void;
}) {
  return (
    <div className="steps">
      <button
        aria-label={"Previous " + unit}
        disabled={!previous}
        onClick={previous}
      >
        <ChevronLeft />
      </button>
      <button aria-label={"Next " + unit} disabled={!next} onClick={next}>
        <ChevronRight />
      </button>
    </div>
  );
}

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div>
        <div className="dialog-head row">
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
