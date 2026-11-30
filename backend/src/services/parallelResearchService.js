import { chromium } from "playwright";

const MAX_CONCURRENCY = process.env.RENDER ? 2 : 3;
const DEFAULT_NAV_TIMEOUT_MS = process.env.RENDER ? 14000 : 8500;
const IDLE_BROWSER_CLOSE_MS = 120_000;

const BLOCKED_RESOURCE_TYPES = new Set(["image", "media", "font"]);
const BLOCKED_TRACKER_PATTERN =
  /(doubleclick\.net|googlesyndication\.com|google-analytics\.com|googletagmanager\.com|hotjar\.com|clarity\.ms|scorecardresearch\.com|facebook\.net\/.*signals|adservice\.google)/i;
const CHALLENGE_DETECTION_PATTERN =
  /\b(cf-turnstile|verify you are human|just a moment\.\.\.|enable cookies|captcha|recaptcha|hcaptcha|access denied|attention required!\s*\|\s*cloudflare)\b/i;

let sharedBrowserPromise = null;
let sharedBrowserRef = null;
let activeWorkerCount = 0;
let idleCloseTimer = null;

function clearIdleTimer() {
  if (idleCloseTimer) {
    clearTimeout(idleCloseTimer);
    idleCloseTimer = null;
  }
}

function scheduleIdleClose() {
  clearIdleTimer();
  if (activeWorkerCount > 0 || !sharedBrowserRef) return;
  idleCloseTimer = setTimeout(() => {
    idleCloseTimer = null;
    if (activeWorkerCount === 0 && sharedBrowserRef) {
      const b = sharedBrowserRef;
      sharedBrowserRef = null;
      sharedBrowserPromise = null;
      void b.close().catch(() => {});
    }
  }, IDLE_BROWSER_CLOSE_MS);
  idleCloseTimer.unref?.();
}

async function getResearchBrowser() {
  clearIdleTimer();
  if (sharedBrowserRef && sharedBrowserRef.isConnected()) {
    return sharedBrowserRef;
  }
  if (!sharedBrowserPromise) {
    sharedBrowserPromise = chromium
      .launch({
        headless: true,
        args: [
          "--disable-dev-shm-usage",
          "--no-first-run",
          ...(process.platform === "linux"
            ? ["--no-sandbox", "--disable-setuid-sandbox"]
            : []),
        ],
      })
      .then((browser) => {
        sharedBrowserRef = browser;
        browser.on("disconnected", () => {
          if (sharedBrowserRef === browser) {
            sharedBrowserRef = null;
            sharedBrowserPromise = null;
          }
        });
        return browser;
      })
      .catch((err) => {
        sharedBrowserPromise = null;
        sharedBrowserRef = null;
        throw err;
      });
  }
  return sharedBrowserPromise;
}

export async function closeParallelResearchPool() {
  clearIdleTimer();
  const browser = sharedBrowserRef;
  sharedBrowserRef = null;
  sharedBrowserPromise = null;
  if (browser) {
    await browser.close().catch(() => {});
  }
}

function normalizeUrlKey(raw) {
  try {
    const u = new URL(String(raw ?? "").trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.toString().replace(/\/+$/, "").toLowerCase();
  } catch {
    return null;
  }
}

function parseNumericPrice(rawPrice) {
  if (typeof rawPrice === "number" && Number.isFinite(rawPrice) && rawPrice >= 0) {
    return rawPrice;
  }
  if (typeof rawPrice !== "string") return null;
  const cleaned = rawPrice.replace(/,/g, "");
  const match = cleaned.match(/(\d+(?:\.\d{1,2})?)/);
  if (!match) return null;
  const val = Number(match[1]);
  return Number.isFinite(val) && val >= 0 ? val : null;
}

function flattenJsonLdEntities(rawBlocks) {
  const out = [];
  for (const raw of rawBlocks) {
    try {
      const parsed = JSON.parse(raw);
      const stack = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (stack.length) {
        const node = stack.shift();
        if (!node || typeof node !== "object") continue;
        if (Array.isArray(node["@graph"])) {
          stack.push(...node["@graph"]);
        }
        out.push(node);
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return out;
}

function deriveQuickItemFromDom(dom) {
  const entities = flattenJsonLdEntities(dom.jsonLdBlocks ?? []);
  let site = null;
  try {
    site = new URL(dom.finalUrl).hostname.replace(/^www\./, "");
  } catch {
    site = null;
  }

  let priceStr = null;
  let numericPrice = null;
  let currency = dom.metaPriceCurrency || null;
  let rating = null;
  let availability = null;
  let brandOrOrg = dom.metaSiteName || null;
  let title = dom.heading || dom.ogTitle || dom.title || "";
  let description = dom.metaDescription || "";

  for (const node of entities) {
    const typeVal = String(node["@type"] || "").toLowerCase();
    if (!title && typeof node.name === "string") {
      title = node.name.trim();
    }
    if (!description && typeof node.description === "string") {
      description = node.description.trim();
    }
    if (
      !brandOrOrg &&
      node.brand &&
      typeof node.brand === "object" &&
      typeof node.brand.name === "string"
    ) {
      brandOrOrg = node.brand.name.trim();
    }
    if (
      !brandOrOrg &&
      node.hiringOrganization &&
      typeof node.hiringOrganization === "object" &&
      typeof node.hiringOrganization.name === "string"
    ) {
      brandOrOrg = node.hiringOrganization.name.trim();
    }
    if (node.offers) {
      const offer = Array.isArray(node.offers) ? node.offers[0] : node.offers;
      if (offer && typeof offer === "object") {
        if (offer.price !== undefined && offer.price !== null) {
          numericPrice = parseNumericPrice(String(offer.price));
          currency = offer.priceCurrency || currency || null;
          priceStr = currency ? `${currency} ${offer.price}` : String(offer.price);
        }
        if (typeof offer.availability === "string" && !availability) {
          availability = offer.availability
            .split("/")
            .pop()
            ?.replace(/([a-z])([A-Z])/g, "$1 $2") || null;
        }
      }
    }
    if (typeVal.includes("offer") && node.price !== undefined && numericPrice === null) {
      numericPrice = parseNumericPrice(String(node.price));
      currency = node.priceCurrency || currency || null;
      priceStr = currency ? `${currency} ${node.price}` : String(node.price);
    }
    if (node.aggregateRating && typeof node.aggregateRating === "object" && !rating) {
      const rv = node.aggregateRating.ratingValue;
      const rc = node.aggregateRating.ratingCount || node.aggregateRating.reviewCount;
      if (rv !== undefined) {
        rating = rc ? `${rv} (${rc} reviews)` : `${rv}`;
      }
    }
  }

  if (!priceStr && dom.metaPriceAmount) {
    numericPrice = parseNumericPrice(dom.metaPriceAmount);
    priceStr = currency
      ? `${currency} ${dom.metaPriceAmount}`
      : String(dom.metaPriceAmount);
  }

  // Conservative visible DOM price fallback (e.g. product price badges like £51.77, ₹1,499, $299)
  if (!priceStr && dom.domPriceText) {
    const m = dom.domPriceText.match(/([£$€₹]|INR|USD|GBP|EUR)\s*[\d,]+(?:\.\d{1,2})?/i);
    if (m) {
      priceStr = m[0].trim();
      numericPrice = parseNumericPrice(priceStr);
      const sym = m[1].toUpperCase();
      currency =
        sym === "£"
          ? "GBP"
          : sym === "$"
          ? "USD"
          : sym === "€"
          ? "EUR"
          : sym === "₹"
          ? "INR"
          : sym;
    }
  }

  if (!rating && dom.domRatingText) {
    rating = dom.domRatingText;
  }
  if (!availability && dom.domAvailabilityText) {
    availability = dom.domAvailabilityText;
  }

  const cleanTitle = title.replace(/\s+/g, " ").trim();
  if (!cleanTitle) return null;

  const snippet = (description || dom.mainText || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 260);

  return {
    title: cleanTitle,
    subtitle: brandOrOrg || site || null,
    locationOrContext: null,
    details: snippet || `Observed directly at ${dom.finalUrl}.`,
    sourceUrl: dom.finalUrl,
    sourceSite: site,
    price: priceStr,
    numericPrice,
    currency,
    variant: null,
    specifications: null,
    rating,
    availability,
    deliveryOrTimeline: null,
    sellerOrOrganization: brandOrOrg || site,
    rank: null,
    rankReason: null,
    verificationStatus: "verified",
  };
}

function buildSnapshotTextFromDom(dom) {
  const parts = [
    `Page URL: ${dom.finalUrl}`,
    `Page Title: ${dom.title || dom.heading || "Untitled"}`,
  ];
  if (dom.heading && dom.heading !== dom.title) {
    parts.push(`Heading: ${dom.heading}`);
  }
  if (dom.metaDescription) {
    parts.push(`Meta Description: ${dom.metaDescription}`);
  }
  if (dom.domPriceText || dom.metaPriceAmount) {
    parts.push(
      `Observed Price Signal: ${dom.domPriceText || `${dom.metaPriceCurrency || ""} ${dom.metaPriceAmount}`.trim()}`
    );
  }
  if (dom.domRatingText) {
    parts.push(`Observed Rating Signal: ${dom.domRatingText}`);
  }
  if (dom.domAvailabilityText) {
    parts.push(`Observed Availability: ${dom.domAvailabilityText}`);
  }
  if (dom.jsonLdBlocks?.length) {
    parts.push(`Structured JSON-LD:\n${dom.jsonLdBlocks.join("\n").slice(0, 2500)}`);
  }
  if (dom.mainText) {
    parts.push(`Visible Content:\n${dom.mainText.slice(0, 8000)}`);
  }
  if (dom.links?.length) {
    parts.push(
      `Direct Links:\n${dom.links
        .slice(0, 12)
        .map((l) => `- ${l.label}: ${l.url}`)
        .join("\n")}`
    );
  }
  return parts.join("\n\n");
}

async function inspectSingleUrlOnce(browser, url, { signal, timeoutMs }) {
  if (signal?.aborted) {
    return { ok: false, url, status: "aborted", error: "Inspection aborted." };
  }

  let context = null;
  const startedAt = Date.now();
  try {
    context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      ignoreHTTPSErrors: true,
    });

    await context.route("**/*", (route) => {
      const req = route.request();
      if (
        BLOCKED_RESOURCE_TYPES.has(req.resourceType()) ||
        BLOCKED_TRACKER_PATTERN.test(req.url())
      ) {
        return route.abort().catch(() => {});
      }
      return route.continue().catch(() => {});
    });

    const page = await context.newPage();
    page.setDefaultNavigationTimeout(timeoutMs);
    page.setDefaultTimeout(5000);

    const onAbort = () => {
      void context?.close().catch(() => {});
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      const response = await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });

      const httpStatus = response ? response.status() : 200;
      if (httpStatus >= 400) {
        return {
          ok: false,
          url,
          finalUrl: page.url() || url,
          status: httpStatus === 403 || httpStatus === 429 ? "blocked" : "http_error",
          httpStatus,
          durationMs: Date.now() - startedAt,
          error: `Website responded with HTTP ${httpStatus}`,
        };
      }

      // Brief DOM readiness settle ONLY if body text is not yet populated
      await page
        .waitForFunction(
          () => (document.body?.innerText || "").trim().length > 100,
          { timeout: 550 }
        )
        .catch(() => {});

      const domData = await page.evaluate(() => {
        const title = (document.title || "").trim();
        const heading =
          (document.querySelector("h1")?.textContent || "").replace(/\s+/g, " ").trim();
        const metaDescription =
          document
            .querySelector('meta[name="description"], meta[property="og:description"]')
            ?.getAttribute("content")
            ?.trim() || "";
        const ogTitle =
          document
            .querySelector('meta[property="og:title"]')
            ?.getAttribute("content")
            ?.trim() || "";
        const metaSiteName =
          document
            .querySelector('meta[property="og:site_name"]')
            ?.getAttribute("content")
            ?.trim() || "";
        const metaPriceAmount =
          document
            .querySelector(
              'meta[property="product:price:amount"], meta[property="og:price:amount"]'
            )
            ?.getAttribute("content")
            ?.trim() || "";
        const metaPriceCurrency =
          document
            .querySelector(
              'meta[property="product:price:currency"], meta[property="og:price:currency"]'
            )
            ?.getAttribute("content")
            ?.trim() || "";

        const priceEl = document.querySelector(
          '[class*="price_color"], [class*="price" i], [data-testid*="price" i], [itemprop="price"]'
        );
        const domPriceText = priceEl
          ? (priceEl.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60)
          : "";

        const ratingEl = document.querySelector(
          '[class*="star-rating"], [class*="rating" i], [itemprop="ratingValue"]'
        );
        let domRatingText = "";
        if (ratingEl) {
          const cls = ratingEl.className || "";
          const starClass = String(cls).match(/star-rating\s+([A-Za-z]+)/i);
          if (starClass) {
            domRatingText = `${starClass[1]} stars`;
          } else {
            domRatingText = (
              ratingEl.getAttribute("aria-label") ||
              ratingEl.textContent ||
              ""
            )
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 50);
          }
        }

        const availEl = document.querySelector(
          '[class*="availability" i], [class*="instock" i], [itemprop="availability"]'
        );
        const domAvailabilityText = availEl
          ? (availEl.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80)
          : "";

        const jsonLdBlocks = Array.from(
          document.querySelectorAll('script[type="application/ld+json"]')
        )
          .map((el) => (el.textContent || "").trim())
          .filter(Boolean)
          .slice(0, 4);

        const mainRoot =
          document.querySelector("main, article, [role='main']") || document.body;
        const mainText = (mainRoot?.innerText || "")
          .replace(/\n{3,}/g, "\n\n")
          .replace(/[ \t]{2,}/g, " ")
          .trim()
          .slice(0, 9000);

        const links = Array.from(document.querySelectorAll("a[href]"))
          .map((a) => {
            const href = a.href || "";
            const label = (a.textContent || "").replace(/\s+/g, " ").trim();
            return { href, label };
          })
          .filter(
            (l) =>
              l.label.length > 1 &&
              (l.href.startsWith("http://") || l.href.startsWith("https://"))
          )
          .slice(0, 15)
          .map((l) => ({ label: l.label.slice(0, 90), url: l.href }));

        return {
          finalUrl: window.location.href,
          title,
          heading,
          ogTitle,
          metaSiteName,
          metaDescription,
          metaPriceAmount,
          metaPriceCurrency,
          domPriceText,
          domRatingText,
          domAvailabilityText,
          jsonLdBlocks,
          mainText,
          links,
        };
      });

      const combinedCheck = `${domData.title} ${domData.mainText.slice(0, 1200)}`;
      if (CHALLENGE_DETECTION_PATTERN.test(combinedCheck)) {
        return {
          ok: false,
          url,
          finalUrl: domData.finalUrl,
          status: "blocked",
          durationMs: Date.now() - startedAt,
          error:
            "Anti-bot or CAPTCHA challenge detected on target page; skipping without bypassing.",
        };
      }

      const snapshotText = buildSnapshotTextFromDom(domData);
      const quickItem = deriveQuickItemFromDom(domData);

      return {
        ok: true,
        url,
        finalUrl: domData.finalUrl,
        pageUrl: domData.finalUrl,
        pageTitle: domData.title || domData.heading || "",
        snapshotText,
        quickItem,
        durationMs: Date.now() - startedAt,
      };
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? "Navigation error");
    const isTimeout = /timeout/i.test(msg);
    return {
      ok: false,
      url,
      status: signal?.aborted ? "aborted" : isTimeout ? "timeout" : "error",
      durationMs: Date.now() - startedAt,
      error: msg.split("\n")[0].slice(0, 220),
    };
  } finally {
    if (context) {
      await context.close().catch(() => {});
    }
  }
}

/**
 * Inspects a batch of independent public URLs concurrently using a bounded worker pool
 * of isolated headless browser contexts (separate from the interactive Playwright MCP tab),
 * streaming verified results progressively as each URL finishes.
 *
 * @param {string[]} urls
 * @param {{
 *   concurrency?: number,
 *   timeoutMs?: number,
 *   cachedObservations?: Map<string, { pageUrl: string, pageTitle?: string, snapshotText?: string }>,
 *   signal?: AbortSignal,
 *   onSourceResult?: (outcome: Record<string, unknown>, completedCount: number, totalCount: number) => Promise<void> | void
 * }} [options]
 */
export async function batchInspectUrls(urls = [], options = {}) {
  const concurrency = Math.max(
    1,
    Math.min(MAX_CONCURRENCY, Number(options.concurrency) || MAX_CONCURRENCY)
  );
  const timeoutMs = Number(options.timeoutMs) || DEFAULT_NAV_TIMEOUT_MS;
  const cachedObservations = options.cachedObservations;
  const signal = options.signal;
  const onSourceResult = options.onSourceResult;

  const uniqueQueue = [];
  const seenKeys = new Set();
  for (const raw of Array.isArray(urls) ? urls : []) {
    const key = normalizeUrlKey(raw);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    uniqueQueue.push(String(raw).trim());
    if (uniqueQueue.length >= 6) break;
  }

  if (uniqueQueue.length === 0) {
    return { results: [], completedCount: 0, totalCount: 0 };
  }

  const results = [];
  let completedCount = 0;

  // Serve cached observations immediately without reopening pages
  const pendingUrls = [];
  for (const url of uniqueQueue) {
    let cachedHit = null;
    if (cachedObservations instanceof Map) {
      if (cachedObservations.has(url)) {
        cachedHit = cachedObservations.get(url);
      } else {
        const key = normalizeUrlKey(url);
        for (const [k, obs] of cachedObservations.entries()) {
          if (normalizeUrlKey(k) === key && (obs?.snapshotText?.length ?? 0) > 120) {
            cachedHit = obs;
            break;
          }
        }
      }
    }

    if (cachedHit) {
      completedCount += 1;
      const outcome = {
        ok: true,
        cached: true,
        url,
        finalUrl: cachedHit.pageUrl || url,
        pageUrl: cachedHit.pageUrl || url,
        pageTitle: cachedHit.pageTitle || "",
        snapshotText: cachedHit.snapshotText || "",
        quickItem: null,
        durationMs: 0,
      };
      results.push(outcome);
      if (onSourceResult) {
        await onSourceResult(outcome, completedCount, uniqueQueue.length);
      }
    } else {
      pendingUrls.push(url);
    }
  }

  if (pendingUrls.length === 0) {
    return { results, completedCount, totalCount: uniqueQueue.length };
  }

  const browser = await getResearchBrowser();
  let nextIndex = 0;

  const runWorker = async () => {
    while (true) {
      if (signal?.aborted) return;
      const idx = nextIndex++;
      if (idx >= pendingUrls.length) return;
      const targetUrl = pendingUrls[idx];

      activeWorkerCount += 1;
      try {
        let outcome = await inspectSingleUrlOnce(browser, targetUrl, {
          signal,
          timeoutMs,
        });

        // Bounded 1 retry with short backoff on transient network timeout/error
        if (
          !outcome.ok &&
          (outcome.status === "timeout" || outcome.status === "error") &&
          !signal?.aborted
        ) {
          await new Promise((r) => setTimeout(r, 250));
          if (!signal?.aborted) {
            outcome = await inspectSingleUrlOnce(browser, targetUrl, {
              signal,
              timeoutMs,
            });
          }
        }

        completedCount += 1;
        results.push(outcome);
        if (onSourceResult && !signal?.aborted) {
          await onSourceResult(outcome, completedCount, uniqueQueue.length);
        }
      } finally {
        activeWorkerCount = Math.max(0, activeWorkerCount - 1);
      }
    }
  };

  try {
    const workerCount = Math.min(concurrency, pendingUrls.length);
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  } finally {
    scheduleIdleClose();
  }

  return {
    results,
    completedCount,
    totalCount: uniqueQueue.length,
  };
}
