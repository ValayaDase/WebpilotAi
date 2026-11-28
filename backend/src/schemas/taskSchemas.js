import { z } from "zod";

export const TaskUnderstandingSchema = z.object({
  goal: z
    .string()
    .min(1)
    .describe("Clear one-sentence summary of what the user wants to achieve."),
  taskType: z
    .enum([
      "search",
      "research",
      "comparison",
      "extraction",
      "navigation",
      "other",
    ])
    .describe("Primary category of the web task."),
  searchQueries: z
    .array(z.string().min(1))
    .min(1)
    .describe("1 to 3 concise search queries or URLs to start with."),
  entities: z
    .object({
      topic: z.string().describe("Main subject, role, or item."),
      location: z
        .string()
        .nullable()
        .describe("Location filter if mentioned, otherwise null."),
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
      "True only if this step involves sensitive actions like login, submitting forms, payments, or deleting data."
    ),
});

export const TaskPlanSchema = z.object({
  strategy: z
    .string()
    .min(1)
    .describe("One-sentence summary of the overall execution approach."),
  steps: z
    .array(PlanStepSchema)
    .min(2)
    .max(6)
    .describe("Ordered list of 2 to 6 execution steps."),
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

export const AgentDecisionSchema = z.object({
  thought: z
    .string()
    .min(1)
    .describe("Brief reasoning based on the current page observation and plan."),
  decisionType: z
    .enum(["act", "complete", "cannot_complete"])
    .describe(
      "Choose 'act' to run a browser tool, 'complete' when goal is achieved, or 'cannot_complete' if blocked."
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
      "browser_wait_for",
      "browser_tabs",
    ])
    .nullable()
    .describe("Tool to execute when decisionType is 'act', otherwise null."),
  actionArgs: z
    .object({
      url: z
        .string()
        .nullable()
        .describe("Target URL for browser_navigate or browser_tabs (action='new')."),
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
  finalSummary: z
    .string()
    .nullable()
    .describe(
      "Final answer or extracted information when decisionType is 'complete' or 'cannot_complete'."
    ),
  requiresApproval: z
    .boolean()
    .describe(
      "True when about to click checkout, place order, pay, confirm purchase, or submit sensitive irreversible actions."
    ),
});

export const ExtractedItemSchema = z.object({
  title: z.string().min(1).describe("Primary title or name of the extracted item."),
  subtitle: z
    .string()
    .nullable()
    .describe("Company, organization, category, or author if present, otherwise null."),
  locationOrContext: z
    .string()
    .nullable()
    .describe("Location, date, price, or stipend if observed, otherwise null."),
  details: z
    .string()
    .min(1)
    .describe("Short factual summary of the item based strictly on observed content."),
  sourceUrl: z
    .string()
    .nullable()
    .describe("Full http:// or https:// URL if observed on the page, otherwise null."),
});

export const ExtractedDataSchema = z.object({
  summary: z
    .string()
    .min(1)
    .describe("Concise overall summary of the extracted findings."),
  items: z
    .array(ExtractedItemSchema)
    .describe("Structured list of extracted items matching the user instruction."),
  totalFound: z
    .number()
    .int()
    .min(0)
    .describe("Total number of valid items returned in the items array."),
  confidenceNote: z
    .string()
    .min(1)
    .describe("Short note about completeness or any gaps in the observed page content."),
});