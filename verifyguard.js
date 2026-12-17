(function () {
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
      bg: "#1b1026",       // Deep purple background
      border: "#7e22ce",   // Purple border
      boxBg: "#29173b",    // Dark violet checkbox
      boxBorder: "#a855f7",// Bright purple checkbox outline
      text: "#e9d5ff",     // Soft lavender text
      subText: "#c084fc",  // Purple org tag
      spinner: "#22c55e",  // Neon green spinner
      success: "#4ade80",  // Bright green success
      failed: "#f43f5e"    // Magenta-red failed
    }
  };

  class VerifyGuardWidget {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.userMode = canvas.getAttribute("user") || "Public";
      this.theme = this.resolveTheme(canvas);

      // Exact 180x60 dimensions
      this.width = 180;
      this.height = 60;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = this.width * dpr;
      canvas.height = this.height * dpr;
      canvas.style.width = `${this.width}px`;
      canvas.style.height = `${this.height}px`;
      canvas.style.cursor = "pointer";
      this.ctx.scale(dpr, dpr);

      // State: "idle" | "verifying" | "success" | "scraper_bot" | "mal_bot"
      this.state = "idle";
      this.mouseMoves = [];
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
      window.addEventListener("mousemove", (e) => {
        if (this.mouseMoves.length < 60) {
          this.mouseMoves.push({ x: e.clientX, y: e.clientY, t: performance.now() });
        }
      });

      this.canvas.addEventListener("click", () => {
        if (this.state === "idle") {
          this.startVerification();
        }
      });
    }

    analyzeClient() {
      const ua = (navigator.userAgent || "").toLowerCase();

      if (SCRAPER_BOTS.some((bot) => ua.includes(bot))) {
        return "scraper_bot";
      }

      if (
        navigator.webdriver ||
        MAL_BOTS.some((bot) => ua.includes(bot)) ||
        !navigator.languages ||
        navigator.languages.length === 0
      ) {
        return "mal_bot";
      }

      if (this.mouseMoves.length < 3) {
        return "mal_bot";
      }

      return "success";
    }

    startVerification() {
      this.state = "verifying";
      const start = performance.now();

      const animate = (now) => {
        this.spinAngle += 0.18;
        this.draw();

        if (now - start < 1200) {
          this.animFrame = requestAnimationFrame(animate);
        } else {
          cancelAnimationFrame(this.animFrame);
          const verdict = this.analyzeClient();
          this.finish(verdict);
        }
      };

      this.animFrame = requestAnimationFrame(animate);
    }

    finish(verdict) {
      this.state = verdict;
      this.canvas.style.cursor = "default";
      this.canvas.setAttribute("data-status", verdict);

      this.canvas.dispatchEvent(
        new CustomEvent("verifyguard", {
          detail: {
            org: "RizzVerifyGuard",
            status: verdict,
            user: this.userMode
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

      // Outer container
      ctx.fillStyle = t.bg;
      ctx.strokeStyle = t.border;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(1, 1, this.width - 2, this.height - 2, 7);
      ctx.fill();
      ctx.stroke();

      // Left checkbox / status icon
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
        ctx.arc(boxX + 12, boxY + 12, 9, this.spinAngle, this.spinAngle + Math.PI * 1.4);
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

      // Main label text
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

      // Subtle RizzVerifyGuard org tag at the bottom
      ctx.fillStyle = t.subText;
      ctx.font = "500 9px system-ui, sans-serif";
      ctx.fillText("by RizzVerifyGuard", 44, 46);
    }
  }

  function initVerifyGuard() {
    // Supports id="VerifyGuard" or id="VerifyGuard-dark" / id="VerifyGuard-green-purple"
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
