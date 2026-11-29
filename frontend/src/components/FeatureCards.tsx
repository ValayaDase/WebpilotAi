import { Compass, Database, Workflow, type LucideIcon } from "lucide-react";
import { GlassBadge } from "@/components/glassyui/glass-badge";
import { GlassPanel } from "@/components/glassyui/glass-panel";

interface FeatureItem {
  title: string;
  description: string;
  icon: LucideIcon;
}

const FEATURES: FeatureItem[] = [
  {
    title: "Autonomous Navigation",
    description: "Navigate multiple websites automatically.",
    icon: Compass,
  },
  {
    title: "Intelligent Extraction",
    description: "Extract structured information from web pages.",
    icon: Database,
  },
  {
    title: "Smart Task Execution",
    description: "Execute multi-step browser workflows.",
    icon: Workflow,
  },
];

export function FeatureCards() {
  return (
    <section aria-label="Planned capabilities" className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-[#FAF8F5] drop-shadow-xs">
          Platform Capabilities
        </h3>
        <span className="text-xs font-medium text-[#F1DFCE] drop-shadow-xs">
          Upcoming integrations
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {FEATURES.map((feature) => {
          const Icon = feature.icon;
          return (
            <GlassPanel
              key={feature.title}
              variant="card"
              interactive
              preset="standard"
              lens={false}
              className="flex flex-col justify-between rounded-2xl border border-white/22 bg-[#160A07]/46 p-5 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.26)] backdrop-blur-md"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/22 bg-white/[0.12] text-amber-200 shadow-2xs">
                    <Icon className="h-5 w-5" />
                  </div>
                  <GlassBadge
                    tone="neutral"
                    className="border border-white/20 bg-white/[0.1] text-[11px] font-medium text-[#FAF5F0]"
                  >
                    Planned
                  </GlassBadge>
                </div>

                <div className="space-y-1">
                  <h4 className="text-base font-semibold text-[#FAF5F0]">
                    {feature.title}
                  </h4>
                  <p className="text-sm leading-relaxed text-[#DFCBB8]">
                    {feature.description}
                  </p>
                </div>
              </div>
            </GlassPanel>
          );
        })}
      </div>
    </section>
  );
}

