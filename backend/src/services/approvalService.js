const FINAL_SUBMIT_OR_CHECKOUT_KEYWORDS =
  /\b(checkout|place\s*order|complete\s*order|complete\s*purchase|pay\s*now|payment|purchase|buy\s*now|confirm\s*order|submit\s*order|proceed\s*to\s*pay|submit|apply\s*now|confirm|send\s*application|register|delete\s*account|remove\s*account|bank\s*transfer|wire\s*transfer|finish|finalize)\b/i;

const AUTH_KEYWORDS =
  /\b(sign\s*in|log\s*in|login|password|otp|create\s*account)\b/i;

const CART_OR_SEARCH_KEYWORDS =
  /\b(add\s*to\s*cart|cart|search|filter|quantity|qty|compare|sort|wishlist)\b/i;

function collectInspectedText(args) {
  const parts = [args.element, args.text, args.key, args.url];

  if (Array.isArray(args.fields)) {
    for (const field of args.fields) {
      if (field && typeof field === "object") {
        parts.push(field.name, field.element, field.value);
      }
    }
  }

  return parts
    .filter((v) => typeof v === "string" && v.trim().length > 0)
    .join(" ");
}

/**
 * Evaluates whether a planned browser action requires explicit human approval.
 * - Filling form fields (browser_fill_form) runs automatically so the form can be prepared.
 * - Submitting a form, checking out, paying, or confirming irreversible actions ALWAYS pauses for human approval.
 * - Test-account login is allowed when preferences.allowTestAccountLogin / testAccount is configured.
 *
 * @param {{
 *   toolName?: string | null,
 *   requiresApproval?: boolean,
 *   actionArgs?: Record<string, unknown> | null
 * }} decision
 * @param {{ preferences?: Record<string, unknown> }} [taskContext]
 */
export function assessActionRisk(decision, taskContext = {}) {
  const toolName = decision.toolName ?? "";
  const args = decision.actionArgs ?? {};
  const preferences = taskContext.preferences ?? {};
  const hasTestAccount = Boolean(
    preferences.allowTestAccountLogin || preferences.testAccount
  );

  // Filling input fields prepares the form; we pause BEFORE clicking submit/checkout.
  if (toolName === "browser_fill_form") {
    return {
      requiresApproval: false,
      riskLevel: "low",
      reason: null,
    };
  }

  const interactiveTools = new Set([
    "browser_click",
    "browser_type",
    "browser_press_key",
    "browser_select_option",
  ]);

  const inspectedText = collectInspectedText(args);
  const isCartOrSearch = CART_OR_SEARCH_KEYWORDS.test(inspectedText);
  const isAuthOnly = AUTH_KEYWORDS.test(inspectedText);

  // 1. Always pause before form submission, checkout, payment, or order placement
  const submitOrCheckoutMatch = inspectedText.match(
    FINAL_SUBMIT_OR_CHECKOUT_KEYWORDS
  );
  if (
    submitOrCheckoutMatch &&
    !(
      isCartOrSearch &&
      !/checkout|pay|order|submit|finish|finalize|purchase/i.test(
        submitOrCheckoutMatch[0]
      )
    )
  ) {
    return {
      requiresApproval: true,
      riskLevel: "high",
      reason: `Form submission / checkout action detected ("${submitOrCheckoutMatch[0]}") for ${toolName}. Human approval required before submitting.`,
    };
  }

  // Also catch pressing Enter / typing with submit:true unless it's clearly a search bar
  if (
    ((toolName === "browser_type" && args.submit === true) ||
      (toolName === "browser_press_key" &&
        String(args.key ?? "").toLowerCase() === "enter")) &&
    !isCartOrSearch &&
    !(hasTestAccount && isAuthOnly)
  ) {
    return {
      requiresApproval: true,
      riskLevel: "high",
      reason: `Form submission via Enter/${toolName} detected. Human approval required before submitting.`,
    };
  }

  // 2. If LLM explicitly flagged approval (unless it's routine cart/search or allowed test-account login)
  if (decision.requiresApproval) {
    if (hasTestAccount && isAuthOnly) {
      return { requiresApproval: false, riskLevel: "low", reason: null };
    }
    if (isCartOrSearch && !submitOrCheckoutMatch) {
      return { requiresApproval: false, riskLevel: "low", reason: null };
    }

    return {
      requiresApproval: true,
      riskLevel: "high",
      reason: `Agent flagged ${toolName} as a sensitive action requiring confirmation.`,
    };
  }

  if (!interactiveTools.has(toolName)) {
    return {
      requiresApproval: false,
      riskLevel: "low",
      reason: null,
    };
  }

  // 3. Pause on authentication unless user explicitly enabled test account login
  const authMatch = inspectedText.match(AUTH_KEYWORDS);
  if (authMatch && !hasTestAccount) {
    return {
      requiresApproval: true,
      riskLevel: "high",
      reason: `Authentication step detected ("${authMatch[0]}") without test-account auto-login enabled.`,
    };
  }

  return {
    requiresApproval: false,
    riskLevel: "low",
    reason: null,
  };
}
