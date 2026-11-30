import {
  type ComparisonColumn,
  type ExtractedItem,
  type Task,
  type TaskStatus,
} from "@/types/task";

export const ACTIVE_TASK_STATUSES = new Set<TaskStatus>([
  "planning",
  "planned",
  "running",
  "paused",
  "pending_form_approval",
  "awaiting_approval",
]);

export const RUNNING_TASK_STATUSES = new Set<TaskStatus>([
  "planning",
  "running",
]);

export const APPROVAL_TASK_STATUSES = new Set<TaskStatus>([
  "pending_form_approval",
  "awaiting_approval",
]);

export const FRIENDLY_STATUS_LABELS: Record<TaskStatus, string> = {
  pending: "Ready",
  planning: "Making plan",
  planned: "Plan ready",
  running: "Working",
  paused: "Paused",
  pending_form_approval: "Needs approval",
  awaiting_approval: "Needs approval",
  completed: "Done",
  stopped: "Stopped",
  failed: "Couldn't finish",
};

export function getFriendlyStatusLabel(status: TaskStatus): string {
  return FRIENDLY_STATUS_LABELS[status] ?? status.replaceAll("_", " ");
}

export const STATUS_BADGE_STYLES: Record<TaskStatus, string> = {
  pending: "bg-[#F3E8D9] text-[#5B3B25] border-[#DFC8AD]",
  planning: "bg-[#F5E6D3] text-[#7A4420] border-[#D9B186]",
  planned: "bg-[#EFE5D8] text-[#583924] border-[#D5BEA4]",
  running: "bg-[#8E5731] text-[#FDFBF8] border-[#6B3E23]",
  paused: "bg-[#FBEAD2] text-[#8A4D16] border-[#E7C08E]",
  pending_form_approval: "bg-[#F8DEC7] text-[#8D3816] border-[#E0A77E]",
  awaiting_approval: "bg-[#F8DEC7] text-[#8D3816] border-[#E0A77E]",
  completed: "bg-[#E6EFE4] text-[#285A34] border-[#BAD2B5]",
  stopped: "bg-[#EDE5DD] text-[#695244] border-[#D6C6B6]",
  failed: "bg-[#FBE5E2] text-[#9A2F26] border-[#E8B3AC]",
};

export const VERIFICATION_BADGE_STYLES: Record<string, string> = {
  verified: "bg-[#E6EFE4] text-[#285A34] border-[#BAD2B5]",
  unavailable: "bg-[#FBE5E2] text-[#9A2F26] border-[#E8B3AC]",
  outdated: "bg-[#FBEAD2] text-[#8A4D16] border-[#E7C08E]",
  unverified: "bg-[#F3E8D9] text-[#6E513C] border-[#DFC8AD]",
};

export function formatTaskDate(isoString?: string): string {
  if (!isoString) return "Just now";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getTaskShortTitle(task: Task): string {
  const goal = task.understanding?.goal?.trim();
  if (goal && goal.length <= 72) return goal;
  const text = task.instruction ?? "";
  if (text.length <= 72) return text;
  return `${text.slice(0, 69)}...`;
}

export function getTaskProgressStats(task: Task): {
  completedCount: number;
  totalCount: number;
  completedSteps: number;
  totalSteps: number;
  percentage: number;
  stepLabel: string;
} {
  const planSteps = task.plan?.steps ?? [];
  const totalCount =
    task.progress?.totalSteps && task.progress.totalSteps > 0
      ? task.progress.totalSteps
      : planSteps.length;

  const progressCompleted = task.progress?.completedSteps ?? 0;
  const completedCount =
    task.status === "completed" && totalCount > 0
      ? totalCount
      : Math.min(totalCount || progressCompleted, progressCompleted);

  const stepLabel =
    task.progress?.currentStepLabel ||
    (task.status === "completed"
      ? "All steps finished"
      : task.status === "running"
        ? "Working in browser"
        : getFriendlyStatusLabel(task.status));

  if (task.status === "completed") {
    const finalTotal = Math.max(totalCount, completedCount);
    return {
      completedCount,
      totalCount: finalTotal,
      completedSteps: completedCount,
      totalSteps: finalTotal,
      percentage: 100,
      stepLabel,
    };
  }

  if (totalCount <= 0) {
    return {
      completedCount: 0,
      totalCount: 0,
      completedSteps: 0,
      totalSteps: 0,
      percentage:
        task.status === "running"
          ? 24
          : task.status === "planning"
            ? 15
            : 0,
      stepLabel,
    };
  }

  const percentage = Math.min(
    100,
    Math.max(0, Math.round((completedCount / totalCount) * 100))
  );
  return {
    completedCount,
    totalCount,
    completedSteps: completedCount,
    totalSteps: totalCount,
    percentage,
    stepLabel,
  };
}

export interface DynamicTableColumn extends ComparisonColumn {
  kind: "price" | "location" | "details" | "timeline" | "rating" | "custom";
  emphasize?: boolean;
}

export interface ResolvedComparisonTable {
  optionHeader: string;
  columns: DynamicTableColumn[];
  getCellValue: (
    item: ExtractedItem,
    col: DynamicTableColumn
  ) => { primary: string | null; secondary: string | null };
  metricLabels: {
    unit: string;
    spreadLabel: string;
    showSpreadSummary: boolean;
  };
}

type DomainKind =
  | "jobs"
  | "hotels"
  | "courses"
  | "travel"
  | "ecommerce"
  | "general";

const RESERVED_COL_NAMES = new Set([
  "rank",
  "option",
  "title",
  "website",
  "link",
  "url",
  "source",
  "status",
]);

function looksMonetaryValue(val?: string | null): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  return (
    /([₹$€£¥]|\b(?:rs\.?|inr|usd|eur|gbp|free|unpaid|paid|negotiable|stipend|per\s+month|per\s+year|per\s+night|lpa)\b|\/mo\b|\/month\b|\/yr\b|\/year\b|\/night\b)/i.test(
      trimmed
    ) ||
    /^\s*[~+]?\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:-|to|–)\s*\d[\d,]*(?:\.\d{1,2})?)?\s*(?:k|lakh|cr)?\s*$/i.test(
      trimmed
    )
  );
}

function getEffectiveItemPrice(item: ExtractedItem): string | null {
  const raw = item.price?.trim();
  if (!raw) return null;
  if (item.numericPrice !== null && item.numericPrice !== undefined) return raw;
  return looksMonetaryValue(raw) ? raw : null;
}

function getEffectiveItemLocation(item: ExtractedItem): string | null {
  if (item.locationOrContext?.trim()) return item.locationOrContext.trim();
  const rawPrice = item.price?.trim();
  if (rawPrice && item.numericPrice == null && !looksMonetaryValue(rawPrice)) {
    return rawPrice;
  }
  return null;
}

function inferTaskDomain(task: Task, items: ExtractedItem[]) {
  const haystack = [
    task.instruction,
    task.understanding?.goal ?? "",
    task.understanding?.entities?.topic ?? "",
    ...(task.understanding?.comparisonCriteria ?? []),
    ...items.slice(0, 5).map((i) => `${i.title} ${i.details} ${i.specifications ?? ""}`),
  ]
    .join(" ")
    .toLowerCase();

  const hasTimedEntries = items.some((i) => Boolean(i.deliveryOrTimeline?.trim()));
  const hasRatings = items.some((i) => Boolean(i.rating?.trim()));

  if (
    /\b(intern|internship|job|hiring|opening|co-op|recruit|career|developer|engineer|stipend|salary)\b/.test(
      haystack
    )
  ) {
    return {
      domain: "jobs" as DomainKind,
      optionHeader: "Role & Company",
      priceHeader: "Stipend / Pay",
      metricUnit: "Stipend",
      detailsHeader: hasTimedEntries ? "Role & Posted" : "Skills & Details",
    };
  }
  if (
    /\b(hotel|resort|hostel|stay|airbnb|villa|apartment|flat|rent|bhk|accommodation)\b/.test(
      haystack
    )
  ) {
    const isRental = /\brent|bhk|flat|apartment\b/.test(haystack);
    return {
      domain: "hotels" as DomainKind,
      optionHeader: "Property",
      priceHeader: isRental ? "Rent / Price" : "Price / Night",
      metricUnit: isRental ? "Rent" : "Price / Night",
      detailsHeader: hasRatings ? "Amenities & Rating" : "Highlights & Amenities",
    };
  }
  if (
    /\b(course|bootcamp|certification|tutorial|udemy|coursera|degree|college|university)\b/.test(
      haystack
    )
  ) {
    return {
      domain: "courses" as DomainKind,
      optionHeader: "Course & Platform",
      priceHeader: "Fee / Tuition",
      metricUnit: "Fee",
      detailsHeader: hasTimedEntries ? "Curriculum & Duration" : "Curriculum & Rating",
    };
  }
  if (/\b(flight|airline|train|bus|ticket|route)\b/.test(haystack)) {
    return {
      domain: "travel" as DomainKind,
      optionHeader: "Carrier / Route",
      priceHeader: "Fare",
      metricUnit: "Fare",
      detailsHeader: "Timing & Details",
    };
  }
  const hasNumericCommerce =
    items.some((i) => i.numericPrice !== null && i.numericPrice !== undefined) ||
    /\b(phone|smartphone|laptop|book|product|buy|cart|amazon|flipkart|headphone|watch|tablet|camera|monitor|tv)\b/.test(
      haystack
    );
  if (hasNumericCommerce) {
    return {
      domain: "ecommerce" as DomainKind,
      optionHeader: "Product / Option",
      priceHeader: "Price",
      metricUnit: "Price",
      detailsHeader: hasRatings ? "Specs & Rating" : "Specs & Details",
    };
  }
  return {
    domain: "general" as DomainKind,
    optionHeader: "Option",
    priceHeader: "Cost / Value",
    metricUnit: "Cost",
    detailsHeader: hasRatings ? "Details & Rating" : "Details",
  };
}

function classifyColumnKind(
  key: string,
  label: string
): DynamicTableColumn["kind"] {
  const k = `${key} ${label}`.toLowerCase();
  if (/(price|stipend|salary|fee|cost|rent|fare|pay)/.test(k)) return "price";
  if (/(location|city|area|region|remote|address|place)/.test(k)) return "location";
  if (/(rating|review|score|star)/.test(k)) return "rating";
  if (/(posted|timeline|duration|delivery|date|deadline|schedule)/.test(k)) {
    return "timeline";
  }
  if (/(spec|skill|stack|feature|highlight|detail|amenit|syllabus|summary)/.test(k)) {
    return "details";
  }
  return "custom";
}

function lookupAttributeValue(
  item: ExtractedItem,
  col: DynamicTableColumn,
  isSingleDetailsCol: boolean
): { primary: string | null; secondary: string | null } {
  const attrMatch = item.attributes?.find(
    (a) => a.key.trim().toLowerCase() === col.key.trim().toLowerCase()
  );
  if (attrMatch?.value?.trim()) {
    return {
      primary: attrMatch.value.trim(),
      secondary:
        col.kind === "details" && isSingleDetailsCol
          ? [item.rating ? `Rating: ${item.rating}` : null, item.deliveryOrTimeline]
              .filter(Boolean)
              .join(" · ") || null
          : null,
    };
  }

  switch (col.kind) {
    case "price":
      return { primary: getEffectiveItemPrice(item), secondary: null };
    case "location":
      return { primary: getEffectiveItemLocation(item), secondary: null };
    case "rating":
      return { primary: item.rating?.trim() || null, secondary: null };
    case "timeline":
      return { primary: item.deliveryOrTimeline?.trim() || null, secondary: null };
    case "details": {
      const primary = item.specifications?.trim() || item.details?.trim() || null;
      const secondary = isSingleDetailsCol
        ? [item.rating ? `Rating: ${item.rating}` : null, item.deliveryOrTimeline]
            .filter(Boolean)
            .join(" · ") || null
        : null;
      return { primary, secondary };
    }
    default: {
      const k = col.key.toLowerCase();
      if (/(type|variant|mode)/.test(k)) {
        return { primary: item.variant?.trim() || null, secondary: null };
      }
      if (/(company|employer|brand|seller|provider|org)/.test(k)) {
        return {
          primary: item.sellerOrOrganization?.trim() || item.subtitle?.trim() || null,
          secondary: null,
        };
      }
      return { primary: null, secondary: null };
    }
  }
}

/**
 * Resolves comparison table columns, headers, and summary metric labels dynamically
 * from backend metadata when present, with full domain-aware inference for saved
 * or progressive tasks across internships, jobs, shopping, hotels, courses, and more.
 */
export function resolveDynamicComparisonTable(
  task: Task,
  items: ExtractedItem[]
): ResolvedComparisonTable {
  const extracted = task.result?.extractedData ?? null;
  const preset = inferTaskDomain(task, items);

  const optionHeader =
    extracted?.optionColumnLabel?.trim() || preset.optionHeader;

  const hasValidPrices = items.some((i) => Boolean(getEffectiveItemPrice(i)));
  const hasLocations = items.some((i) => Boolean(getEffectiveItemLocation(i)));
  const hasSpecsOrDetails = items.some((i) =>
    Boolean(i.specifications?.trim() || i.details?.trim())
  );
  const hasTimeline = items.some((i) => Boolean(i.deliveryOrTimeline?.trim()));
  const hasRating = items.some((i) => Boolean(i.rating?.trim()));

  const columns: DynamicTableColumn[] = [];
  const backendColumns = extracted?.comparisonColumns ?? null;

  if (Array.isArray(backendColumns) && backendColumns.length > 0) {
    const seen = new Set<string>();
    for (const rawCol of backendColumns) {
      const key = rawCol.key?.trim();
      let label = rawCol.label?.trim();
      if (!key || !label) continue;
      const norm = key.toLowerCase();
      if (RESERVED_COL_NAMES.has(norm) || RESERVED_COL_NAMES.has(label.toLowerCase())) {
        continue;
      }
      if (seen.has(norm)) continue;

      let kind = classifyColumnKind(key, label);
      // Defensive guard: never show a misleading "Price" header when zero values look monetary
      if (kind === "price" && !hasValidPrices && hasLocations) {
        label = "Location";
        kind = "location";
      }

      const candidate: DynamicTableColumn = {
        key,
        label,
        kind,
        emphasize: kind === "price" || kind === "location",
      };

      const hasValues = items.some((item) => {
        const val = lookupAttributeValue(item, candidate, true);
        return Boolean(val.primary || val.secondary);
      });
      if (!hasValues) continue;

      seen.add(norm);
      columns.push(candidate);
      if (columns.length >= 4) break;
    }
  }

  if (columns.length === 0) {
    if (hasValidPrices) {
      columns.push({
        key: "price",
        label: preset.priceHeader,
        kind: "price",
        emphasize: true,
      });
    }
    if (hasLocations) {
      columns.push({
        key: "location",
        label: "Location",
        kind: "location",
        emphasize: !hasValidPrices,
      });
    }
    if (hasSpecsOrDetails) {
      columns.push({
        key: "details",
        label: preset.detailsHeader,
        kind: "details",
      });
    } else if (hasTimeline) {
      columns.push({
        key: "timeline",
        label: preset.domain === "jobs" ? "Posted / Mode" : "Timeline",
        kind: "timeline",
      });
    }
    if (
      hasRating &&
      columns.length < 4 &&
      !/rating/i.test(columns.map((c) => c.label).join(" "))
    ) {
      columns.push({ key: "rating", label: "Rating", kind: "rating" });
    }
    if (columns.length === 0) {
      columns.push({ key: "details", label: "Details", kind: "details" });
    }
  }

  const hasSeparateTimelineOrRating = columns.some(
    (c) => c.kind === "timeline" || c.kind === "rating"
  );
  const detailsColumnsCount = columns.filter((c) => c.kind === "details").length;

  const getCellValue = (item: ExtractedItem, col: DynamicTableColumn) => {
    const isSingleDetails =
      col.kind === "details" &&
      detailsColumnsCount === 1 &&
      !hasSeparateTimelineOrRating;
    return lookupAttributeValue(item, col, isSingleDetails);
  };

  const metricUnit =
    extracted?.comparisonMetrics?.metricLabel?.trim() || preset.metricUnit;
  const spreadLabel =
    metricUnit === "Price"
      ? "Price Difference"
      : `${metricUnit} Spread`;

  const rawDiff = extracted?.comparisonMetrics?.priceDifferenceSummary ?? "";
  const isNoPriceBoilerplate =
    /fewer than 2 verified numeric/i.test(rawDiff) ||
    /cannot compute price spread/i.test(rawDiff);
  const showSpreadSummary =
    Boolean(rawDiff) &&
    !(isNoPriceBoilerplate && !hasValidPrices && preset.domain !== "ecommerce");

  return {
    optionHeader,
    columns,
    getCellValue,
    metricLabels: {
      unit: metricUnit,
      spreadLabel,
      showSpreadSummary,
    },
  };
}
