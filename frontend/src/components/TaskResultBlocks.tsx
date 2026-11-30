"use client";

import { memo, useMemo, useState, type ChangeEvent } from "react";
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
  Upload,
  X,
} from "lucide-react";
import { uploadUserDocument } from "@/lib/api";
import type { CandidateOption, SavedDocumentRef, Task } from "@/types/task";
import {
  APPROVAL_TASK_STATUSES,
  VERIFICATION_BADGE_STYLES,
  formatTaskDate,
  resolveDynamicComparisonTable,
} from "./taskUiHelpers";

export interface ApprovalResolveExtras {
  comment?: string;
  selectedOption?: CandidateOption | null;
  providedFields?: Record<string, string> | null;
  uploadedDocuments?: Record<string, SavedDocumentRef> | null;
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
  const [uploadedDocs, setUploadedDocs] = useState<
    Record<string, SavedDocumentRef>
  >({});
  const [uploadingFieldKey, setUploadingFieldKey] = useState<string | null>(
    null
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
  const existingTaskDocs = (task.preferences?.uploadedDocuments ?? {}) as Record<
    string,
    SavedDocumentRef | undefined
  >;

  const approveButtonLabel =
    pa.approvalKind === "select_option"
      ? "Use This Option"
      : pa.approvalKind === "provide_details"
        ? "Save Details & Continue"
        : "Yes, Go Ahead";

  const handleFieldFileUpload = async (
    fieldKey: string,
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingFieldKey(fieldKey);
    setLocalError(null);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () =>
          resolve(typeof reader.result === "string" ? reader.result : "");
        reader.onerror = () => reject(new Error("Could not read file."));
        reader.readAsDataURL(file);
      });
      const res = await uploadUserDocument({
        fileName: file.name,
        mimeType: file.type || "application/pdf",
        dataBase64,
        saveToProfile: /resume|cv/i.test(fieldKey),
      });
      setUploadedDocs((prev) => ({
        ...prev,
        [fieldKey]: res.document,
      }));
      setProvidedFields((prev) => ({
        ...prev,
        [fieldKey]: res.document.originalName,
      }));
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Could not upload document."
      );
    } finally {
      setUploadingFieldKey(null);
      event.target.value = "";
    }
  };

  const handleApprove = async () => {
    if (isBusy || submittingDecision || uploadingFieldKey) return;
    setLocalError(null);

    const mergedFields: Record<string, string> = {};
    const mergedDocs: Record<string, SavedDocumentRef> = {};
    for (const mf of missingFields) {
      if (mf.fieldType === "file") {
        const doc = uploadedDocs[mf.key] ?? existingTaskDocs[mf.key];
        if (mf.required && !doc) {
          setLocalError(`Please upload required document: ${mf.label}`);
          return;
        }
        if (doc) {
          mergedDocs[mf.key] = doc;
        }
        continue;
      }
      const val = (
        providedFields[mf.key] ??
        profileDefaults[mf.key] ??
        ""
      ).trim();
      if (mf.required && !val) {
        setLocalError(`Please fill in: ${mf.label}`);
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
      setLocalError("Please choose one of the options below.");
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
        ...(Object.keys(mergedDocs).length > 0
          ? { uploadedDocuments: mergedDocs }
          : {}),
      });
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Could not send your approval."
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
        err instanceof Error ? err.message : "Could not cancel action."
      );
    } finally {
      setSubmittingDecision(null);
    }
  };

  return (
    <div
      data-hitl-panel="true"
      className="rounded-3xl border border-[#DEAA76] bg-gradient-to-br from-[#FBE6CE] to-[#F5D8B7] p-5 text-[#3B2010] shadow-md shadow-[#6B3E23]/12"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1 space-y-3">
          <p className="inline-flex items-center gap-2 text-[14px] font-bold text-[#6B2D10]">
            <ShieldAlert className="h-4.5 w-4.5 shrink-0 text-[#9B3F16]" />
            <span>
              {pa.approvalKind === "select_option"
                ? "Pick Which Option You Want"
                : pa.approvalKind === "provide_details"
                  ? "A Few Details Are Needed to Continue"
                  : "Waiting for Your Okay Before Submitting"}
            </span>
          </p>

          <p className="text-[13.5px] leading-relaxed text-[#4A2B18]">
            {pa.reason}
          </p>

          <p className="text-[11.5px] font-medium text-[#7A4B2A]">
            Next step: {pa.action.tool} · Asked{" "}
            {formatTaskDate(pa.requestedAt)}
          </p>

          {localError && (
            <div className="rounded-2xl border border-[#E8B3AC] bg-[#FBE5E2] px-3.5 py-2 text-[12px] font-medium text-[#9A2F26]">
              {localError}
            </div>
          )}

          {candidates.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-[#DFBE9B] bg-[#FDFBF8] p-3.5">
              <p className="text-[12px] font-bold text-[#4A2B18]">
                Choose one option for WebPilot to open:
              </p>
              <div className="space-y-2">
                {candidates.map((opt) => {
                  const isSelected = activeSelectedOption?.id === opt.id;
                  return (
                    <label
                      key={opt.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3 text-xs transition-all ${
                        isSelected
                          ? "border-[#8E5731] bg-[#F6E8D6]"
                          : "border-[#E7D5C0] bg-[#FAF4EC] hover:bg-[#F3E6D6]"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`option-${task.id}`}
                        checked={isSelected}
                        onChange={() => setSelectedOption(opt)}
                        className="mt-0.5 accent-[#6B3E23]"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#2D1A10]">
                            {opt.title}
                          </span>
                          {opt.url && (
                            <a
                              href={opt.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#7A441D] hover:underline"
                            >
                              <span>Open link</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        {(opt.source || opt.locationOrPrice) && (
                          <p className="text-[11.5px] text-[#7A5C47]">
                            {[opt.source, opt.locationOrPrice]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                        <p className="text-[12px] text-[#4A2B18]">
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
            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#DFBE9B] bg-[#FDFBF8] p-3.5 sm:grid-cols-2">
              <p className="text-[12px] font-bold text-[#4A2B18] sm:col-span-2">
                Please provide these missing details &amp; documents at once:
              </p>
              {missingFields.map((mf) => {
                const currentVal =
                  providedFields[mf.key] ?? profileDefaults[mf.key] ?? "";
                const onFieldChange = (value: string) =>
                  setProvidedFields((prev) => ({
                    ...prev,
                    [mf.key]: value,
                  }));
                const attachedDoc =
                  uploadedDocs[mf.key] ?? existingTaskDocs[mf.key];
                const isUploadingThis = uploadingFieldKey === mf.key;

                return (
                  <label
                    key={mf.key}
                    className={`space-y-1 text-[12px] ${
                      mf.fieldType === "textarea" || mf.fieldType === "file"
                        ? "sm:col-span-2"
                        : ""
                    }`}
                  >
                    <span className="font-semibold text-[#4A2B18]">
                      {mf.label}
                      {mf.required && (
                        <span className="ml-0.5 text-[#B43C2E]">*</span>
                      )}
                    </span>
                    {mf.fieldType === "file" ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#DFCBB3] bg-[#FAF4EC] px-3.5 py-2.5">
                        <span className="text-[12px] text-[#5B3B25]">
                          {attachedDoc
                            ? `Attached: ${attachedDoc.originalName}`
                            : "No file uploaded yet (PDF, DOC, DOCX, PNG, JPG)"}
                        </span>
                        <span className="wp-btn-cream inline-flex items-center gap-1.5 rounded-full border border-[#DFC9AF] bg-[#FDFBF8] px-3.5 py-1.5 text-[11.5px] font-semibold text-[#4A2B18] cursor-pointer">
                          {isUploadingThis ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5 text-[#7A4B2A]" />
                          )}
                          <span>
                            {isUploadingThis
                              ? "Uploading..."
                              : attachedDoc
                                ? "Change File"
                                : "Choose File"}
                          </span>
                          <input
                            type="file"
                            accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg"
                            disabled={isUploadingThis}
                            onChange={(e) =>
                              void handleFieldFileUpload(mf.key, e)
                            }
                            className="hidden"
                          />
                        </span>
                      </div>
                    ) : mf.fieldType === "textarea" ? (
                      <textarea
                        rows={2}
                        value={currentVal}
                        onChange={(e) => onFieldChange(e.target.value)}
                        className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FAF4EC] px-3 py-2 text-xs text-[#2D1A10] focus:border-[#9E6D43] focus:outline-none"
                      />
                    ) : (
                      <input
                        type={mf.fieldType}
                        value={currentVal}
                        onChange={(e) => onFieldChange(e.target.value)}
                        className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FAF4EC] px-3 py-2 text-xs text-[#2D1A10] focus:border-[#9E6D43] focus:outline-none"
                      />
                    )}
                  </label>
                );
              })}
            </div>
          )}

          {pa.filledFieldsPreview && pa.filledFieldsPreview.length > 0 && (
            <div className="rounded-2xl border border-[#DFBE9B] bg-[#FDFBF8] p-3.5">
              <p className="text-[12px] font-bold text-[#4A2B18]">
                Form fields filled for your review:
              </p>
              <ul className="mt-1.5 space-y-1 text-[12px] text-[#5B3B25]">
                {pa.filledFieldsPreview.map((field, idx) => (
                  <li key={`${field.name}-${idx}`}>
                    <span className="font-semibold text-[#2D1A10]">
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
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#2D6B3D] to-[#235430] px-5 py-2.5 text-[12.5px] font-bold text-[#FDFBF8] shadow-sm transition-all hover:brightness-105 disabled:opacity-60 cursor-pointer"
          >
            {submittingDecision === "approve" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>{approveButtonLabel}</span>
          </button>

          <button
            type="button"
            disabled={isBusy || submittingDecision !== null}
            onClick={handleReject}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5B0A8] bg-[#FBE5E2] px-4 py-2.5 text-[12.5px] font-bold text-[#8E2B22] hover:bg-[#F6D3CD] transition-colors disabled:opacity-60 cursor-pointer"
          >
            {submittingDecision === "reject" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <X className="h-3.5 w-3.5" />
            )}
            <span>Cancel</span>
          </button>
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
  const visibleItems = useMemo(() => {
    const items = extracted?.items ?? [];
    return compact ? items.slice(0, 5) : items;
  }, [extracted?.items, compact]);

  const comparisonTable = useMemo(
    () => resolveDynamicComparisonTable(task, visibleItems),
    [task, visibleItems]
  );

  if (!extracted && !task.result?.summary) {
    return (
      <div className="rounded-3xl border border-dashed border-[#D8BFA3] bg-[#FAF3EA] px-4 py-6 text-center text-xs text-[#7A5C47]">
        Results will appear here automatically once WebPilot checks the pages.
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs text-[#2D1A10]">
      {task.preferences?.voiceInput && !compact && (
        <div className="rounded-2xl border border-[#E7D5C0] bg-[#FAF3EA] px-4 py-3 text-[12px]">
          <p className="inline-flex items-center gap-1.5 font-bold text-[#4A2B18]">
            <Languages className="h-3.5 w-3.5 text-[#8E5731]" />
            <span>
              Voice Note ({task.preferences.voiceInput.detectedLanguage})
            </span>
          </p>
          <p className="mt-1 text-[#6F523D]">
            Understood as:{" "}
            <span className="font-medium text-[#2D1A10]">
              {task.preferences.voiceInput.englishInstruction}
            </span>
          </p>
        </div>
      )}

      {task.result?.summary && (
        <div className="rounded-3xl border border-[#E7D5C0] bg-[#FAF3EA] p-4">
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-[#7A4B2A]">
            Summary
          </p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#2D1A10]">
            {task.result.summary}
          </p>
        </div>
      )}

      {extracted?.applicationReport && (
        <div className="space-y-2.5 rounded-3xl border border-[#E7D5C0] bg-[#FAF3EA] p-4">
          <p className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#2D1A10]">
            <FileCheck2 className="h-4 w-4 text-[#8E5731]" />
            <span>Form &amp; Application Progress</span>
          </p>
          <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {extracted.applicationReport.selectedOpportunity && (
              <div>
                <dt className="text-[11px] text-[#7A5C47]">Chosen Option</dt>
                <dd className="font-semibold text-[#2D1A10]">
                  {extracted.applicationReport.selectedOpportunity}
                  {extracted.applicationReport.selectedUrl && (
                    <a
                      href={extracted.applicationReport.selectedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#7A441D] hover:underline"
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
                <dt className="text-[11px] text-[#7A5C47]">Approval Status</dt>
                <dd className="font-semibold text-[#2D1A10]">
                  {extracted.applicationReport.approvalStatus}
                </dd>
              </div>
            )}
            {extracted.applicationReport.formFillingStatus && (
              <div className="sm:col-span-2">
                <dt className="text-[11px] text-[#7A5C47]">Form Progress</dt>
                <dd className="text-[#4A2B18]">
                  {extracted.applicationReport.formFillingStatus}
                </dd>
              </div>
            )}
            {extracted.applicationReport.submissionConfirmation && (
              <div className="sm:col-span-2">
                <dt className="text-[11px] text-[#7A5C47]">Confirmation</dt>
                <dd className="font-semibold text-[#285A34]">
                  {extracted.applicationReport.submissionConfirmation}
                </dd>
              </div>
            )}
          </dl>
          {extracted.applicationReport.extractedRequirements &&
            extracted.applicationReport.extractedRequirements.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold text-[#7A5C47]">
                  Requirements spotted:
                </p>
                <ul className="mt-1 list-inside list-disc space-y-0.5 text-[11.5px] text-[#4A2B18]">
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
              <p className="text-[13px] font-bold text-[#4A2B18]">
                Compared Options ({extracted.totalFound})
              </p>
              {typeof extracted.comparisonMetrics?.duplicatesRemovedCount ===
                "number" &&
                extracted.comparisonMetrics.duplicatesRemovedCount > 0 && (
                  <span className="rounded-full border border-[#DFC8AD] bg-[#F3E8D9] px-3 py-0.5 text-[11px] font-semibold text-[#5B3B25]">
                    {extracted.comparisonMetrics.duplicatesRemovedCount}{" "}
                    duplicate(s) skipped
                  </span>
                )}
            </div>

            {extracted.comparisonMetrics && !compact && (
              <div className="grid grid-cols-1 gap-3 rounded-3xl border border-[#E7D5C0] bg-[#FAF3EA] p-4 sm:grid-cols-3">
                {extracted.comparisonMetrics.bestValuePick && (
                  <div>
                    <p className="inline-flex items-center gap-1 text-[11px] text-[#7A5C47]">
                      <Award className="h-3.5 w-3.5 text-[#8E5731]" />
                      <span>Best Pick</span>
                    </p>
                    <p className="mt-0.5 font-bold text-[#2D1A10]">
                      {extracted.comparisonMetrics.bestValuePick}
                    </p>
                  </div>
                )}
                {extracted.comparisonMetrics.lowestPriceObserved && (
                  <div>
                    <p className="text-[11px] text-[#7A5C47]">
                      Lowest {comparisonTable.metricLabels.unit}
                    </p>
                    <p className="mt-0.5 font-bold text-[#285A34]">
                      {extracted.comparisonMetrics.lowestPriceObserved}
                    </p>
                  </div>
                )}
                {extracted.comparisonMetrics.highestPriceObserved && (
                  <div>
                    <p className="text-[11px] text-[#7A5C47]">
                      Highest {comparisonTable.metricLabels.unit}
                    </p>
                    <p className="mt-0.5 font-bold text-[#2D1A10]">
                      {extracted.comparisonMetrics.highestPriceObserved}
                    </p>
                  </div>
                )}
                {comparisonTable.metricLabels.showSpreadSummary &&
                  extracted.comparisonMetrics.priceDifferenceSummary && (
                    <p className="text-[11.5px] text-[#4A2B18] sm:col-span-3">
                      <strong>{comparisonTable.metricLabels.spreadLabel}:</strong>{" "}
                      {extracted.comparisonMetrics.priceDifferenceSummary}
                    </p>
                  )}
                {extracted.comparisonMetrics.rankingMethodology && (
                  <p className="text-[11.5px] text-[#7A5C47] sm:col-span-3">
                    <strong>How they were ranked:</strong>{" "}
                    {extracted.comparisonMetrics.rankingMethodology}
                  </p>
                )}
              </div>
            )}

            <div className="overflow-x-auto rounded-3xl border border-[#E7D5C0] bg-[#FDFBF8]">
              <table className="min-w-full divide-y divide-[#EFE2D1] text-left text-[11.5px]">
                <thead className="bg-[#F4E9DA] text-[#4A2B18]">
                  <tr>
                    <th className="px-3.5 py-2.5 font-bold">Rank</th>
                    <th className="px-3.5 py-2.5 font-bold">
                      {comparisonTable.optionHeader}
                    </th>
                    {comparisonTable.columns.map((col) => (
                      <th key={col.key} className="px-3.5 py-2.5 font-bold">
                        {col.label}
                      </th>
                    ))}
                    <th className="px-3.5 py-2.5 font-bold">Status</th>
                    <th className="px-3.5 py-2.5 font-bold">Website</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE2D1]">
                  {visibleItems.map((item, idx) => {
                    const verStatus = item.verificationStatus ?? "verified";
                    const verBadge =
                      VERIFICATION_BADGE_STYLES[verStatus] ??
                      VERIFICATION_BADGE_STYLES.verified;

                    return (
                      <tr
                        key={`${item.title}-${idx}`}
                        className="align-top hover:bg-[#FAF4EC]"
                      >
                        <td className="px-3.5 py-3 font-mono font-bold text-[#8E5731]">
                          #{item.rank ?? idx + 1}
                        </td>
                        <td className="px-3.5 py-3">
                          <p className="font-bold text-[#2D1A10]">
                            {item.title}
                          </p>
                          {(item.variant ||
                            item.sellerOrOrganization ||
                            item.subtitle) && (
                            <p className="mt-0.5 text-[#7A5C47]">
                              {[
                                item.variant,
                                item.sellerOrOrganization || item.subtitle,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}
                          {item.rankReason && (
                            <p className="mt-1 text-[#5B3B25]">
                              {item.rankReason}
                            </p>
                          )}
                        </td>
                        {comparisonTable.columns.map((col) => {
                          const cell = comparisonTable.getCellValue(item, col);
                          return (
                            <td
                              key={col.key}
                              className="px-3.5 py-3 text-[#4A2B18]"
                            >
                              {cell.primary ? (
                                <p
                                  className={
                                    col.emphasize
                                      ? "font-bold text-[#2D1A10]"
                                      : "text-[#4A2B18]"
                                  }
                                >
                                  {cell.primary}
                                </p>
                              ) : (
                                <span className="text-[#8A6D57]">—</span>
                              )}
                              {cell.secondary && (
                                <p className="mt-1 text-[#7A5C47]">
                                  {cell.secondary}
                                </p>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-3.5 py-3">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold capitalize ${verBadge}`}
                          >
                            {verStatus}
                          </span>
                          {item.availability && (
                            <p className="mt-1 text-[#7A5C47]">
                              {item.availability}
                            </p>
                          )}
                        </td>
                        <td className="px-3.5 py-3">
                          <p className="font-medium text-[#4A2B18]">
                            {item.sourceSite ||
                              item.sellerOrOrganization ||
                              "Website"}
                          </p>
                          {item.sourceUrl ? (
                            <a
                              href={item.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 inline-flex items-center gap-1 font-semibold text-[#7A441D] hover:underline"
                            >
                              <span>Visit link</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="mt-1 block text-[#8A6D57]">
                              No direct link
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
          <div className="space-y-2.5">
            <p className="text-[13px] font-bold text-[#4A2B18]">
              Found Items ({extracted.totalFound})
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {visibleItems.map((item, idx) => (
                <div
                  key={`${item.title}-${idx}`}
                  className="rounded-2xl border border-[#E7D5C0] bg-[#FAF3EA] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-[#2D1A10]">{item.title}</p>
                    {item.sourceUrl && (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#7A441D] hover:text-[#5B3520]"
                        title="Open website"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                  {(item.subtitle || item.price || item.locationOrContext) && (
                    <p className="mt-0.5 text-[11px] font-medium text-[#7A5C47]">
                      {[item.subtitle, item.price, item.locationOrContext]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                  <p className="mt-1.5 text-[#4A2B18]">{item.details}</p>
                  {item.attributes && item.attributes.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.attributes
                        .filter((attr) => attr.value)
                        .slice(0, 4)
                        .map((attr) => (
                          <span
                            key={attr.key}
                            className="rounded-full border border-[#E2CDB4] bg-[#F4E9DA] px-2.5 py-0.5 text-[10.5px] text-[#5B3B25]"
                          >
                            <span className="font-semibold">{attr.key}:</span>{" "}
                            {attr.value}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

      {extracted?.unavailableOrUnverifiedNotes &&
        extracted.unavailableOrUnverifiedNotes.length > 0 && (
          <div className="rounded-2xl border border-[#DFB989] bg-[#FBEBD6] p-3.5 text-[11.5px] text-[#7A4414]">
            <p className="inline-flex items-center gap-1.5 font-bold">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Helpful Heads-Up</span>
            </p>
            <ul className="mt-1 list-inside list-disc space-y-0.5">
              {extracted.unavailableOrUnverifiedNotes.map((note, idx) => (
                <li key={`${note}-${idx}`}>{note}</li>
              ))}
            </ul>
          </div>
        )}

      {extracted?.confidenceNote && !compact && (
        <p className="text-[11.5px] text-[#7A5C47]">
          <strong className="text-[#4A2B18]">Note:</strong>{" "}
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
      <div className="rounded-3xl border border-dashed border-[#D8BFA3] bg-[#FAF3EA] px-4 py-8 text-center text-xs text-[#7A5C47]">
        Steps will appear here as soon as WebPilot plans your task.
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
        <div className="rounded-3xl border border-[#E7D5C0] bg-[#FAF3EA] p-4">
          <p className="inline-flex items-center gap-1.5 font-bold text-[#4A2B18]">
            <Sparkles className="h-3.5 w-3.5 text-[#8E5731]" />
            <span>Goal Understood</span>
          </p>
          <p className="mt-1.5 text-[13px] font-medium text-[#2D1A10]">
            {task.understanding.goal}
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded-full border border-[#DFC8AD] bg-[#F3E8D9] px-3 py-0.5 font-semibold text-[#5B3B25]">
              {task.understanding.workflowMode || task.understanding.taskType}
            </span>
            {task.understanding.requiresMultipleSites && (
              <span className="rounded-full border border-[#DFB989] bg-[#FBEBD6] px-3 py-0.5 font-semibold text-[#7A4414]">
                Checks Multiple Websites
              </span>
            )}
            {task.understanding.requiresComparison && (
              <span className="rounded-full border border-[#BAD2B5] bg-[#E6EFE4] px-3 py-0.5 font-semibold text-[#285A34]">
                Ranked Comparison
              </span>
            )}
            {task.understanding.requiresApplicationOrForm && (
              <span className="rounded-full border border-[#E0A77E] bg-[#F8DEC7] px-3 py-0.5 font-semibold text-[#8D3816]">
                Asks Before Submitting
              </span>
            )}
          </div>
        </div>
      )}

      {task.plan && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] font-bold text-[#4A2B18]">
              Planned Steps ({task.plan.steps.length})
            </p>
            <span className="text-[11.5px] text-[#7A5C47]">
              Approach: {task.plan.strategy}
            </span>
          </div>
          <ol className="space-y-2.5">
            {task.plan.steps.map((step, idx) => {
              const isDone = idx < completedIdx || task.status === "completed";
              const isCurrent =
                (task.status === "running" || task.status === "paused") &&
                idx === completedIdx;

              return (
                <li
                  key={step.stepNumber}
                  className={`flex items-start gap-3 rounded-2xl border p-3.5 ${
                    isCurrent
                      ? "border-[#C69666] bg-[#F9EFE3]"
                      : isDone
                        ? "border-[#BAD2B5] bg-[#EAF2E8]"
                        : "border-[#E7D5C0] bg-[#FAF3EA]"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      isDone
                        ? "bg-[#285A34] text-[#FDFBF8]"
                        : isCurrent
                          ? "bg-[#6B3E23] text-[#FDFBF8]"
                          : "bg-[#E7D5C0] text-[#4A2B18]"
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      step.stepNumber
                    )}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#EFE2D1] px-2 py-0.5 text-[10px] font-bold uppercase text-[#6B3E23]">
                        {step.actionType}
                      </span>
                      {step.requiresApproval && (
                        <span className="rounded-full border border-[#E0A77E] bg-[#F8DEC7] px-2.5 py-0.5 text-[10px] font-semibold text-[#8D3816]">
                          Asks for your okay
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] font-medium text-[#2D1A10]">
                      {step.description}
                    </p>
                    <p className="text-[11.5px] text-[#7A5C47]">
                      Goal: {step.expectedOutcome}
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
    if (showAllLogs || list.length <= INITIAL_LOG_WINDOW) return list;
    return list.slice(-INITIAL_LOG_WINDOW);
  }, [logSearch, rawLogs, showAllLogs]);

  if (rawLogs.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-[#D8BFA3] bg-[#FAF3EA] px-4 py-8 text-center text-xs text-[#7A5C47]">
        No activity notes recorded for this task yet.
      </div>
    );
  }

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-bold text-[#4A2B18]">
          Activity Notes ({rawLogs.length})
        </p>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A6D57]" />
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Search notes..."
              className="rounded-full border border-[#DFCBB3] bg-[#FDFBF8] py-1.5 pl-8 pr-3 text-[11.5px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
            />
          </div>
          {rawLogs.length > INITIAL_LOG_WINDOW && (
            <button
              type="button"
              onClick={() => setShowAllLogs((v) => !v)}
              className="wp-btn-cream rounded-full border border-[#DFC9AF] bg-[#FBF6F0] px-3 py-1.5 text-[11px] font-semibold text-[#4A2B18] cursor-pointer"
            >
              {showAllLogs
                ? `Latest ${INITIAL_LOG_WINDOW}`
                : `Show All (${rawLogs.length})`}
            </button>
          )}
        </div>
      </div>

      <div className="max-h-96 overflow-y-auto rounded-3xl border border-[#E7D5C0] bg-[#FAF3EA] p-4">
        <ul className="space-y-2 text-[12px] text-[#4A2B18]">
          {filteredLogs.map((log, idx) => (
            <li
              key={`${log.timestamp}-${idx}`}
              className="flex items-start justify-between gap-3 border-b border-[#EAD9C4] pb-2 last:border-b-0 last:pb-0"
            >
              <span className="text-[#2D1A10]">{log.message}</span>
              <span className="shrink-0 text-[11px] text-[#8A6D57]">
                {formatTaskDate(log.timestamp)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
});
