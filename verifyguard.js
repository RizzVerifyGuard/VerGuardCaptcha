/**
 * VerifyGuard.js by RizzVerifyGuard
 * Drop-in 180x60 Canvas CAPTCHA with Bot/Scraper Detection,
 * Plan Quota Enforcement, Domain-Locked API Keys, and Themes.
 */
(function () {
  const SERVER_URL = "https://greatgamesguy67alt.pythonanywhere.com";
  const MASTER_API_KEY =
    "UtilsPoopPeeWhatWhatWasITypingAgainIThinkIForgotOhLookAShinyCloudMyCatIsOnKeyboard0123djijdhbhjiji0123AyooThatsSussyYouRizzSigmaAyooThatDihIsRockSolid";

  // Plan request limits per GuardUser_<username>
  const PLAN_LIMITS = {
    free: 3000,
    plus: 50000,
    pro: 80000,
    max: 1000000,
    owner: Infinity,
    dev: Infinity
  };

  // Known search/crawler user-agent signatures
  const SCRAPER_BOTS = [
    "googlebot",
    "grapegreenbot",
    "bingbot",
    "slurp",
    "duckduckbot",
    "baiduspider",
    "yandexbot",
    "ahrefsbot",
    "semrushbot"
  ];

  // Known headless/automated browser & CLI signatures
  const MAL_BOTS = [
    "headlesschrome",
    "phantomjs",
    "selenium",
    "puppeteer",
    "playwright",
    "curl",
    "wget",
    "python-requests",
    "scrapy"
  ];

  // Supported visual themes (light, dark, green-purple)
  const THEMES = {
    light: {
      bg: "#f9fafb",
      border: "#d1d5db",
      boxBg: "#ffffff",
      boxBorder: "#9ca3af",
      text: "#111827",
      subText: "#6b7280",
      spinner: "#2563eb",
      success: "#16a34a",
      failed: "#dc2626"
    },
    dark: {
      bg: "#18181b",
      border: "#3f3f46",
      boxBg: "#27272a",
      boxBorder: "#71717a",
      text: "#f4f4f5",
      subText: "#a1a1aa",
      spinner: "#60a5fa",
      success: "#4ade80",
      failed: "#f87171"
    },
    "green-purple": {
      bg: "#1b1026",
      border: "#7e22ce",
      boxBg: "#29173b",
      boxBorder: "#a855f7",
      text: "#e9d5ff",
      subText: "#c084fc",
      spinner: "#22c55e",
      success: "#4ade80",
      failed: "#f43f5e"
    }
  };

  // --- Backend Storage Helpers ---
  async function loadPool(poolName) {
    const res = await fetch(`${SERVER_URL}/api/pool/${encodeURIComponent(poolName)}`, {
      headers: { "X-API-Key": MASTER_API_KEY }
    });
    return res.json();
  }

  async function patchPool(poolName, updates) {
    const res = await fetch(`${SERVER_URL}/api/save`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": MASTER_API_KEY
      },
      body: JSON.stringify({ collection_name: poolName, ...updates })
    });
    return res.json();
  }

  function normalizeDomain(urlOrDomain) {
    if (!urlOrDomain) return "";
    return urlOrDomain
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "")
      .replace(/^www\./, "")
      .trim();
  }

  class VerifyGuardWidget {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");

      // Read configuration attributes from <canvas>
      this.username = canvas.getAttribute("user") || "Public";
      this.clientApiKey =
        canvas.getAttribute("key") ||
        canvas.getAttribute("api-key") ||
        canvas.getAttribute("data-key") ||
        "";
      this.theme = this.resolveTheme(canvas);

      // Fixed 180x60 dimensions scaled for high-DPI displays
      this.width = 180;
      this.height = 60;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = this.width * dpr;
      canvas.height = this.height * dpr;
      canvas.style.width = `${this.width}px`;
      canvas.style.height = `${this.height}px`;
      canvas.style.cursor = "pointer";
      this.ctx.scale(dpr, dpr);

      // Widget state: "idle" | "verifying" | "success" | "scraper_bot" | "mal_bot" | error reasons
      this.state = "idle";
      this.mouseMoves = [];
      this.hasTouch = false;
      this.spinAngle = 0;
      this.animFrame = null;

      this.bindEvents();
      this.draw();
    }

    resolveTheme(canvas) {
      const hint = [
        canvas.getAttribute("theme"),
        canvas.getAttribute("data-theme"),
        canvas.id,
        canvas.className
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      if (hint.includes("green") || hint.includes("purple")) {
        return THEMES["green-purple"];
      }
      if (hint.includes("dark")) {
        return THEMES.dark;
      }
      return THEMES.light;
    }

    bindEvents() {
      // Track human pointer entropy
      window.addEventListener(
        "mousemove",
        (e) => {
          if (this.mouseMoves.length < 60) {
            this.mouseMoves.push({
              x: e.clientX,
              y: e.clientY,
              t: performance.now()
            });
          }
        },
        { passive: true }
      );

      // Track touch interaction for mobile/tablet users
      window.addEventListener(
        "touchstart",
        () => {
          this.hasTouch = true;
        },
        { passive: true }
      );

      this.canvas.addEventListener("click", () => {
        if (this.state === "idle") {
          this.startVerification();
        }
      });
    }

    analyzeBotBehavior() {
      const ua = (navigator.userAgent || "").toLowerCase();

      // 1. Check known scraper crawlers (Googlebot, GrapeGreenBot, etc.)
      if (SCRAPER_BOTS.some((bot) => ua.includes(bot))) {
        return "scraper_bot";
      }

      // 2. Check malicious/automation headers & WebDriver flags
      if (
        navigator.webdriver ||
        MAL_BOTS.some((bot) => ua.includes(bot)) ||
        !navigator.languages ||
        navigator.languages.length === 0
      ) {
        return "mal_bot";
      }

      // 3. Require either natural mouse movement OR touch interaction
      if (!this.hasTouch && this.mouseMoves.length < 3) {
        return "mal_bot";
      }

      return "success";
    }

    async verifyAccountQuotaAndDomain() {
      // Public mode skips account lookup
      if (!this.username || this.username.toLowerCase() === "public") {
        return { allowed: true, plan: "public" };
      }

      try {
        const poolName = `GuardUser_${this.username}`;
        const res = await loadPool(poolName);

        if (!res || res.error || !res.data) {
          return { allowed: false, reason: "invalid_user" };
        }

        const userData = res.data;
        const plan = (userData.plan || "free").toLowerCase();
        const maxRequests = PLAN_LIMITS[plan] ?? PLAN_LIMITS.free;
        const usedRequests = Number(userData.requestsUsed || 0);

        // 1. Enforce plan request cap
        if (usedRequests >= maxRequests) {
          return { allowed: false, reason: "quota_exceeded", plan };
        }

        // 2. Validate API key & attached domain against current URL
        const keys = Array.isArray(userData.keys) ? userData.keys : [];
        const currentHost = normalizeDomain(window.location.hostname);

        if (!this.clientApiKey) {
          return { allowed: false, reason: "missing_api_key", plan };
        }

        const matchedKey = keys.find((k) => k && k.key === this.clientApiKey);
        if (!matchedKey) {
          return { allowed: false, reason: "invalid_api_key", plan };
        }

        const allowedDomain = normalizeDomain(matchedKey.domain);
        const isLocal =
          currentHost === "localhost" ||
          currentHost === "127.0.0.1" ||
          currentHost === "";
        const domainMatches =
          isLocal ||
          (allowedDomain &&
            (currentHost === allowedDomain ||
              currentHost.endsWith(`.${allowedDomain}`)));

        if (!domainMatches) {
          return { allowed: false, reason: "domain_mismatch", plan };
        }

        // 3. Increment request usage counter
        await patchPool(poolName, {
          requestsUsed: usedRequests + 1,
          lastUsedAt: Date.now()
        });

        return { allowed: true, plan };
      } catch (err) {
        return { allowed: false, reason: "network_error" };
      }
    }

    startVerification() {
      this.state = "verifying";

      const animate = () => {
        this.spinAngle += 0.18;
        this.draw();
        if (this.state === "verifying") {
          this.animFrame = requestAnimationFrame(animate);
        }
      };
      this.animFrame = requestAnimationFrame(animate);

      // Run backend quota/domain validation + 1.1s behavioral check
      Promise.all([
        this.verifyAccountQuotaAndDomain(),
        new Promise((resolve) => setTimeout(resolve, 1100))
      ]).then(([accountCheck]) => {
        cancelAnimationFrame(this.animFrame);

        if (!accountCheck.allowed) {
          this.finish(accountCheck.reason, accountCheck.plan);
          return;
        }

        const botVerdict = this.analyzeBotBehavior();
        this.finish(botVerdict, accountCheck.plan);
      });
    }

    finish(verdict, plan = "public") {
      this.state = verdict;
      this.canvas.style.cursor = "default";
      this.canvas.setAttribute("data-status", verdict);

      this.canvas.dispatchEvent(
        new CustomEvent("verifyguard", {
          detail: {
            org: "RizzVerifyGuard",
            user: this.username,
            plan,
            status: verdict
          },
          bubbles: true
        })
      );

      this.draw();
    }

    draw() {
      const ctx = this.ctx;
      const t = this.theme;
      ctx.clearRect(0, 0, this.width, this.height);

      // Outer card
      ctx.fillStyle = t.bg;
      ctx.strokeStyle = t.border;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(1, 1, this.width - 2, this.height - 2, 7);
      ctx.fill();
      ctx.stroke();

      // Checkbox / indicator
      const boxX = 12;
      const boxY = 18;
      const boxSize = 24;

      if (this.state === "idle") {
        ctx.fillStyle = t.boxBg;
        ctx.strokeStyle = t.boxBorder;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxSize, boxSize, 4);
        ctx.fill();
        ctx.stroke();
      } else if (this.state === "verifying") {
        ctx.strokeStyle = t.spinner;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(
          boxX + 12,
          boxY + 12,
          9,
          this.spinAngle,
          this.spinAngle + Math.PI * 1.4
        );
        ctx.stroke();
      } else if (this.state === "success") {
        ctx.strokeStyle = t.success;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(boxX + 5, boxY + 13);
        ctx.lineTo(boxX + 10, boxY + 18);
        ctx.lineTo(boxX + 19, boxY + 7);
        ctx.stroke();
      } else {
        ctx.strokeStyle = t.failed;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(boxX + 6, boxY + 6);
        ctx.lineTo(boxX + 18, boxY + 18);
        ctx.moveTo(boxX + 18, boxY + 6);
        ctx.lineTo(boxX + 6, boxY + 18);
        ctx.stroke();
      }

      // Public-facing label text
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      if (this.state === "idle") {
        ctx.fillStyle = t.text;
        ctx.fillText("VerGuardCaptcha", 44, 31);
      } else if (this.state === "verifying") {
        ctx.fillStyle = t.text;
        ctx.fillText("Checking...", 44, 31);
      } else if (this.state === "success") {
        ctx.fillStyle = t.success;
        ctx.fillText("Success", 44, 31);
      } else {
        ctx.fillStyle = t.failed;
        ctx.fillText("Failed", 44, 31);
      }

      // Organization subtitle
      ctx.fillStyle = t.subText;
      ctx.font = "500 9px system-ui, sans-serif";
      ctx.fillText("by RizzVerifyGuard", 44, 46);
    }
  }

  function initVerifyGuard() {
    const canvases = document.querySelectorAll('canvas[id^="VerifyGuard"]');
    canvases.forEach((canvas) => {
      if (!canvas.dataset.vgInit) {
        canvas.dataset.vgInit = "true";
        new VerifyGuardWidget(canvas);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initVerifyGuard);
  } else {
    initVerifyGuard();
  }
})();
