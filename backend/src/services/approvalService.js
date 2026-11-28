const HIGH_RISK_KEYWORDS =
  /\b(submit|apply|pay|payment|checkout|purchase|buy|order|delete|remove|confirm|sign\s*in|log\s*in|login|register|password|otp|card|transfer|send)\b/i;

/**
 * Evaluates whether a planned browser action requires explicit human approval
 * before execution. Combines Gemini's risk flag with deterministic keyword rules.
 *
 * @param {{
 *   toolName?: string | null,
 *   requiresApproval?: boolean,
 *   actionArgs?: Record<string, unknown> | null
 * }} decision
 */
export function assessActionRisk(decision) {
  const toolName = decision.toolName ?? "";
  const args = decision.actionArgs ?? {};

  if (decision.requiresApproval) {
    return {
      requiresApproval: true,
      riskLevel: "high",
      reason: `Agent flagged ${toolName} as a sensitive action requiring confirmation.`,
    };
  }

  const interactiveTools = new Set([
    "browser_click",
    "browser_type",
    "browser_press_key",
    "browser_select_option",
  ]);

  if (!interactiveTools.has(toolName)) {
    return {
      requiresApproval: false,
      riskLevel: "low",
      reason: null,
    };
  }

  const inspectedText = [args.element, args.text, args.key, args.url]
    .filter((v) => typeof v === "string" && v.trim().length > 0)
    .join(" ");

  const match = inspectedText.match(HIGH_RISK_KEYWORDS);
  if (match) {
    return {
      requiresApproval: true,
      riskLevel: "high",
      reason: `Sensitive action detected ("${match[0]}") for ${toolName} on "${args.element || inspectedText}".`,
    };
  }

  return {
    requiresApproval: false,
    riskLevel: "low",
    reason: null,
  };
}

