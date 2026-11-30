import { generateStructuredJson } from "./geminiService.js";
import { ExtractedDataSchema } from "../schemas/taskSchemas.js";
import { sanitizePreferencesForPrompt } from "./approvalService.js";

const EXTRACTOR_SYSTEM_PROMPT = `
You are the Universal Data Extraction, Comparison & Verification engine of WebPilot AI.
Given observed multi-site webpage snapshots, execution cycles, approval status, and user instruction, produce a verified structured result matching ExtractedDataSchema.

Rules:
- Choose resultMode:
  * "comparison" when comparing products, internships/jobs, hotels, courses, services, or multi-option listings.
  * "application" when the task involved selecting an opportunity/service, filling a form/application/registration/booking, or submitting after approval.
  * "general" for single-page extraction, verification, or simple navigation tasks.
- When resultMode is "comparison", dynamically design optionColumnLabel and comparisonColumns (2 to 4 columns) specifically for the user's task domain, and fill matching values in each item's attributes array:
  * Jobs / Internships: optionColumnLabel = "Role & Company", comparisonColumns = e.g. [{key:"location",label:"Location"}, {key:"stipend",label:"Stipend / Pay"}, {key:"skills",label:"Stack & Role"}, {key:"posted",label:"Posted / Duration"}] (omit stipend column if no compensation is listed).
  * Products / Electronics / Shopping: optionColumnLabel = "Product / Model", comparisonColumns = e.g. [{key:"price",label:"Price"}, {key:"specs",label:"Specs & Variant"}, {key:"rating",label:"Rating & Delivery"}].
  * Hotels / Stays: optionColumnLabel = "Hotel / Property", comparisonColumns = e.g. [{key:"price",label:"Price / Night"}, {key:"location",label:"Location"}, {key:"rating",label:"Rating & Amenities"}].
  * Courses / Education: optionColumnLabel = "Course & Platform", comparisonColumns = e.g. [{key:"fee",label:"Fee"}, {key:"duration",label:"Duration & Level"}, {key:"rating",label:"Rating"}].
  * Choose any custom domain-appropriate columns when comparing other categories (flights, colleges, SaaS tools, rentals, etc.), excluding Rank, Option, Status, and Website (rendered separately).
- NEVER put city names, states, locations, dates, or non-monetary text inside "price" (locations belong in "locationOrContext" and attributes with key "location").
- Extract ONLY information explicitly present in Observed Page Data, Cycles, or Agent Summary.
- NEVER fabricate prices, numericPrices, URLs, availability, ratings, delivery info, or seller names.
- Provide the EXACT direct listing/product URL in sourceUrl when observed (not a generic homepage or search engine URL unless no item page existed; set sourceUrl to null if unverified).
- Deduplicate identical items across websites and report duplicatesRemovedCount in comparisonMetrics.
- Clearly distinguish product variants (storage, RAM, color, edition) or job details (stipend, duration, mode).
- Mark closed/expired/out-of-stock/missing items via verificationStatus ("unavailable", "outdated", "unverified", or "verified") and list gaps in unavailableOrUnverifiedNotes.
- Rank items cleanly (rank: 1, 2, 3...) with concise evidence-based rankReason tied to the user's requirements.
- Never claim an option is cheapest or best unless >= 2 verified options/prices were actually compared.
- When resultMode is "application", populate applicationReport accurately (selectedOpportunity, selectedUrl, extractedRequirements, formFillingStatus, approvalStatus, submissionConfirmation) without inventing unexecuted submissions.
- Return JSON matching the requested schema only.
`.trim();

const RESERVED_COLUMN_KEYS = new Set([
  "rank",
  "option",
  "title",
  "website",
  "link",
  "url",
  "source",
  "status",
]);

function looksMonetaryOrFree(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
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

function sanitizeAttributesList(rawAttrs) {
  if (!Array.isArray(rawAttrs)) return null;
  const seen = new Set();
  const clean = [];
  for (const entry of rawAttrs) {
    if (!entry || typeof entry.key !== "string") continue;
    const key = entry.key.trim();
    const val = typeof entry.value === "string" ? entry.value.trim() : null;
    if (!key || !val) continue;
    const normKey = key.toLowerCase();
    if (seen.has(normKey)) continue;
    seen.add(normKey);
    clean.push({ key, value: val });
  }
  return clean.length > 0 ? clean : null;
}

function inferDomainComparisonPreset({ instruction = "", understanding = null, items = [] }) {
  const haystack = [
    instruction,
    understanding?.goal ?? "",
    understanding?.entities?.topic ?? "",
    ...(Array.isArray(understanding?.comparisonCriteria) ? understanding.comparisonCriteria : []),
    ...items.slice(0, 5).map((i) => `${i.title ?? ""} ${i.details ?? ""} ${i.specifications ?? ""}`),
  ]
    .join(" ")
    .toLowerCase();

  if (/\b(intern|internship|job|hiring|opening|co-op|recruit|career|developer|engineer|stipend|salary)\b/.test(haystack)) {
    return {
      domain: "jobs",
      optionColumnLabel: "Role & Company",
      metricLabel: "Stipend",
      priceColumnLabel: "Stipend / Pay",
      detailsColumnLabel: "Stack & Timeline",
    };
  }
  if (/\b(hotel|resort|hostel|stay|airbnb|villa|apartment|flat|rent|bhk|accommodation)\b/.test(haystack)) {
    return {
      domain: "hotels",
      optionColumnLabel: "Property",
      metricLabel: /\brent|bhk|flat|apartment\b/.test(haystack) ? "Monthly Rent" : "Price / Night",
      priceColumnLabel: /\brent|bhk|flat|apartment\b/.test(haystack) ? "Rent / Price" : "Price / Night",
      detailsColumnLabel: "Amenities & Rating",
    };
  }
  if (/\b(course|bootcamp|certification|tutorial|udemy|coursera|degree|college|university)\b/.test(haystack)) {
    return {
      domain: "courses",
      optionColumnLabel: "Course & Provider",
      metricLabel: "Fee",
      priceColumnLabel: "Fee / Tuition",
      detailsColumnLabel: "Duration & Rating",
    };
  }
  if (/\b(flight|airline|train|bus|ticket|route)\b/.test(haystack)) {
    return {
      domain: "travel",
      optionColumnLabel: "Carrier / Route",
      metricLabel: "Fare",
      priceColumnLabel: "Fare",
      detailsColumnLabel: "Timing & Details",
    };
  }
  return {
    domain: "ecommerce",
    optionColumnLabel: items.some((i) => i.numericPrice !== null || i.price) ? "Product / Option" : "Option",
    metricLabel: "Price",
    priceColumnLabel: "Price",
    detailsColumnLabel: items.some((i) => i.rating || i.specifications) ? "Specs & Rating" : "Details",
  };
}

function getItemValueForColumnKey(item, colKey, colLabel = "") {
  const k = `${colKey} ${colLabel}`.toLowerCase();
  if (Array.isArray(item.attributes)) {
    const matched = item.attributes.find(
      (a) => a.key.trim().toLowerCase() === colKey.trim().toLowerCase()
    );
    if (matched?.value) return matched.value;
  }
  if (/(price|stipend|salary|fee|cost|rent|fare|pay)/.test(k)) return item.price || null;
  if (/(location|city|area|region|remote|address|place)/.test(k)) return item.locationOrContext || null;
  if (/(rating|review|score|star)/.test(k)) return item.rating || null;
  if (/(posted|timeline|duration|delivery|date|deadline|schedule)/.test(k)) {
    return item.deliveryOrTimeline || null;
  }
  if (/(availability|stock|open)/.test(k)) return item.availability || null;
  if (/(spec|skill|stack|feature|highlight|detail|amenit|syllabus|summary)/.test(k)) {
    return item.specifications || item.details || null;
  }
  if (/(variant|type|mode|format|edition)/.test(k)) return item.variant || null;
  return null;
}

function resolveComparisonColumnsForBackend(rawColumns, items, preset) {
  const cleaned = [];
  const seenKeys = new Set();

  if (Array.isArray(rawColumns)) {
    for (const col of rawColumns) {
      if (!col?.key || !col?.label) continue;
      const key = col.key.trim();
      const label = col.label.trim();
      const norm = key.toLowerCase();
      if (!key || !label || RESERVED_COLUMN_KEYS.has(norm) || RESERVED_COLUMN_KEYS.has(label.toLowerCase())) {
        continue;
      }
      if (seenKeys.has(norm)) continue;
      const hasAnyValue = items.some((it) => Boolean(getItemValueForColumnKey(it, key, label)));
      if (!hasAnyValue) continue;
      seenKeys.add(norm);
      cleaned.push({ key, label });
      if (cleaned.length >= 4) break;
    }
  }

  if (cleaned.length > 0) {
    return cleaned;
  }

  const fallback = [];
  if (items.some((i) => Boolean(i.price))) {
    fallback.push({ key: "price", label: preset.priceColumnLabel });
  }
  if (items.some((i) => Boolean(i.locationOrContext))) {
    fallback.push({ key: "location", label: "Location" });
  }
  if (items.some((i) => Boolean(i.specifications || i.details))) {
    fallback.push({ key: "details", label: preset.detailsColumnLabel });
  } else if (items.some((i) => Boolean(i.deliveryOrTimeline))) {
    fallback.push({ key: "timeline", label: preset.domain === "jobs" ? "Posted / Mode" : "Timeline" });
  }
  if (items.some((i) => Boolean(i.rating)) && fallback.length < 4 && !/rating/i.test(preset.detailsColumnLabel)) {
    fallback.push({ key: "rating", label: "Rating" });
  }
  return fallback.length > 0 ? fallback.slice(0, 4) : [{ key: "details", label: "Details" }];
}

function sanitizeHttpUrl(value) {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }

  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

function isLikelyGenericHomeOrSearchUrl(urlString) {
  if (!urlString) return false;
  try {
    const parsed = new URL(urlString);
    const pathClean = parsed.pathname.replace(/\/+$/, "");
    const host = parsed.hostname.toLowerCase();
    if (
      host.includes("duckduckgo.com") ||
      host.includes("google.") ||
      host.includes("bing.com")
    ) {
      return true;
    }
    return pathClean === "" && !parsed.search;
  } catch {
    return false;
  }
}

function normalizeDedupeToken(str) {
  return String(str ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Normalizes, deduplicates, verifies URLs/prices, and validates extracted data
 * against ExtractedDataSchema while enforcing user constraints like maxResults.
 */
export function validateExtractedData(rawPayload, preferences = {}, context = {}) {
  const preparedPayload = {
    ...(rawPayload ?? {}),
    optionColumnLabel: rawPayload?.optionColumnLabel ?? null,
    comparisonColumns: rawPayload?.comparisonColumns ?? null,
    comparisonMetrics: rawPayload?.comparisonMetrics
      ? {
          ...rawPayload.comparisonMetrics,
          metricLabel: rawPayload.comparisonMetrics.metricLabel ?? null,
        }
      : null,
    items: Array.isArray(rawPayload?.items)
      ? rawPayload.items.map((item) => ({
          ...item,
          attributes: item?.attributes ?? null,
        }))
      : [],
  };

  const parsed = ExtractedDataSchema.parse(preparedPayload);

  const maxResults =
    typeof preferences.maxResults === "number" && preferences.maxResults > 0
      ? Math.floor(preferences.maxResults)
      : null;

  const extraNotes = Array.isArray(parsed.unavailableOrUnverifiedNotes)
    ? [...parsed.unavailableOrUnverifiedNotes]
    : [];

  const seenUrls = new Set();
  const seenKeys = new Set();
  const dedupedItems = [];
  let autoRemoved = 0;

  for (const item of parsed.items) {
    const cleanUrl = sanitizeHttpUrl(item.sourceUrl);
    const cleanTitle = item.title.trim();
    const cleanVariant = item.variant?.trim() || null;
    const cleanSeller = item.sellerOrOrganization?.trim() || null;
    const urlNorm = cleanUrl ? cleanUrl.replace(/\/+$/, "").toLowerCase() : null;
    const compositeKey = [
      normalizeDedupeToken(cleanTitle),
      normalizeDedupeToken(cleanVariant),
      normalizeDedupeToken(cleanSeller || item.sourceSite),
    ].join("|");

    if ((urlNorm && seenUrls.has(urlNorm)) || (compositeKey !== "||" && seenKeys.has(compositeKey))) {
      autoRemoved += 1;
      continue;
    }
    if (urlNorm) seenUrls.add(urlNorm);
    if (compositeKey !== "||") seenKeys.add(compositeKey);

    let finalUrl = cleanUrl;
    let verificationStatus = item.verificationStatus ?? "verified";
    if (cleanUrl && isLikelyGenericHomeOrSearchUrl(cleanUrl) && parsed.resultMode === "comparison") {
      verificationStatus =
        verificationStatus === "verified" ? "unverified" : verificationStatus;
      if (
        !extraNotes.some((n) => n.includes(cleanTitle))
      ) {
        extraNotes.push(
          `"${cleanTitle}" only had a search or homepage URL (${cleanUrl}) instead of a direct item page link.`
        );
      }
      finalUrl = null;
    }

    const numericPrice =
      typeof item.numericPrice === "number" &&
      Number.isFinite(item.numericPrice) &&
      item.numericPrice >= 0
        ? item.numericPrice
        : null;

    let cleanPrice = item.price?.trim() || null;
    let cleanLocation = item.locationOrContext?.trim() || null;
    // Recover cases where a non-monetary city/location was placed in `price`
    if (cleanPrice && numericPrice === null && !looksMonetaryOrFree(cleanPrice)) {
      if (!cleanLocation) {
        cleanLocation = cleanPrice;
      }
      cleanPrice = null;
    }

    dedupedItems.push({
      ...item,
      title: cleanTitle,
      subtitle: item.subtitle?.trim() || null,
      locationOrContext: cleanLocation,
      details: item.details.trim(),
      sourceUrl: finalUrl,
      sourceSite: item.sourceSite?.trim() || null,
      price: cleanPrice,
      numericPrice,
      currency: item.currency?.trim() || null,
      variant: cleanVariant,
      specifications: item.specifications?.trim() || null,
      rating: item.rating?.trim() || null,
      availability: item.availability?.trim() || null,
      deliveryOrTimeline: item.deliveryOrTimeline?.trim() || null,
      sellerOrOrganization: cleanSeller,
      attributes: sanitizeAttributesList(item.attributes),
      rank: item.rank ?? null,
      rankReason: item.rankReason?.trim() || null,
      verificationStatus,
    });
  }

  dedupedItems.sort((a, b) => {
    const ar = a.rank ?? Number.MAX_SAFE_INTEGER;
    const br = b.rank ?? Number.MAX_SAFE_INTEGER;
    return ar - br;
  });

  const normalizedItems = (
    maxResults ? dedupedItems.slice(0, maxResults) : dedupedItems
  ).map((item, index) => ({
    ...item,
    ...(parsed.resultMode === "comparison" && item.rank === null
      ? { rank: index + 1 }
      : {}),
  }));

  const preset = inferDomainComparisonPreset({
    instruction: context.instruction ?? "",
    understanding: context.understanding ?? null,
    items: normalizedItems,
  });

  const resolvedColumns =
    parsed.resultMode === "comparison" && normalizedItems.length > 0
      ? resolveComparisonColumnsForBackend(parsed.comparisonColumns, normalizedItems, preset)
      : null;

  const resolvedOptionLabel =
    parsed.resultMode === "comparison"
      ? parsed.optionColumnLabel?.trim() || preset.optionColumnLabel
      : parsed.optionColumnLabel?.trim() || null;

  // Compute or enrich comparison price/stipend spread deterministically when verified numeric prices exist
  let comparisonMetrics = parsed.comparisonMetrics ?? null;
  if (parsed.resultMode === "comparison") {
    const priced = normalizedItems.filter(
      (it) =>
        typeof it.numericPrice === "number" &&
        it.numericPrice > 0 &&
        it.verificationStatus !== "unavailable" &&
        it.verificationStatus !== "outdated"
    );
    const totalRemoved =
      (comparisonMetrics?.duplicatesRemovedCount ?? 0) + autoRemoved;

    const metricLabel = comparisonMetrics?.metricLabel?.trim() || preset.metricLabel;
    const pricingRequested =
      preset.domain === "ecommerce" ||
      Boolean(context.understanding?.entities?.budgetOrLimit) ||
      priced.length > 0;

    if (priced.length >= 2) {
      const sortedByPrice = [...priced].sort(
        (a, b) => a.numericPrice - b.numericPrice
      );
      const low = sortedByPrice[0];
      const high = sortedByPrice[sortedByPrice.length - 1];
      const sameCurrency = low.currency && low.currency === high.currency;
      const diffText = sameCurrency
        ? `${low.currency} ${(high.numericPrice - low.numericPrice).toLocaleString()} difference between ${low.price || low.numericPrice} (${low.sourceSite || low.title}) and ${high.price || high.numericPrice} (${high.sourceSite || high.title}).`
        : `Compared ${priced.length} listings from ${low.price || low.numericPrice} to ${high.price || high.numericPrice}.`;

      comparisonMetrics = {
        bestValuePick: comparisonMetrics?.bestValuePick ?? normalizedItems[0]?.title ?? null,
        metricLabel,
        lowestPriceObserved:
          comparisonMetrics?.lowestPriceObserved ??
          `${low.price || low.numericPrice}${low.sourceSite ? ` (${low.sourceSite})` : ""}`,
        highestPriceObserved:
          comparisonMetrics?.highestPriceObserved ??
          `${high.price || high.numericPrice}${high.sourceSite ? ` (${high.sourceSite})` : ""}`,
        priceDifferenceSummary:
          comparisonMetrics?.priceDifferenceSummary || diffText,
        duplicatesRemovedCount: totalRemoved,
        rankingMethodology:
          comparisonMetrics?.rankingMethodology ??
          "Ranked by requirement match, verified availability, and observed listing data.",
      };
    } else if (comparisonMetrics || totalRemoved > 0) {
      comparisonMetrics = {
        bestValuePick: comparisonMetrics?.bestValuePick ?? null,
        metricLabel: priced.length > 0 ? metricLabel : comparisonMetrics?.metricLabel ?? null,
        lowestPriceObserved: comparisonMetrics?.lowestPriceObserved ?? null,
        highestPriceObserved: comparisonMetrics?.highestPriceObserved ?? null,
        priceDifferenceSummary:
          comparisonMetrics?.priceDifferenceSummary ??
          (pricingRequested
            ? "Fewer than 2 verified numeric values observed; cannot compute numeric spread."
            : null),
        duplicatesRemovedCount: totalRemoved,
        rankingMethodology: comparisonMetrics?.rankingMethodology ?? null,
      };
    }
  }

  return ExtractedDataSchema.parse({
    resultMode: parsed.resultMode ?? "general",
    summary: parsed.summary.trim(),
    optionColumnLabel: resolvedOptionLabel,
    comparisonColumns: resolvedColumns,
    items: normalizedItems,
    totalFound: normalizedItems.length,
    comparisonMetrics,
    applicationReport: parsed.applicationReport ?? null,
    unavailableOrUnverifiedNotes:
      extraNotes.length > 0 ? [...new Set(extraNotes)] : null,
    confidenceNote: parsed.confidenceNote.trim(),
  });
}

/**
 * Extracts structured, Zod-validated data from observed multi-site webpage content.
 * @param {{
 *   instruction: string,
 *   preferences?: Record<string, unknown>,
 *   understanding?: Record<string, unknown> | null,
 *   observations?: Array<{ pageUrl?: string, pageTitle?: string, snapshotText?: string }>,
 *   rawSummary?: string,
 *   cycles?: Array<Record<string, unknown>>,
 *   pendingApproval?: Record<string, unknown> | null,
 *   signal?: AbortSignal
 * }} input
 */
export async function extractStructuredData(input) {
  const observations = Array.isArray(input.observations)
    ? input.observations
    : [];
  const safePreferences = sanitizePreferencesForPrompt(input.preferences ?? {});

  const formattedObservations = observations
    .map((obs, idx) => {
      return [
        `--- Observation ${idx + 1} ---`,
        `URL: ${obs.pageUrl || "unknown"}`,
        `Title: ${obs.pageTitle || "unknown"}`,
        `Content:\n${(obs.snapshotText || "").slice(0, 14000)}`,
      ].join("\n");
    })
    .join("\n\n");

  const compactCycles = Array.isArray(input.cycles)
    ? input.cycles.slice(-20).map((c) => ({
        cycle: c.cycle,
        action: c.action?.tool,
        observedUrl: c.observedUrl,
        resultingUrl: c.resultingUrl,
        reason: c.verification?.reason,
      }))
    : [];

  const englishHint =
    typeof input.preferences?.voiceInput?.englishInstruction === "string"
      ? input.preferences.voiceInput.englishInstruction
      : typeof input.preferences?.englishInstruction === "string"
      ? input.preferences.englishInstruction
      : "";

  const prompt = `
User Instruction: "${input.instruction}"
${englishHint ? `Interpreted English Goal: "${englishHint}"` : ""}
User Preferences: ${JSON.stringify(safePreferences)}
Task Understanding: ${JSON.stringify(input.understanding ?? null)}
Pending/Resolved Approval Context: ${JSON.stringify(input.pendingApproval ?? null)}
Execution Cycles Summary: ${JSON.stringify(compactCycles)}
Agent Summary: ${input.rawSummary || "N/A"}

Observed Page Data:
${formattedObservations || "No page snapshots provided."}

Extract verified structured results matching ExtractedDataSchema.
`.trim();

  const { data, model } = await generateStructuredJson(
    prompt,
    ExtractedDataSchema,
    {
      systemInstruction: EXTRACTOR_SYSTEM_PROMPT,
      ...(input.signal ? { signal: input.signal } : {}),
    }
  );

  const validated = validateExtractedData(data, input.preferences ?? {}, {
    instruction: input.instruction,
    understanding: input.understanding ?? null,
  });

  return {
    model,
    extractedData: validated,
  };
}

/**
 * Incrementally merges and deduplicates verified quick items during an active
 * execution loop so comparison tables and live results update progressively
 * before the entire task finishes.
 */
export function buildProgressiveExtractedData(
  items = [],
  {
    understanding = null,
    preferences = {},
    unavailableNotes = [],
    completedSources = 0,
    totalSources = 0,
  } = {}
) {
  const validItems = Array.isArray(items)
    ? items.filter((it) => it && typeof it.title === "string" && it.title.trim())
    : [];

  if (validItems.length === 0 && (!Array.isArray(unavailableNotes) || unavailableNotes.length === 0)) {
    return null;
  }

  const resultMode = understanding?.requiresApplicationOrForm
    ? "application"
    : understanding?.requiresComparison || understanding?.requiresMultipleSites
    ? "comparison"
    : "general";

  const progressText =
    totalSources > 0
      ? `Live extraction progress: verified ${completedSources} of ${totalSources} source(s) (${validItems.length} item(s) collected so far).`
      : `Live extraction progress: collected ${validItems.length} verified item(s) so far.`;

  try {
    return validateExtractedData(
      {
        resultMode,
        summary: progressText,
        optionColumnLabel: null,
        comparisonColumns: null,
        items: validItems,
        totalFound: validItems.length,
        comparisonMetrics: null,
        applicationReport: null,
        unavailableOrUnverifiedNotes: unavailableNotes.length ? unavailableNotes : null,
        confidenceNote:
          "Progressive live results captured directly from visited pages; final validation completes when execution finishes.",
      },
      preferences,
      { understanding }
    );
  } catch {
    return null;
  }
}

