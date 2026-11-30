const FINAL_SUBMIT_OR_CHECKOUT_KEYWORDS =
  /\b(checkout|place\s*order|complete\s*order|complete\s*purchase|pay\s*now|payment|purchase|buy\s*now|confirm\s*order|submit\s*order|proceed\s*to\s*pay|submit|apply\s*now|confirm|send\s*application|register|delete\s*account|remove\s*account|bank\s*transfer|wire\s*transfer|finish|finalize)\b/i;

const EXPLICIT_NON_AUTH_SENSITIVE_KEYWORDS =
  /\b(checkout|place\s*order|complete\s*order|complete\s*purchase|pay\s*now|payment|purchase|buy\s*now|confirm\s*order|submit\s*order|proceed\s*to\s*pay|apply\s*now|send\s*application|delete\s*account|remove\s*account|bank\s*transfer|wire\s*transfer|finish|finalize)\b/i;

const AUTH_KEYWORDS =
  /\b(sign\s*in|log\s*in|login|sign\s*on|log\s*on|authenticate|password|otp|passcode|2fa|mfa|create\s*account)\b/i;

const CART_OR_SEARCH_KEYWORDS =
  /\b(add\s*to\s*cart|cart|search|filter|quantity|qty|compare|sort|wishlist)\b/i;

const AUTH_URL_PATTERN =
  /(?:^|\/)(login|signin|sign-in|log-in|auth|sso|oauth|authenticate|session\/new|wp-login)(?:[/?#.]|$)/i;

const PASSWORD_INPUT_PATTERN =
  /textbox\s+"[^"]*(?:password|passcode|pin)[^"]*"/i;

const LOGIN_UI_PATTERN =
  /\b(sign\s*in|log\s*in|login|username|email|password|forgot\s+password)\b/i;

const CAPTCHA_PATTERN =
  /\b(captcha|recaptcha|hcaptcha|turnstile|verify\s+you\s+are\s+human|i'?m\s+not\s+a\s+robot|human\s+verification)\b/i;

const MFA_PATTERN =
  /\b(two[-\s]?factor|2fa|multi[-\s]?factor|mfa|verification\s+code|authenticator\s+app|enter\s+(?:the\s+)?(?:otp|code|pin)|one[-\s]?time\s+password|sms\s+code)\b/i;

const SESSION_EXPIRED_PATTERN =
  /\b(session\s+(?:has\s+)?expired|your\s+session\s+(?:has\s+)?timed\s+out|please\s+log\s*in\s+again|re-?authenticate\s+to\s+continue|token\s+expired)\b/i;

const LOGIN_ERROR_PATTERN =
  /\b(invalid\s+(?:username|email|password|credentials|login)|(?:username|email|password)\s+is\s+invalid|incorrect\s+(?:username|email|password|credentials)|wrong\s+(?:username|password)|authentication\s+failed|login\s+failed|sign[-\s]?in\s+failed|do(?:es)?\s+not\s+match\s+any\s+user|account\s+(?:is\s+)?locked|too\s+many\s+failed\s+(?:login|sign[-\s]?in)\s+attempts)\b/i;

/**
 * Masks sensitive credentials inside task preferences before sending to LLMs.
 */
export function sanitizePreferencesForPrompt(preferences = {}) {
  const safe = { ...(preferences ?? {}) };
  if (safe.testAccount && typeof safe.testAccount === "object") {
    const acct = safe.testAccount;
    safe.testAccount = {
      username: acct.username || "",
      passwordHint: acct.password
        ? `Available in secret placeholder "{{TEST_PASSWORD}}"`
        : "Not provided",
    };
  }
  if (Array.isArray(safe.testAccounts)) {
    safe.testAccounts = safe.testAccounts
      .filter((acct) => acct && typeof acct === "object")
      .map((acct, index) => ({
        site: acct.site || `Site ${index + 1}`,
        username: acct.username || "",
        passwordHint: acct.password
          ? `Available in secret placeholder "{{TEST_PASSWORD_${index + 1}}}"`
          : "Not provided",
      }));
  }
  if (safe.uploadedDocuments && typeof safe.uploadedDocuments === "object") {
    const cleanDocs = {};
    for (const [docKey, docInfo] of Object.entries(safe.uploadedDocuments)) {
      if (docInfo && typeof docInfo === "object" && docInfo.originalName) {
        const normalizedKey = docKey
          .replace(/[^a-zA-Z0-9_]/g, "_")
          .toUpperCase();
        cleanDocs[docKey] = {
          originalName: docInfo.originalName,
          filePathPlaceholder: `{{DOC_PATH_${normalizedKey}}}`,
        };
      }
    }
    safe.uploadedDocuments = cleanDocs;
  }
  return safe;
}

const INTERACTIVE_UI_LINE_PATTERN =
  /^\s*-\s*(?:heading|button|checkbox|radio|textbox|combobox|dialog|alert|alertdialog|status|iframe|img|link|label|banner|region|main|form)\b|^\s*Page Title:/i;

function extractInteractiveChallengeLines(snapshotText = "") {
  return String(snapshotText)
    .split("\n")
    .filter((line) => line.length <= 240 && INTERACTIVE_UI_LINE_PATTERN.test(line))
    .join("\n");
}

/**
 * Checks generically from page URL and ARIA snapshot whether the browser is on a login/auth page.
 */
export function isLoginPageObservation(observation = {}) {
  const url = String(observation.pageUrl ?? "");
  const snapshot = String(observation.snapshotText ?? "");
  const hasPasswordField = PASSWORD_INPUT_PATTERN.test(snapshot);
  if (hasPasswordField) {
    return true;
  }
  return AUTH_URL_PATTERN.test(url) && LOGIN_UI_PATTERN.test(snapshot);
}

/**
 * Detects generic authentication blockers/challenges (CAPTCHA, MFA, expired session, or login error).
 * Evaluates interactive challenge widgets/headings/alerts rather than unrelated body paragraphs.
 */
export function detectAuthChallenge(observation = {}) {
  const snapshot = String(observation.snapshotText ?? "");
  if (!snapshot) return null;

  const isAuthPage = isLoginPageObservation(observation);
  const interactiveLines = extractInteractiveChallengeLines(snapshot);
  const scopedText = isAuthPage && snapshot.length < 8000 ? snapshot : interactiveLines;
  if (!scopedText) return null;

  const captchaMatch = scopedText.match(CAPTCHA_PATTERN);
  if (captchaMatch) {
    return { type: "captcha", matchedText: captchaMatch[0] };
  }

  const mfaMatch = scopedText.match(MFA_PATTERN);
  if (mfaMatch) {
    return { type: "mfa", matchedText: mfaMatch[0] };
  }

  const errorMatch = scopedText.match(LOGIN_ERROR_PATTERN);
  if (errorMatch) {
    return { type: "login_error", matchedText: errorMatch[0] };
  }

  const expiredMatch = scopedText.match(SESSION_EXPIRED_PATTERN);
  if (expiredMatch) {
    return { type: "session_expired", matchedText: expiredMatch[0] };
  }

  return null;
}

const TEXTAREA_OR_SEARCH_ELEMENT_PATTERN =
  /\b(search|query|prompt|instruction|task|comment|note|message|description|textarea|editor|find)\b/i;

function collectInspectedText(toolName, args) {
  const parts = [args.element, args.key, args.url];

  // Include args.text ONLY when submitting directly via non-search/non-prompt input
  if (
    toolName === "browser_type" &&
    args.submit === true &&
    !TEXTAREA_OR_SEARCH_ELEMENT_PATTERN.test(String(args.element ?? ""))
  ) {
    parts.push(args.text);
  }

  if (Array.isArray(args.fields)) {
    for (const field of args.fields) {
      if (field && typeof field === "object") {
        parts.push(field.name, field.element);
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
export function assessActionRisk(decision, taskContext = {}, observation = {}) {
  const toolName = decision.toolName ?? "";
  const args = decision.actionArgs ?? {};
  const preferences = taskContext.preferences ?? {};
  const hasTestAccount = Boolean(
    preferences.allowTestAccountLogin ||
      preferences.testAccount ||
      (Array.isArray(preferences.testAccounts) && preferences.testAccounts.length > 0)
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

  const inspectedText = collectInspectedText(toolName, args);
  const isCartOrSearch =
    CART_OR_SEARCH_KEYWORDS.test(inspectedText) ||
    TEXTAREA_OR_SEARCH_ELEMENT_PATTERN.test(String(args.element ?? ""));
  const isAuthOnly = AUTH_KEYWORDS.test(inspectedText);
  const isOnLoginPage = isLoginPageObservation(observation);
  const isExplicitNonAuthSensitive =
    EXPLICIT_NON_AUTH_SENSITIVE_KEYWORDS.test(inspectedText);
  const isAuthorizedTestLoginSubmit =
    hasTestAccount &&
    (isAuthOnly || isOnLoginPage) &&
    !isExplicitNonAuthSensitive &&
    !isCartOrSearch;

  // 0. Typing without submit into an input/textarea is preparation, not submission
  if (toolName === "browser_type" && args.submit !== true) {
    return {
      requiresApproval: false,
      riskLevel: "low",
      reason: null,
    };
  }

  // 1. Always pause before form submission, checkout, payment, or order placement
  const submitOrCheckoutMatch = inspectedText.match(
    FINAL_SUBMIT_OR_CHECKOUT_KEYWORDS
  );
  if (
    submitOrCheckoutMatch &&
    !isAuthorizedTestLoginSubmit &&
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

  // Also catch pressing Enter / typing with submit:true unless it's clearly a search bar or authorized test login
  if (
    ((toolName === "browser_type" && args.submit === true) ||
      (toolName === "browser_press_key" &&
        String(args.key ?? "").toLowerCase() === "enter")) &&
    !isCartOrSearch &&
    !isAuthorizedTestLoginSubmit
  ) {
    return {
      requiresApproval: true,
      riskLevel: "high",
      reason: `Form submission via Enter/${toolName} detected. Human approval required before submitting.`,
    };
  }

  // 2. If LLM explicitly flagged approval (unless it's routine cart/search or allowed test-account login)
  if (decision.requiresApproval) {
    if (isAuthorizedTestLoginSubmit) {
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
  if ((authMatch || (isOnLoginPage && /\b(continue|next|submit|access|enter)\b/i.test(inspectedText))) && !hasTestAccount) {
    return {
      requiresApproval: true,
      riskLevel: "high",
      reason: `Authentication step detected ("${authMatch?.[0] || "Login"}") without test-account auto-login enabled.`,
    };
  }

  return {
    requiresApproval: false,
    riskLevel: "low",
    reason: null,
  };
}
