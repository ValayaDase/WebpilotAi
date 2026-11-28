import { Compass, Database, Workflow, type LucideIcon } from "lucide-react";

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
        <h3 className="text-sm font-semibold uppercase tracking-wider text-[#81746A]">
          Platform Capabilities
        </h3>
        <span className="text-xs text-[#81746A]">Upcoming integrations</span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {FEATURES.map((feature) => {
          const Icon = feature.icon;
          return (
            <div
              key={feature.title}
              className="flex flex-col justify-between rounded-2xl border border-[#E8DED3] bg-white p-5 shadow-xs transition-colors hover:border-[#C4A484]"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F1EBE4] text-[#493629]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="rounded-full border border-[#E8DED3] bg-[#FAF8F5] px-2.5 py-0.5 text-[11px] font-medium text-[#81746A]">
                    Planned
                  </span>
                </div>

                <div className="space-y-1">
                  <h4 className="text-base font-semibold text-[#2B211B]">
                    {feature.title}
                  </h4>
                  <p className="text-sm leading-relaxed text-[#81746A]">
                    {feature.description}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

