"use client";
import { buttonClass } from "@/components/ui/button";
export function PrintButton({ label, icon }: { label: string; icon: React.ReactNode }) {
  return <button type="button" onClick={() => window.print()} className={buttonClass("secondary")}>{icon}{label}</button>;
}
