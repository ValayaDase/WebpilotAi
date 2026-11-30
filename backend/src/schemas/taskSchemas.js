import { z } from "zod";

export const TaskUnderstandingSchema = z.object({
  goal: z
    .string()
    .min(1)
    .describe("Clear one-sentence summary of what the user wants to achieve in English."),
  taskType: z
    .enum([
      "search",
      "research",
      "comparison",
      "product_comparison",
      "application",
      "form_filling",
      "extraction",
      "navigation",
      "other",
    ])
    .describe("Primary category of the web task."),
  workflowMode: z
    .enum([
      "general",
      "multi_site_research",
      "product_comparison",
      "application_form",
      "extraction",
    ])
    .describe("Execution pattern best suited for the user's request."),
  requiresMultipleSites: z
    .boolean()
    .describe("True when searching/comparing across multiple relevant websites rather than one source."),
  requiresComparison: z
    .boolean()
    .describe("True when items, products, listings, or options must be compared and ranked."),
  requiresApplicationOrForm: z
    .boolean()
    .describe("True when user asks to apply, register, book, submit, or fill out a form."),
  searchQueries: z
    .array(z.string().min(1))
    .min(1)
    .max(5)
    .describe("1 to 5 universal search queries or starting URLs dynamically suited to the domain."),
  comparisonCriteria: z
    .array(z.string())
    .describe("Relevant criteria to compare (e.g. price, variant, specs, stipend, rating, location); empty array if not comparing."),
  requiredUserFields: z
    .array(z.string())
    .describe("Essential user details likely required by application/registration/booking forms; empty array if none."),
  entities: z
    .object({
      topic: z.string().describe("Main subject, role, product, service, or item."),
      location: z
        .string()
        .nullable()
        .describe("Location filter if mentioned, otherwise null."),
      budgetOrLimit: z
        .string()
        .nullable()
        .describe("Price range, budget, stipend target, or numeric constraint if specified, otherwise null."),
      specsOrRequirements: z
        .string()
        .nullable()
        .describe("Model/variant, skill stack, dates, or specific constraints if mentioned, otherwise null."),
      maxResults: z
        .number()
        .int()
        .positive()
        .nullable()
        .describe("Result count limit if specified, otherwise null."),
    })
    .describe("Key parameters extracted from the instruction and preferences."),
  ambiguities: z
    .array(z.string())
    .describe("Any missing or unclear details; empty array if instruction is clear."),
});

export const PlanStepSchema = z.object({
  stepNumber: z
    .number()
    .int()
    .positive()
    .describe("Sequential step number starting from 1."),
  actionType: z
    .enum([
      "navigate",
      "search",
      "inspect",
      "extract",
      "compare",
      "interact",
      "summarize",
    ])
    .describe("High-level type of action for this step."),
  description: z
    .string()
    .min(1)
    .describe("Clear instruction for what the agent should do in this step."),
  target: z
    .string()
    .nullable()
    .describe(
      "Target URL, search query, or page element description if applicable, otherwise null."
    ),
  expectedOutcome: z
    .string()
    .min(1)
    .describe("What should be true or obtained after this step completes."),
  requiresApproval: z
    .boolean()
    .describe(
      "True when selecting an option before applying, requesting missing user details, logging in, submitting forms, booking, or payments."
    ),
});

export const TaskPlanSchema = z.object({
  strategy: z
    .string()
    .min(1)
    .describe("One-sentence summary of the overall multi-site/workflow execution approach."),
  steps: z
    .array(PlanStepSchema)
    .min(2)
    .max(8)
    .describe("Ordered list of 2 to 8 execution steps."),
  successCriteria: z
    .string()
    .min(1)
    .describe("Condition that confirms the overall task is complete."),
});

export const FormFieldInputSchema = z.object({
  target: z
    .string()
    .min(1)
    .describe("Exact target element ref from the snapshot (e.g. e12) or selector."),
  name: z
    .string()
    .min(1)
    .describe("Human-readable label/name of the form field."),
  type: z
    .enum(["textbox", "checkbox", "radio", "combobox", "slider"])
    .describe("Form control type."),
  value: z
    .string()
    .describe(
      "Value to fill. For checkbox use 'true'/'false'; for combobox use option text."
    ),
  element: z
    .string()
    .nullable()
    .describe("Human-readable element description, or null."),
});

export const CandidateOptionSchema = z.object({
  id: z.string().min(1).describe("Short unique identifier like 'opt_1'."),
  title: z.string().min(1).describe("Opportunity, listing, product, or service name."),
  source: z.string().nullable().describe("Website or platform name, or null."),
  locationOrPrice: z
    .string()
    .nullable()
    .describe("Observed stipend, price, salary, or location, or null."),
  summary: z.string().min(1).describe("Brief observed fit summary and key requirements."),
  url: z.string().nullable().describe("Direct listing or product URL observed on page, or null."),
});

export const MissingFieldSchema = z.object({
  key: z.string().min(1).describe("Normalized field key such as fullName, email, phone, address, resume."),
  label: z.string().min(1).describe("Human-readable label asking for the missing detail or document."),
  fieldType: z
    .enum(["text", "email", "tel", "url", "textarea", "file"])
    .describe("Input control type best suited for this field (use 'file' for document uploads like Resume PDF)."),
  required: z.boolean().describe("Whether this field or document is essential to proceed with filling the form."),
});

export const AgentDecisionSchema = z.object({
  thought: z
    .string()
    .min(1)
    .describe("Brief reasoning based on the current page observation and plan."),
  decisionType: z
    .enum(["act", "request_user_input", "complete", "cannot_complete"])
    .describe(
      "Choose 'act' to run a tool, 'request_user_input' to ask the user to choose an option or provide missing form info, 'complete' when finished, or 'cannot_complete' if blocked."
    ),
  toolName: z
    .enum([
      "browser_navigate",
      "browser_navigate_back",
      "browser_click",
      "browser_type",
      "browser_fill_form",
      "browser_press_key",
      "browser_select_option",
      "browser_file_upload",
      "browser_wait_for",
      "browser_tabs",
      "batch_inspect_urls",
    ])
    .nullable()
    .describe("Tool to execute when decisionType is 'act', otherwise null."),
  actionArgs: z
    .object({
      url: z
        .string()
        .nullable()
        .describe("Target URL for browser_navigate or browser_tabs (action='new')."),
      urls: z
        .array(z.string())
        .nullable()
        .describe(
          "Up to 6 distinct public listing/product URLs to inspect in parallel via batch_inspect_urls for read-only multi-site comparison/research."
        ),
      target: z
        .string()
        .nullable()
        .describe("Exact element ref from snapshot (e.g. e12) for click/type/select."),
      element: z
        .string()
        .nullable()
        .describe("Human-readable element description for click/type/select."),
      text: z.string().nullable().describe("Text to type for browser_type."),
      submit: z
        .boolean()
        .nullable()
        .describe("Whether to press Enter after typing in browser_type."),
      fields: z
        .array(FormFieldInputSchema)
        .nullable()
        .describe("Array of form fields to fill at once for browser_fill_form."),
      key: z
        .string()
        .nullable()
        .describe("Key name for browser_press_key (e.g. Enter)."),
      values: z
        .array(z.string())
        .nullable()
        .describe("Selected option values for browser_select_option."),
      paths: z
        .array(z.string())
        .nullable()
        .describe("Document placeholder paths (e.g. ['{{DOC_PATH_RESUME}}']) for browser_file_upload after opening a file chooser."),
      time: z
        .number()
        .nullable()
        .describe("Seconds to wait for browser_wait_for."),
      action: z
        .enum(["list", "new", "close", "select"])
        .nullable()
        .describe("Tab operation for browser_tabs."),
      index: z
        .number()
        .int()
        .nullable()
        .describe("Tab index for browser_tabs (close/select)."),
    })
    .nullable()
    .describe("Arguments for the chosen tool when decisionType is 'act'."),
  userPromptType: z
    .enum(["select_option", "provide_details"])
    .nullable()
    .describe("Use 'select_option' or 'provide_details' when decisionType is 'request_user_input', otherwise null."),
  promptReason: z
    .string()
    .nullable()
    .describe("Clear prompt explaining what option to choose or missing info to provide when requesting user input, otherwise null."),
  candidateOptions: z
    .array(CandidateOptionSchema)
    .nullable()
    .describe("Extracted candidates when userPromptType is 'select_option', otherwise null."),
  missingFields: z
    .array(MissingFieldSchema)
    .nullable()
    .describe("Essential form fields that must be provided by user without fabricating values, otherwise null."),
  finalSummary: z
    .string()
    .nullable()
    .describe(
      "Final answer or extracted information when decisionType is 'complete' or 'cannot_complete'."
    ),
  requiresApproval: z
    .boolean()
    .describe(
      "True when about to click checkout, place order, pay, confirm purchase, or submit final application/form/booking."
    ),
});

export const ComparisonColumnSchema = z.object({
  key: z
    .string()
    .min(1)
    .describe(
      "Short lowercase column key matched in item attributes (e.g. 'location', 'stipend', 'skills', 'posted', 'price', 'specs', 'rating', 'duration', 'fee')."
    ),
  label: z
    .string()
    .min(1)
    .describe(
      "Domain-specific column header shown in the comparison table (e.g. 'Location', 'Stipend / Pay', 'Role & Posted', 'Price', 'Specs & Variant', 'Fee', 'Rating')."
    ),
});

export const DynamicAttributeSchema = z.object({
  key: z
    .string()
    .min(1)
    .describe("Column key matching one of comparisonColumns[].key."),
  value: z
    .string()
    .nullable()
    .describe("Observed value for this column on this listing, or null if not observed."),
});

export const ExtractedItemSchema = z.object({
  title: z.string().min(1).describe("Primary title or name of the extracted item."),
  subtitle: z
    .string()
    .nullable()
    .describe("Company, brand, organization, category, or author if present, otherwise null."),
  locationOrContext: z
    .string()
    .nullable()
    .describe("Location (city, state, remote), date, or key context if observed, otherwise null."),
  details: z
    .string()
    .min(1)
    .describe("Short factual summary of the item based strictly on observed content."),
  sourceUrl: z
    .string()
    .nullable()
    .describe("Exact direct http:// or https:// URL to this item/product/listing page if observed, otherwise null."),
  sourceSite: z
    .string()
    .nullable()
    .describe("Source website domain or name where this result was observed, or null."),
  price: z
    .string()
    .nullable()
    .describe("Exact observed monetary price, stipend, salary, fare, or fee string ONLY (never put city names, dates, or locations here), or null."),
  numericPrice: z
    .number()
    .nullable()
    .describe("Numeric price value extracted strictly from observed price if numeric, otherwise null."),
  currency: z
    .string()
    .nullable()
    .describe("Currency symbol or code if observed (e.g. INR, USD, EUR), otherwise null."),
  variant: z
    .string()
    .nullable()
    .describe("Observed variant (e.g. storage/RAM/color/duration/type), otherwise null."),
  specifications: z
    .string()
    .nullable()
    .describe("Observed key specs, skills, or features concise string, otherwise null."),
  rating: z
    .string()
    .nullable()
    .describe("Observed rating/reviews string if available, otherwise null."),
  availability: z
    .string()
    .nullable()
    .describe("Observed availability status (e.g. In stock, Out of stock, Open, Closed), otherwise null."),
  deliveryOrTimeline: z
    .string()
    .nullable()
    .describe("Observed delivery date, duration, posted age, or application deadline if present, otherwise null."),
  sellerOrOrganization: z
    .string()
    .nullable()
    .describe("Seller, vendor, employer, or provider name if observed, otherwise null."),
  attributes: z
    .array(DynamicAttributeSchema)
    .nullable()
    .describe(
      "Domain-specific attribute values matching comparisonColumns keys for dynamic comparison tables (never guess missing values), or null."
    ),
  rank: z
    .number()
    .int()
    .positive()
    .nullable()
    .describe("1-based ranking among compared items when ranking is applicable, otherwise null."),
  rankReason: z
    .string()
    .nullable()
    .describe("Evidence-based explanation for rank/fit to user requirements, otherwise null."),
  verificationStatus: z
    .enum(["verified", "unavailable", "outdated", "unverified"])
    .nullable()
    .describe("Verification/availability status observed during inspection."),
});

export const ComparisonMetricsSchema = z.object({
  bestValuePick: z
    .string()
    .nullable()
    .describe("Top-ranked option backed by observed evidence, otherwise null."),
  metricLabel: z
    .string()
    .nullable()
    .describe("Domain-appropriate label for numeric metric cards if applicable (e.g. 'Price', 'Stipend', 'Fee', 'Fare', 'Price / Night'), otherwise null."),
  lowestPriceObserved: z
    .string()
    .nullable()
    .describe("Lowest observed price with source, only when verified prices exist, otherwise null."),
  highestPriceObserved: z
    .string()
    .nullable()
    .describe("Highest observed price with source, otherwise null."),
  priceDifferenceSummary: z
    .string()
    .nullable()
    .describe("Calculated numeric spread across compared options/sources if pricing exists, or a brief domain-relevant comparison note (or null)."),
  duplicatesRemovedCount: z
    .number()
    .int()
    .min(0)
    .nullable()
    .describe("Count of duplicate listings consolidated across sources, or null."),
  rankingMethodology: z
    .string()
    .nullable()
    .describe("Criteria used to rank the compared results, or null."),
});

export const ApplicationReportSchema = z.object({
  selectedOpportunity: z
    .string()
    .nullable()
    .describe("Title/name of the selected opportunity/service if applicable, otherwise null."),
  selectedUrl: z
    .string()
    .nullable()
    .describe("Direct URL of the selected form/opportunity if observed, otherwise null."),
  extractedRequirements: z
    .array(z.string())
    .nullable()
    .describe("Observed eligibility/form requirements, or null."),
  formFillingStatus: z
    .string()
    .nullable()
    .describe("What form fields were filled from user data vs skipped/pending, or null."),
  approvalStatus: z
    .string()
    .nullable()
    .describe("Current HITL approval state (e.g. Approved by user, Rejected, Pending approval), or null."),
  submissionConfirmation: z
    .string()
    .nullable()
    .describe("Observed post-submission confirmation message or URL from the page, or null."),
});

export const ExtractedDataSchema = z.object({
  resultMode: z
    .enum(["comparison", "application", "general"])
    .nullable()
    .describe("Best display mode: 'comparison' for multi-option/product research, 'application' for forms/applications, 'general' otherwise."),
  summary: z
    .string()
    .min(1)
    .describe("Concise overall summary of the extracted findings."),
  optionColumnLabel: z
    .string()
    .nullable()
    .describe("Header label for the primary listing column in comparison view (e.g. 'Role & Company', 'Product & Brand', 'Hotel / Property', 'Course', 'Option'), or null."),
  comparisonColumns: z
    .array(ComparisonColumnSchema)
    .nullable()
    .describe("2 to 4 domain-appropriate dynamic column headers (excluding Rank, Option, Status, and Website) for resultMode === 'comparison', otherwise null."),
  items: z
    .array(ExtractedItemSchema)
    .describe("Structured list of extracted items matching the user instruction."),
  totalFound: z
    .number()
    .int()
    .min(0)
    .describe("Total number of valid items returned in the items array."),
  comparisonMetrics: ComparisonMetricsSchema.nullable().describe(
    "Comparison metrics when resultMode is 'comparison', otherwise null."
  ),
  applicationReport: ApplicationReportSchema.nullable().describe(
    "Application/form tracking summary when resultMode is 'application', otherwise null."
  ),
  unavailableOrUnverifiedNotes: z
    .array(z.string())
    .nullable()
    .describe("Explicit notes for unavailable, outdated, missing, or unverified fields/pages."),
  confidenceNote: z
    .string()
    .min(1)
    .describe("Short note about completeness, verified evidence, or any gaps in the observed page content."),
});

export const VoiceInterpretationSchema = z.object({
  detectedLanguage: z
    .enum([
      "Marathi",
      "Hindi",
      "English",
      "Marathi-English",
      "Hindi-English",
      "Other",
    ])
    .describe("Automatically detected language or code-mixed language of the user speech."),
  originalTranscription: z
    .string()
    .min(1)
    .describe("Accurate verbatim transcription in the user's original spoken language/script without losing numbers, product names, or constraints."),
  englishInstruction: z
    .string()
    .min(1)
    .describe("Clear, faithful English translation preserving exact meaning, quantities, budgets, websites, locations, and approval constraints."),
  preservedConstraints: z
    .array(z.string())
    .describe("Key constraints preserved from speech (counts, budgets, variants, locations, approvals)."),
});