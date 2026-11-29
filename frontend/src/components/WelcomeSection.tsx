"use client";

import { memo } from "react";

export const WelcomeSection = memo(function WelcomeSection() {
  return (
    <section className="space-y-1.5">
      <h2 className="text-2xl font-semibold tracking-tight text-[#FAF8F5] drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)] sm:text-3xl">
        Your browser. Your instructions. Your AI agent.
      </h2>
      <p className="text-sm text-[#F5E6D8] drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]">
        Describe your goal below — WebPilot launches immediately, tracks live
        progress in Active Task, and pauses safely whenever your approval is needed.
      </p>
    </section>
  );
});
