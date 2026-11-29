"use client";

import { memo, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Languages,
  Loader2,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { GlassButton } from "@/components/glassyui/glass-button";
import { GlassInput } from "@/components/glassyui/glass-input";
import { GlassTextarea } from "@/components/glassyui/glass-textarea";
import type { CandidateOption, Task } from "@/types/task";
import {
  APPROVAL_TASK_STATUSES,
  VERIFICATION_BADGE_STYLES,
  formatTaskDate,
} from "./taskUiHelpers";

export interface ApprovalResolveExtras {
  comment?: string;
  selectedOption?: CandidateOption | null;
  providedFields?: Record<string, string> | null;
}

interface TaskApprovalBannerProps {
  task: Task;
  isBusy?: boolean;
  onResolveApproval: (
    taskId: string,
    approved: boolean,
    extras?: ApprovalResolveExtras
  ) => Promise<void>;
}

export const TaskApprovalBanner = memo(function TaskApprovalBanner({
  task,
  isBusy = false,
  onResolveApproval,
}: TaskApprovalBannerProps) {
  const [selectedOption, setSelectedOption] = useState<CandidateOption | null>(
    null
  );
  const [providedFields, setProvidedFields] = useState<Record<string, string>>(
    {}
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [submittingDecision, setSubmittingDecision] = useState<
    "approve" | "reject" | null
  >(null);

  if (!APPROVAL_TASK_STATUSES.has(task.status) || !task.pendingApproval) {
    return null;
  }

  const pa = task.pendingApproval;
  const candidates = pa.candidateOptions ?? [];
  const missingFields = pa.missingFields ?? [];
  const activeSelectedOption = selectedOption ?? candidates[0] ?? null;
  const profileDefaults = (task.preferences?.userProfile ?? {}) as Record<
    string,
    string | undefined
  >;

  const approveButtonLabel =
    pa.approvalKind === "select_option"
      ? "Approve Choice & Continue"
      : pa.approvalKind === "provide_details"
      ? "Submit Details & Continue"
      : "Approve & Submit";

  const handleApprove = async () => {
    if (isBusy || submittingDecision) return;
    setLocalError(null);

    const mergedFields: Record<string, string> = {};
    for (const mf of missingFields) {
      const val = (
        providedFields[mf.key] ??
        profileDefaults[mf.key] ??
        ""
      ).trim();
      if (mf.required && !val) {
        setLocalError(`Please provide required detail: ${mf.label}`);
        return;
      }
      if (val) {
        mergedFields[mf.key] = val;
      }
    }

    if (
      pa.approvalKind === "select_option" &&
      candidates.length > 0 &&
      !activeSelectedOption
    ) {
      setLocalError("Please select an option to proceed.");
      return;
    }

    setSubmittingDecision("approve");
    try {
      await onResolveApproval(task.id, true, {
        ...(activeSelectedOption
          ? { selectedOption: activeSelectedOption }
          : {}),
        ...(Object.keys(mergedFields).length > 0
          ? { providedFields: mergedFields }
          : {}),
      });
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Failed to submit approval."
      );
    } finally {
      setSubmittingDecision(null);
    }
  };

  const handleReject = async () => {
    if (isBusy || submittingDecision) return;
    setLocalError(null);
    setSubmittingDecision("reject");
    try {
      await onResolveApproval(task.id, false);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Failed to reject approval."
      );
    } finally {
      setSubmittingDecision(null);
    }
  };

  return (
    <div
      data-hitl-panel="true"
      className="rounded-xl border border-orange-400/45 bg-orange-950/60 p-4 text-orange-50 shadow-[0_8px_24px_-12px_rgba(234,88,12,0.35)]"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-100">
            <ShieldAlert className="h-4 w-4 shrink-0 text-orange-300" />
            <span>
              {pa.approvalKind === "select_option"
                ? "Select Opportunity / Option to Proceed"
                : pa.approvalKind === "provide_details"
                ? "Missing Information Required Before Form Fill"
                : "Pending Form / Checkout Approval Required"}
            </span>
          </p>
          <p className="text-xs leading-relaxed text-orange-100/90">
            {pa.reason}
          </p>
          <p className="font-mono text-[11px] text-orange-200">
            Next Action: {pa.action.tool} · Requested{" "}
            {formatTaskDate(pa.requestedAt)}
          </p>

          {localError && (
            <div className="rounded-lg border border-red-400/45 bg-red-950/60 px-3 py-1.5 text-[11px] font-medium text-red-100">
              {localError}
            </div>
          )}

          {candidates.length > 0 && (
            <div className="mt-2 space-y-2 rounded-lg border border-orange-400/35 bg-black/35 p-3">
              <p className="text-[11px] font-semibold text-[#FAF5F0]">
                Select one option to open and prepare:
              </p>
              <div className="space-y-1.5">
                {candidates.map((opt) => {
                  const isSelected = activeSelectedOption?.id === opt.id;
                  return (
                    <label
                      key={opt.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition-colors ${
                        isSelected
                          ? "border-amber-400/70 bg-amber-500/20"
                          : "border-white/18 bg-white/[0.06] hover:bg-white/[0.12]"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`option-${task.id}`}
                        checked={isSelected}
                        onChange={() => setSelectedOption(opt)}
                        className="mt-0.5 accent-amber-400"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#FAF5F0]">
                            {opt.title}
                          </span>
                          {opt.url && (
                            <a
                              href={opt.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-amber-300 hover:underline"
                            >
                              <span>Inspect</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        {(opt.source || opt.locationOrPrice) && (
                          <p className="text-[11px] text-[#DFCBB8]">
                            {[opt.source, opt.locationOrPrice]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                        <p className="text-[11px] text-[#F3E5D8]">
                          {opt.summary}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {missingFields.length > 0 && (
            <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-orange-400/35 bg-black/35 p-3 sm:grid-cols-2">
              <p className="text-[11px] font-semibold text-[#FAF5F0] sm:col-span-2">
                Provide required details (never fabricated):
              </p>
              {missingFields.map((mf) => {
                const currentVal =
                  providedFields[mf.key] ?? profileDefaults[mf.key] ?? "";
                const onFieldChange = (value: string) =>
                  setProvidedFields((prev) => ({
                    ...prev,
                    [mf.key]: value,
                  }));

                return (
                  <label
                    key={mf.key}
                    className={`space-y-1 text-[11px] ${
                      mf.fieldType === "textarea" ? "sm:col-span-2" : ""
                    }`}
                  >
                    <span className="font-medium text-[#F5E6D8]">
                      {mf.label}
                      {mf.required && (
                        <span className="ml-0.5 text-red-300">*</span>
                      )}
                    </span>
                    {mf.fieldType === "textarea" ? (
                      <GlassTextarea
                        rows={2}
                        value={currentVal}
                        onChange={(e) => onFieldChange(e.target.value)}
                        className="rounded-lg border-white/22 bg-black/45 px-2.5 py-1.5 text-xs text-[#FAF5F0] focus:border-amber-400"
                      />
                    ) : (
                      <GlassInput
                        type={mf.fieldType}
                        value={currentVal}
                        onChange={(e) => onFieldChange(e.target.value)}
                        className="rounded-lg border-white/22 bg-black/45 px-2.5 py-1.5 text-xs text-[#FAF5F0] focus:border-amber-400"
                      />
                    )}
                  </label>
                );
              })}
            </div>
          )}

          {pa.filledFieldsPreview && pa.filledFieldsPreview.length > 0 && (
            <div className="mt-2 rounded-lg border border-orange-400/35 bg-black/35 p-2.5">
              <p className="text-[11px] font-semibold text-[#FAF5F0]">
                Filled Form Values Preview:
              </p>
              <ul className="mt-1 space-y-0.5 text-[11px] text-[#F3E5D8]">
                {pa.filledFieldsPreview.map((field, idx) => (
                  <li key={`${field.name}-${idx}`}>
                    <span className="font-medium text-[#FAF5F0]">
                      {field.name}:
                    </span>{" "}
                    {field.value}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy || submittingDecision !== null}
            onClick={handleApprove}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-700/90 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-600 disabled:opacity-60"
          >
            {submittingDecision === "approve" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>{approveButtonLabel}</span>
          </button>

          <GlassButton
            type="button"
            size="sm"
            variant="soft"
            lens={false}
            disabled={isBusy || submittingDecision !== null}
            onClick={handleReject}
            className="inline-flex items-center gap-1 rounded-lg border border-red-400/45 bg-red-500/20 px-3 py-2 text-xs font-semibold !text-red-100"
          >
            {submittingDecision === "reject" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <X className="h-3.5 w-3.5" />
            )}
            <span>Reject</span>
          </GlassButton>
        </div>
      </div>
    </div>
  );
});

export const ExtractedResultsBlock = memo(function ExtractedResultsBlock({
  task,
  compact = false,
}: {
  task: Task;
  compact?: boolean;
}) {
  const extracted = task.result?.extractedData ?? null;
  if (!extracted && !task.result?.summary) {
    return (
      <div className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-6 text-center text-xs text-[#DFCBB8]">
        No structured results extracted yet. Results stream here automatically as
        verified pages complete.
      </div>
    );
  }

  const items = extracted?.items ?? [];
  const visibleItems = compact ? items.slice(0, 5) : items;

  return (
    <div className="space-y-4 text-xs text-[#FAF5F0]">
      {task.preferences?.voiceInput && !compact && (
        <div className="rounded-xl border border-white/18 bg-white/[0.06] px-3.5 py-2.5 text-[11px]">
          <p className="inline-flex items-center gap-1.5 font-semibold text-[#FAF5F0]">
            <Languages className="h-3.5 w-3.5 text-amber-300" />
            <span>
              Voice Instruction ({task.preferences.voiceInput.detectedLanguage})
            </span>
          </p>
          <p className="mt-0.5 text-[#DFCBB8]">
            English Goal:{" "}
            <span className="text-[#FAF5F0]">
              {task.preferences.voiceInput.englishInstruction}
            </span>
          </p>
        </div>
      )}

      {task.result?.summary && (
        <div className="rounded-xl border border-white/16 bg-white/[0.05] p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F4D6BC]">
            Execution Summary
          </p>
          <p className="mt-1 leading-relaxed text-[#FAF5F0]">
            {task.result.summary}
          </p>
        </div>
      )}

      {extracted?.applicationReport && (
        <div className="space-y-2 rounded-xl border border-white/18 bg-white/[0.06] p-3.5">
          <p className="inline-flex items-center gap-1.5 font-semibold text-[#FAF5F0]">
            <FileCheck2 className="h-4 w-4 text-amber-300" />
            <span>Application &amp; Form Workflow Status</span>
          </p>
          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {extracted.applicationReport.selectedOpportunity && (
              <div>
                <dt className="text-[11px] text-[#DFCBB8]">
                  Selected Opportunity
                </dt>
                <dd className="font-medium text-[#FAF5F0]">
                  {extracted.applicationReport.selectedOpportunity}
                  {extracted.applicationReport.selectedUrl && (
                    <a
                      href={extracted.applicationReport.selectedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] text-amber-300 hover:underline"
                    >
                      <span>Open</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </dd>
              </div>
            )}
            {extracted.applicationReport.approvalStatus && (
              <div>
                <dt className="text-[11px] text-[#DFCBB8]">Approval Status</dt>
                <dd className="font-medium text-[#FAF5F0]">
                  {extracted.applicationReport.approvalStatus}
                </dd>
              </div>
            )}
            {extracted.applicationReport.formFillingStatus && (
              <div className="sm:col-span-2">
                <dt className="text-[11px] text-[#DFCBB8]">
                  Form Filling Status
                </dt>
                <dd className="text-[#FAF5F0]">
                  {extracted.applicationReport.formFillingStatus}
                </dd>
              </div>
            )}
            {extracted.applicationReport.submissionConfirmation && (
              <div className="sm:col-span-2">
                <dt className="text-[11px] text-[#DFCBB8]">
                  Submission Confirmation
                </dt>
                <dd className="font-medium text-emerald-300">
                  {extracted.applicationReport.submissionConfirmation}
                </dd>
              </div>
            )}
          </dl>
          {extracted.applicationReport.extractedRequirements &&
            extracted.applicationReport.extractedRequirements.length > 0 && (
              <div>
                <p className="text-[11px] font-medium text-[#DFCBB8]">
                  Extracted Requirements:
                </p>
                <ul className="mt-1 list-inside list-disc space-y-0.5 text-[11px] text-[#FAF5F0]">
                  {extracted.applicationReport.extractedRequirements.map(
                    (req, idx) => (
                      <li key={`${req}-${idx}`}>{req}</li>
                    )
                  )}
                </ul>
              </div>
            )}
        </div>
      )}

      {extracted &&
        visibleItems.length > 0 &&
        (extracted.resultMode === "comparison" ||
          Boolean(extracted.comparisonMetrics)) && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[#F4D6BC]">
                Multi-Source Ranked Comparison ({extracted.totalFound})
              </p>
              {typeof extracted.comparisonMetrics?.duplicatesRemovedCount ===
                "number" &&
                extracted.comparisonMetrics.duplicatesRemovedCount > 0 && (
                  <span className="rounded-full border border-white/20 bg-white/[0.08] px-2.5 py-0.5 text-[11px] text-[#DFCBB8]">
                    {extracted.comparisonMetrics.duplicatesRemovedCount}{" "}
                    duplicate(s) removed
                  </span>
                )}
            </div>

            {extracted.comparisonMetrics && !compact && (
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-white/18 bg-white/[0.06] p-3 sm:grid-cols-3">
                {extracted.comparisonMetrics.bestValuePick && (
                  <div>
                    <p className="inline-flex items-center gap-1 text-[11px] text-[#DFCBB8]">
                      <Award className="h-3.5 w-3.5 text-amber-300" />
                      <span>Top Ranked Option</span>
                    </p>
                    <p className="mt-0.5 font-semibold text-[#FAF5F0]">
                      {extracted.comparisonMetrics.bestValuePick}
                    </p>
                  </div>
                )}
                {extracted.comparisonMetrics.lowestPriceObserved && (
                  <div>
                    <p className="text-[11px] text-[#DFCBB8]">
                      Lowest Verified Price
                    </p>
                    <p className="mt-0.5 font-semibold text-emerald-300">
                      {extracted.comparisonMetrics.lowestPriceObserved}
                    </p>
                  </div>
                )}
                {extracted.comparisonMetrics.highestPriceObserved && (
                  <div>
                    <p className="text-[11px] text-[#DFCBB8]">
                      Highest Verified Price
                    </p>
                    <p className="mt-0.5 font-semibold text-[#FAF5F0]">
                      {extracted.comparisonMetrics.highestPriceObserved}
                    </p>
                  </div>
                )}
                {extracted.comparisonMetrics.priceDifferenceSummary && (
                  <p className="text-[11px] text-[#FAF5F0] sm:col-span-3">
                    <strong>Price Comparison:</strong>{" "}
                    {extracted.comparisonMetrics.priceDifferenceSummary}
                  </p>
                )}
                {extracted.comparisonMetrics.rankingMethodology && (
                  <p className="text-[11px] text-[#DFCBB8] sm:col-span-3">
                    <strong>Ranking Basis:</strong>{" "}
                    {extracted.comparisonMetrics.rankingMethodology}
                  </p>
                )}
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-white/18 bg-black/30">
              <table className="min-w-full divide-y divide-white/12 text-left text-[11px]">
                <thead className="bg-white/[0.08] text-[#F4D6BC]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Rank</th>
                    <th className="px-3 py-2 font-semibold">Item / Variant</th>
                    <th className="px-3 py-2 font-semibold">Price / Value</th>
                    <th className="px-3 py-2 font-semibold">
                      Specs, Rating &amp; Delivery
                    </th>
                    <th className="px-3 py-2 font-semibold">Source &amp; Link</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/12">
                  {visibleItems.map((item, idx) => {
                    const verStatus = item.verificationStatus ?? "verified";
                    const verBadge =
                      VERIFICATION_BADGE_STYLES[verStatus] ??
                      VERIFICATION_BADGE_STYLES.verified;

                    return (
                      <tr
                        key={`${item.title}-${idx}`}
                        className="align-top hover:bg-white/[0.05]"
                      >
                        <td className="px-3 py-2.5 font-mono font-semibold text-amber-300">
                          #{item.rank ?? idx + 1}
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-[#FAF5F0]">
                            {item.title}
                          </p>
                          {(item.variant ||
                            item.sellerOrOrganization ||
                            item.subtitle) && (
                            <p className="mt-0.5 text-[#DFCBB8]">
                              {[
                                item.variant,
                                item.sellerOrOrganization || item.subtitle,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}
                          {item.rankReason && (
                            <p className="mt-1 text-[#F3E5D8]">
                              {item.rankReason}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-[#FAF5F0]">
                            {item.price || item.locationOrContext || "Unverified"}
                          </p>
                          <span
                            className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize ${verBadge}`}
                          >
                            {verStatus}
                          </span>
                          {item.availability && (
                            <p className="mt-1 text-[#DFCBB8]">
                              {item.availability}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[#F3E5D8]">
                          <p>{item.specifications || item.details}</p>
                          {(item.rating || item.deliveryOrTimeline) && (
                            <p className="mt-1 text-[#DFCBB8]">
                              {[
                                item.rating ? `Rating: ${item.rating}` : null,
                                item.deliveryOrTimeline,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="text-[#F3E5D8]">
                            {item.sourceSite ||
                              item.sellerOrOrganization ||
                              "Observed Source"}
                          </p>
                          {item.sourceUrl ? (
                            <a
                              href={item.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 inline-flex items-center gap-1 font-medium text-amber-300 hover:text-amber-200 hover:underline"
                            >
                              <span>Open Exact Link</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="mt-1 block text-[#C8B29F]">
                              Direct link unavailable
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

      {extracted &&
        visibleItems.length > 0 &&
        extracted.resultMode !== "comparison" &&
        !extracted.comparisonMetrics && (
          <div className="space-y-2">
            <p className="font-semibold text-[#F4D6BC]">
              Extracted &amp; Validated Results ({extracted.totalFound})
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {visibleItems.map((item, idx) => (
                <div
                  key={`${item.title}-${idx}`}
                  className="rounded-xl border border-white/18 bg-white/[0.06] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-[#FAF5F0]">{item.title}</p>
                    {item.sourceUrl && (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-amber-300 hover:text-amber-200"
                        title="Open source URL"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                  {(item.subtitle || item.price || item.locationOrContext) && (
                    <p className="mt-0.5 text-[11px] text-[#DFCBB8]">
                      {[item.subtitle, item.price, item.locationOrContext]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                  <p className="mt-1 text-[#F3E5D8]">{item.details}</p>
                </div>
              ))}
            </div>
          </div>
        )}

      {extracted?.unavailableOrUnverifiedNotes &&
        extracted.unavailableOrUnverifiedNotes.length > 0 && (
          <div className="rounded-xl border border-amber-400/45 bg-amber-950/50 p-3 text-[11px] text-amber-100">
            <p className="inline-flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
              <span>Unavailable / Unverified Information</span>
            </p>
            <ul className="mt-1 list-inside list-disc space-y-0.5">
              {extracted.unavailableOrUnverifiedNotes.map((note, idx) => (
                <li key={`${note}-${idx}`}>{note}</li>
              ))}
            </ul>
          </div>
        )}

      {extracted?.confidenceNote && !compact && (
        <p className="text-[11px] text-[#DFCBB8]">
          <strong className="text-[#FAF5F0]">Verification Note:</strong>{" "}
          {extracted.confidenceNote}
        </p>
      )}
    </div>
  );
});

export const ExecutionPlanBlock = memo(function ExecutionPlanBlock({
  task,
}: {
  task: Task;
}) {
  if (!task.plan && !task.understanding) {
    return (
      <div className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-6 text-center text-xs text-[#DFCBB8]">
        Execution plan will appear once Gemini analyzes your request.
      </div>
    );
  }

  const completedIdx =
    task.status === "completed"
      ? task.plan?.steps.length ?? 0
      : task.progress?.completedSteps ?? 0;

  return (
    <div className="space-y-4 text-xs">
      {task.understanding && (
        <div className="rounded-xl border border-white/18 bg-white/[0.06] p-3.5">
          <p className="inline-flex items-center gap-1.5 font-semibold text-[#F4D6BC]">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>Task Understanding</span>
          </p>
          <p className="mt-1.5 text-[#FAF5F0]">{task.understanding.goal}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded-full border border-white/20 bg-white/[0.08] px-2.5 py-0.5 text-[#FAF5F0]">
              Mode: {task.understanding.workflowMode || task.understanding.taskType}
            </span>
            {task.understanding.requiresMultipleSites && (
              <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-2.5 py-0.5 text-amber-100">
                Multi-Site Research
              </span>
            )}
            {task.understanding.requiresComparison && (
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 text-emerald-100">
                Ranked Comparison
              </span>
            )}
            {task.understanding.requiresApplicationOrForm && (
              <span className="rounded-full border border-orange-400/45 bg-orange-500/20 px-2.5 py-0.5 text-orange-100">
                HITL Form Workflow
              </span>
            )}
          </div>
        </div>
      )}

      {task.plan && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-[#F4D6BC]">
              Execution Steps ({task.plan.steps.length})
            </p>
            <span className="text-[11px] text-[#DFCBB8]">
              Strategy: {task.plan.strategy}
            </span>
          </div>
          <ol className="space-y-2">
            {task.plan.steps.map((step, idx) => {
              const isDone = idx < completedIdx || task.status === "completed";
              const isCurrent =
                (task.status === "running" || task.status === "paused") &&
                idx === completedIdx;

              return (
                <li
                  key={step.stepNumber}
                  className={`flex items-start gap-3 rounded-xl border p-3 ${
                    isCurrent
                      ? "border-amber-400/50 bg-amber-500/15"
                      : isDone
                      ? "border-emerald-400/35 bg-emerald-500/12"
                      : "border-white/15 bg-white/[0.04]"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      isDone
                        ? "bg-emerald-500/25 text-emerald-100"
                        : isCurrent
                        ? "bg-amber-500/30 text-amber-100"
                        : "bg-white/12 text-[#DFCBB8]"
                    }`}
                  >
                    {isDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : step.stepNumber}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] uppercase text-amber-300">
                        [{step.actionType}]
                      </span>
                      {step.requiresApproval && (
                        <span className="rounded-full border border-orange-400/45 bg-orange-500/20 px-2 py-0.5 text-[10px] text-orange-100">
                          HITL Gate
                        </span>
                      )}
                    </div>
                    <p className="text-[#FAF5F0]">{step.description}</p>
                    <p className="text-[11px] text-[#DFCBB8]">
                      Expected: {step.expectedOutcome}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
});

const INITIAL_LOG_WINDOW = 60;

export const ActivityLogsBlock = memo(function ActivityLogsBlock({
  task,
}: {
  task: Task;
}) {
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [logSearch, setLogSearch] = useState("");

  const rawLogs = useMemo(() => task.logs ?? [], [task.logs]);
  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    const list = q
      ? rawLogs.filter((l) => l.message.toLowerCase().includes(q))
      : rawLogs;
    if (!showAllLogs && list.length > INITIAL_LOG_WINDOW) {
      return list.slice(-INITIAL_LOG_WINDOW);
    }
    return list;
  }, [rawLogs, logSearch, showAllLogs]);

  if (rawLogs.length === 0) {
    return (
      <div className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-6 text-center text-xs text-[#DFCBB8]">
        No activity logs recorded for this task yet.
      </div>
    );
  }

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-[#F4D6BC]">
          Activity Logs ({rawLogs.length})
        </p>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#DFCBB8]" />
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Filter logs..."
              className="rounded-lg border border-white/18 bg-black/40 py-1 pl-8 pr-2.5 text-[11px] text-[#FAF5F0] placeholder:text-[#DEC8B4]/55 focus:border-amber-400 focus:outline-none"
            />
          </div>
          {rawLogs.length > INITIAL_LOG_WINDOW && (
            <GlassButton
              type="button"
              size="sm"
              variant="soft"
              lens={false}
              onClick={() => setShowAllLogs((v) => !v)}
              className="rounded-lg border border-white/20 bg-white/[0.08] px-2.5 py-1 text-[11px] !text-[#FAF5F0]"
            >
              {showAllLogs
                ? `Latest ${INITIAL_LOG_WINDOW}`
                : `Show All (${rawLogs.length})`}
            </GlassButton>
          )}
        </div>
      </div>

      <div className="max-h-96 overflow-y-auto rounded-xl border border-white/15 bg-black/35 p-3">
        <ul className="space-y-1.5 font-mono text-[11px] text-[#DFCBB8]">
          {filteredLogs.map((log, idx) => (
            <li
              key={`${log.timestamp}-${idx}`}
              className="flex items-start gap-2 border-b border-white/8 pb-1 last:border-b-0 last:pb-0"
            >
              <span className="shrink-0 text-[#C8B29F]">
                {formatTaskDate(log.timestamp)}
              </span>
              <span className="text-[#FAF5F0]">{log.message}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
});
