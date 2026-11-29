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
export function validateExtractedData(rawPayload, preferences = {}) {
  const parsed = ExtractedDataSchema.parse(rawPayload);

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

    dedupedItems.push({
      ...item,
      title: cleanTitle,
      subtitle: item.subtitle?.trim() || null,
      locationOrContext: item.locationOrContext?.trim() || null,
      details: item.details.trim(),
      sourceUrl: finalUrl,
      sourceSite: item.sourceSite?.trim() || null,
      price: item.price?.trim() || null,
      numericPrice,
      currency: item.currency?.trim() || null,
      variant: cleanVariant,
      specifications: item.specifications?.trim() || null,
      rating: item.rating?.trim() || null,
      availability: item.availability?.trim() || null,
      deliveryOrTimeline: item.deliveryOrTimeline?.trim() || null,
      sellerOrOrganization: cleanSeller,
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

  // Compute or enrich comparison price spread deterministically when verified numeric prices exist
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

    if (priced.length >= 2) {
      const sortedByPrice = [...priced].sort(
        (a, b) => a.numericPrice - b.numericPrice
      );
      const low = sortedByPrice[0];
      const high = sortedByPrice[sortedByPrice.length - 1];
      const sameCurrency = low.currency && low.currency === high.currency;
      const diffText = sameCurrency
        ? `${low.currency} ${(high.numericPrice - low.numericPrice).toLocaleString()} difference between ${low.price || low.numericPrice} (${low.sourceSite || low.title}) and ${high.price || high.numericPrice} (${high.sourceSite || high.title}).`
        : `Compared ${priced.length} priced listings from ${low.price || low.numericPrice} to ${high.price || high.numericPrice}.`;

      comparisonMetrics = {
        bestValuePick: comparisonMetrics?.bestValuePick ?? normalizedItems[0]?.title ?? null,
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
          "Ranked by requirement match, verified availability, and observed price.",
      };
    } else if (comparisonMetrics || totalRemoved > 0) {
      comparisonMetrics = {
        bestValuePick: comparisonMetrics?.bestValuePick ?? null,
        lowestPriceObserved: comparisonMetrics?.lowestPriceObserved ?? null,
        highestPriceObserved: comparisonMetrics?.highestPriceObserved ?? null,
        priceDifferenceSummary:
          comparisonMetrics?.priceDifferenceSummary ??
          "Fewer than 2 verified numeric prices observed; cannot compute price spread or claim cheapest.",
        duplicatesRemovedCount: totalRemoved,
        rankingMethodology: comparisonMetrics?.rankingMethodology ?? null,
      };
    }
  }

  return ExtractedDataSchema.parse({
    resultMode: parsed.resultMode ?? "general",
    summary: parsed.summary.trim(),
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

  const validated = validateExtractedData(data, input.preferences ?? {});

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
        items: validItems,
        totalFound: validItems.length,
        comparisonMetrics: null,
        applicationReport: null,
        unavailableOrUnverifiedNotes: unavailableNotes.length ? unavailableNotes : null,
        confidenceNote:
          "Progressive live results captured directly from visited pages; final validation completes when execution finishes.",
      },
      preferences
    );
  } catch {
    return null;
  }
}

