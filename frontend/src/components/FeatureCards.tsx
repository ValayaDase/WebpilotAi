"use client";

import React from "react";
import { Compass, ShieldCheck, Layers } from "lucide-react";

const CARDS = [
  {
    title: "Browses like a person",
    description:
      "Clicks buttons, reads pages, and extracts results from sites even when there is no API.",
    icon: Compass,
  },
  {
    title: "Fills forms carefully",
    description:
      "Enters details on multi-step forms and lets you inspect every field first.",
    icon: Layers,
  },
  {
    title: "Always checks with you",
    description:
      "Pauses before final submission or checkout so nothing happens without your okay.",
    icon: ShieldCheck,
  },
];

export default function FeatureCards() {
  return (
    <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {CARDS.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.title}
            className="wp-surface wp-card-lift rounded-3xl border border-[#E6D5C1] bg-[#FDFBF8] p-5 shadow-sm"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F3E5D4] to-[#E5CBB0] text-[#6B3E23]">
              <Icon className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-[15px] font-bold text-[#2D1A10]">
              {card.title}
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#7A5C47]">
              {card.description}
            </p>
          </div>
        );
      })}
    </section>
  );
}
