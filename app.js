/* =====================================================================
   Balotra Rajasthan Spiritual Shibir — Interactive Application Engine
   100% Static • Zero Build Step • GitHub Pages & file:// Ready
   ===================================================================== */

(function () {
  "use strict";

  const STORAGE_KEY = "balotra_shibir_state_v1";
  const FONT_STEPS = ["sm", "md", "lg", "xl"];
  const OPTION_LETTERS = ["A", "B", "C", "D"];

  // ---------- Default Persistent State ----------
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          lang: ["gu", "hi", "en"].includes(parsed.lang) ? parsed.lang : "gu",
          theme: parsed.theme === "dark" ? "dark" : "light",
          font: FONT_STEPS.includes(parsed.font) ? parsed.font : "md",
          completed: parsed.completed && typeof parsed.completed === "object" ? parsed.completed : {},
          bookmarks: parsed.bookmarks && typeof parsed.bookmarks === "object" ? parsed.bookmarks : {},
          notes: parsed.notes && typeof parsed.notes === "object" ? parsed.notes : {},
          quizBest: parsed.quizBest && typeof parsed.quizBest === "object" ? parsed.quizBest : {},
          qStats: parsed.qStats && typeof parsed.qStats === "object" ? parsed.qStats : {
            simple: { right: 0, total: 0 },
            medium: { right: 0, total: 0 },
            hard: { right: 0, total: 0 },
            content: { right: 0, total: 0 },
            application: { right: 0, total: 0 },
          },
          lastOpened: parsed.lastOpened || null,
        };
      }
    } catch (_) { /* ignore storage errors */ }
    return {
      lang: "gu",
      theme: "light",
      font: "md",
      completed: {},
      bookmarks: {},
      notes: {},
      quizBest: {},
      qStats: {
        simple: { right: 0, total: 0 },
        medium: { right: 0, total: 0 },
        hard: { right: 0, total: 0 },
        content: { right: 0, total: 0 },
        application: { right: 0, total: 0 },
      },
      lastOpened: null,
    };
  }

  const state = loadState();
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
  }

  // ---------- Ephemeral UI State ----------
  const ui = {
    view: "shibir",         // shibir | library | learnings | quiz | detail
    selectedDay: 1,
    activeVideoKey: null,   // e.g. "video_D1S1"
    detailTab: "learnings", // learnings | quiz | notes
    quoteIdx: 0,
    // Library filters
    libQuery: "",
    libFormat: "all",       // all | video | podcast
    libDay: "all",          // all | 1 | 2 | 3 | 4
    libStatus: "all",       // all | completed | pending | bookmarked
    // Vault filters
    vaultMode: "learnings", // learnings | quotes | parables | practice
    vaultDay: "all",
    vaultFormat: "all",
    // Detail Quiz configuration & session
    dqDiff: "all",
    dqSource: "all",
    dqShuffle: true,
    detailQuiz: null,
    // Custom Arena Quiz configuration & session
    cqDay: "all",
    cqFormat: "all",
    cqDiff: "all",
    cqSource: "all",
    cqCount: 12,
    cqShuffle: true,
    arenaQuiz: null,
    showReview: false,
  };

  let DATA = null; // Loaded from window.SHIBIR_DATA
  let ALL_ITEMS = [];
  let ITEM_BY_KEY = {};
  let toastTimer = null;

  // ---------- Helpers ----------
  function t(key) {
    const langDict = window.UI_STRINGS[state.lang] || window.UI_STRINGS.gu;
    return langDict[key] ?? window.UI_STRINGS.gu[key] ?? key;
  }
  function tr(obj) {
    if (!obj) return "";
    if (typeof obj === "string") return obj;
    return obj[state.lang] || obj.gu || obj.en || obj.hi || "";
  }
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  function fmtDuration(sec) {
    const s = parseInt(sec, 10) || 0;
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, "0")}`;
  }
  function thumbUrl(videoId) {
    return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
  }
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(t("copied"))).catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }
  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); showToast(t("copied")); } catch (_) {}
    document.body.removeChild(ta);
  }
  function openWhatsApp(text) {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }
  function shuffleArr(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function diffLabel(d) {
    if (d === "simple") return t("diffSimple");
    if (d === "medium") return t("diffMedium");
    return t("diffHard");
  }
  function sourceLabel(s) {
    return s === "content"
      ? (state.lang === "gu" ? "વિડીયો સામગ્રી" : state.lang === "hi" ? "वीडियो सामग्री" : "Video Content")
      : (state.lang === "gu" ? "વ્યવહારુ / તાર્કિક" : state.lang === "hi" ? "व्यावहारिक / तार्किक" : "Practical / Logic");
  }
  function completedCount() {
    return ALL_ITEMS.filter((it) => state.completed[it.key]).length;
  }
  function avgBestScore() {
    const vals = Object.values(state.quizBest).map((x) => (typeof x === "object" ? x.pct : x)).filter((v) => typeof v === "number");
    if (!vals.length) return 0;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }
  function itemSortOrder(a, b) {
    if (a.day !== b.day) return a.day - b.day;
    if (a.session !== b.session) return a.session - b.session;
    return a.type === "video" ? -1 : 1;
  }

  // ---------- Theme, Font, Lang Application ----------
  function applyShellPreferences() {
    document.documentElement.lang = state.lang;
    document.documentElement.setAttribute("data-theme", state.theme);
    document.documentElement.setAttribute("data-font", state.font);
    const ti = document.getElementById("themeIcon");
    if (ti) ti.textContent = state.theme === "dark" ? "☀" : "☾";

    document.querySelectorAll(".lang-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.lang === state.lang);
    });

    const appTitleEl = document.getElementById("brandAppTitle");
    const title = document.getElementById("brandTitle");
    const footerAppTitle = document.getElementById("footerAppTitle");
    if (appTitleEl) appTitleEl.textContent = t("appTitle");
    if (title) title.textContent = t("brandTitle");
    if (footerAppTitle) footerAppTitle.textContent = t("appTitle");
    document.title = `${t("appTitle")} | ${t("brandTitle")}`;

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      el.textContent = t(k);
    });

    const hpt = document.getElementById("headerProgressText");
    if (hpt && ALL_ITEMS.length) {
      hpt.textContent = `${completedCount()} / ${ALL_ITEMS.length}`;
    }
  }

  // ---------- Routing ----------
  function navigate(view, opts = {}) {
    ui.view = view;
    if (opts.day) ui.selectedDay = opts.day;
    if (opts.videoKey && ITEM_BY_KEY[opts.videoKey]) {
      ui.activeVideoKey = opts.videoKey;
      state.lastOpened = opts.videoKey;
      ui.selectedDay = ITEM_BY_KEY[opts.videoKey].day;
      saveState();
    }
    if (opts.tab) ui.detailTab = opts.tab;
    if (opts.resetDetailQuiz) {
      ui.detailQuiz = null;
      ui.showReview = false;
    }

    const hash = view === "detail" && ui.activeVideoKey
      ? `#detail/${ui.activeVideoKey}/${ui.detailTab}`
      : `#${view}`;
    if (location.hash !== hash) {
      try { history.pushState(null, "", hash); } catch (_) {}
    }

    renderActiveView();
    if (!opts.keepScroll) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function syncFromHash() {
    const h = (location.hash || "").replace(/^#/, "");
    if (!h) { ui.view = "shibir"; return; }
    const parts = h.split("/");
    if (parts[0] === "detail" && parts[1] && ITEM_BY_KEY[parts[1]]) {
      ui.view = "detail";
      ui.activeVideoKey = parts[1];
      ui.selectedDay = ITEM_BY_KEY[parts[1]].day;
      ui.detailTab = ["learnings", "quiz", "notes"].includes(parts[2]) ? parts[2] : "learnings";
      return;
    }
    if (["shibir", "library", "learnings", "quiz"].includes(parts[0])) {
      ui.view = parts[0];
    } else {
      ui.view = "shibir";
    }
  }

  function renderActiveView() {
    applyShellPreferences();
    // Update nav active states
    document.querySelectorAll(".nav-tab, .mobile-tab").forEach((btn) => {
      const target = btn.dataset.view;
      btn.classList.toggle("active", target === ui.view || (ui.view === "detail" && target === "shibir"));
    });

    const loading = document.getElementById("loadingView");
    if (loading) loading.hidden = true;

    ["shibir", "library", "learnings", "quiz", "detail"].forEach((name) => {
      const el = document.getElementById(`view-${name}`);
      if (el) el.hidden = name !== ui.view;
    });

    if (ui.view === "shibir") renderShibir();
    else if (ui.view === "library") renderLibrary();
    else if (ui.view === "learnings") renderLearningsVault();
    else if (ui.view === "quiz") renderQuizArena();
    else if (ui.view === "detail") renderDetail();
  }

  // ---------- VIEW 1: SHIBIR (4 Days × 3 Sessions × Dual Format) ----------
  function renderShibir() {
    const el = document.getElementById("view-shibir");
    const comp = completedCount();
    const qTaken = Object.keys(state.quizBest).length;
    const avg = avgBestScore();
    const bmCount = Object.values(state.bookmarks).filter(Boolean).length;
    const quoteItem = ALL_ITEMS[ui.quoteIdx % ALL_ITEMS.length];
    const dayMeta = window.UI_STRINGS[state.lang].days;

    const resumeKey = state.lastOpened && ITEM_BY_KEY[state.lastOpened] ? state.lastOpened : ALL_ITEMS[0].key;
    const resumeLabel = state.lastOpened ? t("heroCtaResume") : t("heroCtaStart");

    const dayItems = ALL_ITEMS.filter((it) => it.day === ui.selectedDay);
    const sessions = [1, 2, 3].map((sNum) => {
      const v = dayItems.find((x) => x.session === sNum && x.type === "video");
      const p = dayItems.find((x) => x.session === sNum && x.type === "podcast");
      return { sNum, v, p };
    });

    el.innerHTML = `
      <div class="hero-card">
        <div class="hero-badge">🪷 ${esc(t("heroBadge"))}</div>
        <h2 class="hero-heading">${esc(t("heroHeading"))}</h2>
        <p class="hero-lead">${esc(t("heroLead"))}</p>
        <p class="hero-sub">${esc(t("heroSub"))}</p>
        <div class="hero-actions">
          <button type="button" class="btn btn-primary" data-open-video="${esc(resumeKey)}">
            ▶ ${esc(resumeLabel)}
          </button>
          <button type="button" class="btn btn-teal" data-goto-view="quiz">
            🧭 ${esc(t("heroCtaQuiz"))}
          </button>
          <button type="button" class="btn btn-outline" data-goto-view="library">
            📚 ${esc(t("navLibrary"))}
          </button>
        </div>
        <div class="stats-strip">
          <div class="stat-tile">
            <div class="stat-num">${comp} / 24</div>
            <div class="stat-label">${esc(t("statCompleted"))}</div>
          </div>
          <div class="stat-tile">
            <div class="stat-num">${qTaken} / 24</div>
            <div class="stat-label">${esc(t("statMastered"))}</div>
          </div>
          <div class="stat-tile">
            <div class="stat-num">${avg}%</div>
            <div class="stat-label">${esc(t("statAvgScore"))}</div>
          </div>
          <div class="stat-tile">
            <div class="stat-num">${bmCount}</div>
            <div class="stat-label">${esc(t("statBookmarks"))}</div>
          </div>
        </div>
      </div>

      <div class="contemplation-card">
        <div class="contemplation-top">
          <span class="contemplation-label">✨ ${esc(t("todayContemplation"))}</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-ghost btn-sm" id="nextQuoteBtn">↻ ${esc(t("newQuote"))}</button>
            <button type="button" class="btn btn-ghost btn-sm" id="copyTodayQuoteBtn">📋 ${esc(t("copyQuote"))}</button>
            <button type="button" class="btn btn-ghost btn-sm" id="waTodayQuoteBtn">↗ ${esc(t("shareWhatsApp"))}</button>
          </div>
        </div>
        <p class="contemplation-quote">“${esc(tr(quoteItem.goldenQuote))}”</p>
        <div class="contemplation-meta">
          <span>${esc(t("dayLabel"))} ${quoteItem.day} • ${esc(t("sessionLabel"))} ${quoteItem.session} — ${esc(tr(quoteItem.cleanTitle))}</span>
          <button type="button" class="btn btn-outline btn-sm" data-open-video="${esc(quoteItem.key)}">${esc(t("openSession"))} →</button>
        </div>
      </div>

      <div class="day-selector" role="tablist" aria-label="Shibir Days">
        ${[1, 2, 3, 4].map((d) => {
          const dList = ALL_ITEMS.filter((x) => x.day === d);
          const dDone = dList.filter((x) => state.completed[x.key]).length;
          const pct = Math.round((dDone / dList.length) * 100);
          return `
            <button type="button" role="tab" aria-selected="${ui.selectedDay === d}" class="day-pill ${ui.selectedDay === d ? "active" : ""}" data-select-day="${d}">
              <div class="day-pill-head">
                <span>${esc(t("dayLabel"))} ${d}</span>
                <span>${dDone}/6</span>
              </div>
              <div class="day-pill-title">${esc(dayMeta[d].title)}</div>
              <div class="mini-progress"><div class="mini-progress-fill" style="width:${pct}%"></div></div>
            </button>
          `;
        }).join("")}
      </div>

      <div class="day-banner">
        <div>
          <h2>${esc(t("dayLabel"))} ${ui.selectedDay}: ${esc(dayMeta[ui.selectedDay].title)}</h2>
          <p>${esc(dayMeta[ui.selectedDay].subtitle)}</p>
        </div>
        <span class="badge badge-code">D${ui.selectedDay} • 3 ${esc(t("statSessions"))} • 6 ${esc(t("statVideos"))}</span>
      </div>

      <div class="sessions-grid">
        ${sessions.map(({ sNum, v, p }) => `
          <article class="session-card">
            <div class="session-card-head">
              <span class="session-badge">D${ui.selectedDay} S${sNum} • ${esc(t("dayLabel"))} ${ui.selectedDay}, ${esc(t("sessionLabel"))} ${sNum}</span>
              <span style="font-size:0.8rem;color:var(--ink-subtle);">${esc(t("videoFormatShort"))} + ${esc(t("podcastFormatShort"))}</span>
            </div>
            <div class="dual-format-grid">
              ${v ? renderFormatTile(v) : ""}
              ${p ? renderFormatTile(p) : ""}
            </div>
          </article>
        `).join("")}
      </div>
    `;

    el.querySelectorAll("[data-select-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.selectedDay = Number(btn.dataset.selectDay);
        renderShibir();
      });
    });
    el.querySelectorAll("[data-open-video]").forEach((btn) => {
      btn.addEventListener("click", () => navigate("detail", { videoKey: btn.dataset.openVideo, tab: "learnings", resetDetailQuiz: true }));
      if (btn.getAttribute("role") === "button") {
        btn.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            navigate("detail", { videoKey: btn.dataset.openVideo, tab: "learnings", resetDetailQuiz: true });
          }
        });
      }
    });
    el.querySelectorAll("[data-open-quiz]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        navigate("detail", { videoKey: btn.dataset.openQuiz, tab: "quiz", resetDetailQuiz: true });
      });
    });
    el.querySelectorAll("[data-goto-view]").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.dataset.gotoView));
    });
    el.querySelector("#nextQuoteBtn")?.addEventListener("click", () => {
      ui.quoteIdx = (ui.quoteIdx + 1) % ALL_ITEMS.length;
      renderShibir();
    });
    const shareStr = `“${tr(quoteItem.goldenQuote)}”\n— ${t("appTitle")}\n${t("brandTitle")} (D${quoteItem.day} S${quoteItem.session}: ${tr(quoteItem.cleanTitle)})`;
    el.querySelector("#copyTodayQuoteBtn")?.addEventListener("click", () => copyText(shareStr));
    el.querySelector("#waTodayQuoteBtn")?.addEventListener("click", () => openWhatsApp(shareStr));
  }

  function renderFormatTile(item) {
    const isPod = item.type === "podcast";
    const done = !!state.completed[item.key];
    const best = state.quizBest[item.key];
    const bestPct = best ? (typeof best === "object" ? best.pct : best) : null;
    return `
      <div class="format-tile ${isPod ? "is-podcast" : ""} ${done ? "completed" : ""}" role="button" tabindex="0" data-open-video="${esc(item.key)}">
        <div class="format-thumb-row">
          <div class="thumb-wrap">
            <img src="${thumbUrl(item.videoId)}" alt="${esc(tr(item.cleanTitle))}" loading="lazy" />
            <span class="thumb-duration">${fmtDuration(item.lengthSeconds)}</span>
            <div class="thumb-play"><span>▶</span></div>
          </div>
          <div class="format-info">
            <span class="format-chip ${isPod ? "chip-podcast" : "chip-video"}">
              ${isPod ? "🎧" : "🎬"} ${esc(isPod ? t("podcastFormat") : t("videoFormat"))}
            </span>
            <h3 class="format-title">${esc(tr(item.cleanTitle))}</h3>
            <p class="format-subtitle">${esc(tr(item.subtitle))}</p>
          </div>
        </div>
        <div class="format-footer-row">
          <div class="status-badges">
            ${done ? `<span class="format-chip chip-done">${esc(t("completedBadge"))}</span>` : ""}
            ${bestPct !== null ? `<span class="format-chip chip-score">🏆 ${bestPct}%</span>` : ""}
            ${state.bookmarks[item.key] ? `<span class="format-chip chip-score">★</span>` : ""}
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-outline btn-sm" data-open-quiz="${esc(item.key)}">🧭 Quiz</button>
            <button type="button" class="btn ${isPod ? "btn-teal" : "btn-primary"} btn-sm" data-open-video="${esc(item.key)}">${esc(t("openSession"))}</button>
          </div>
        </div>
      </div>
    `;
  }

  // ---------- VIEW 2: ALL 24 VIDEOS LIBRARY ----------
  function renderLibrary() {
    const el = document.getElementById("view-library");
    // Separate live-grid helper so typing in #libSearch never destroys the input element
    function getFilteredLibrary() {
      const q = ui.libQuery.trim().toLowerCase();
      return ALL_ITEMS.filter((item) => {
        if (ui.libFormat !== "all" && item.type !== ui.libFormat) return false;
        if (ui.libDay !== "all" && String(item.day) !== String(ui.libDay)) return false;
        if (ui.libStatus === "completed" && !state.completed[item.key]) return false;
        if (ui.libStatus === "pending" && state.completed[item.key]) return false;
        if (ui.libStatus === "bookmarked" && !state.bookmarks[item.key]) return false;
        if (q) {
          const hay = [
            item.code, `d${item.day} s${item.session}`, `day ${item.day}`,
            item.cleanTitle.gu, item.cleanTitle.hi, item.cleanTitle.en,
            item.subtitle.gu, item.subtitle.hi, item.subtitle.en,
            item.summary.gu, item.summary.hi, item.summary.en,
            ...(item.keyThemes.gu || []), ...(item.keyThemes.hi || []), ...(item.keyThemes.en || []),
            item.parableHighlight?.title?.gu || "", item.parableHighlight?.title?.en || "",
          ].join(" ").toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    function renderLibraryResults() {
      const filtered = getFilteredLibrary();
      const cntEl = el.querySelector("#libResultCount");
      if (cntEl) cntEl.textContent = `${filtered.length} / 24`;
      const host = el.querySelector("#libResultsHost");
      if (!host) return;
      host.innerHTML = filtered.length ? `
        <div class="library-grid">
          ${filtered.map((item) => {
            const isPod = item.type === "podcast";
            const done = !!state.completed[item.key];
            const bm = !!state.bookmarks[item.key];
            const best = state.quizBest[item.key];
            const pct = best ? (typeof best === "object" ? best.pct : best) : null;
            const tags = (item.keyThemes[state.lang] || item.keyThemes.gu || []).slice(0, 3);
            return `
              <article class="lib-card ${isPod ? "podcast" : ""}" data-open-video="${esc(item.key)}">
                <div class="lib-thumb">
                  <img src="${thumbUrl(item.videoId)}" alt="${esc(tr(item.cleanTitle))}" loading="lazy" />
                  <span class="lib-code">${esc(item.code)} • ${isPod ? "🎧" : "🎬"}</span>
                  <button type="button" class="lib-bm-btn ${bm ? "saved" : ""}" data-toggle-bm="${esc(item.key)}" title="${esc(t("bookmark"))}">${bm ? "★" : "☆"}</button>
                  <span class="thumb-duration">${fmtDuration(item.lengthSeconds)}</span>
                </div>
                <div class="lib-body">
                  <h3 class="lib-title">${esc(tr(item.cleanTitle))}</h3>
                  <p class="lib-sub">${esc(tr(item.subtitle))}</p>
                  <div class="lib-tags">${tags.map((tg) => `<span class="tag-chip">${esc(tg)}</span>`).join("")}</div>
                  <div class="lib-foot">
                    <div class="status-badges">
                      ${done ? `<span class="format-chip chip-done">${esc(t("completedBadge"))}</span>` : `<span style="color:var(--ink-subtle);">${isPod ? esc(t("podcastFormatShort")) : esc(t("videoFormatShort"))}</span>`}
                      ${pct !== null ? `<span class="format-chip chip-score">🏆 ${pct}%</span>` : ""}
                    </div>
                    <span style="font-weight:700;color:${isPod ? "var(--teal)" : "var(--primary)"};">${esc(t("openSession"))} →</span>
                  </div>
                </div>
              </article>
            `;
          }).join("")}
        </div>
      ` : `<div class="empty-state">${esc(t("noResults"))}</div>`;

      host.querySelectorAll("[data-toggle-bm]").forEach((b) => b.addEventListener("click", (e) => {
        e.stopPropagation();
        const k = b.dataset.toggleBm;
        state.bookmarks[k] = !state.bookmarks[k];
        saveState();
        renderLibraryResults();
      }));
      host.querySelectorAll("[data-open-video]").forEach((c) => c.addEventListener("click", () => {
        navigate("detail", { videoKey: c.dataset.openVideo, tab: "learnings", resetDetailQuiz: true });
      }));
    }

    el.innerHTML = `
      <div class="section-header">
        <h2>📚 ${esc(t("navLibrary"))}</h2>
        <p>${esc(t("heroSub"))}</p>
      </div>

      <div class="toolbar">
        <input type="search" class="search-input" id="libSearch" value="${esc(ui.libQuery)}" placeholder="${esc(t("searchPlaceholder"))}" />
        <div class="filter-row">
          ${[
            ["all", t("filterAll") + " (24)", ""],
            ["video", "🎬 " + t("filterVideo"), ""],
            ["podcast", "🎧 " + t("filterPodcast"), "teal"],
          ].map(([val, lbl, cls]) => `
            <button type="button" class="pill-filter ${cls} ${ui.libFormat === val ? "active" : ""}" data-lib-fmt="${val}">${esc(lbl)}</button>
          `).join("")}
          <span style="width:1px;height:18px;background:var(--border);margin:0 4px;"></span>
          ${["all", "1", "2", "3", "4"].map((d) => `
            <button type="button" class="pill-filter ${ui.libDay === d ? "active" : ""}" data-lib-day="${d}">
              ${d === "all" ? esc(t("dayFilterAll")) : esc(t("dayLabel") + " " + d)}
            </button>
          `).join("")}
        </div>
        <div class="filter-row">
          ${[
            ["all", t("filterAll")],
            ["completed", t("filterCompleted")],
            ["pending", t("filterPending")],
            ["bookmarked", "★ " + t("filterBookmarked")],
          ].map(([val, lbl]) => `
            <button type="button" class="pill-filter ${ui.libStatus === val ? "active" : ""}" data-lib-status="${val}">${esc(lbl)}</button>
          `).join("")}
          <span id="libResultCount" style="margin-left:auto;font-size:0.8rem;color:var(--ink-subtle);font-weight:700;"></span>
        </div>
      </div>

      <div id="libResultsHost"></div>
    `;

    renderLibraryResults();

    const sInput = el.querySelector("#libSearch");
    if (sInput) {
      sInput.addEventListener("input", () => {
        ui.libQuery = sInput.value;
        renderLibraryResults();
      });
    }
    el.querySelectorAll("[data-lib-fmt]").forEach((b) => b.addEventListener("click", () => { ui.libFormat = b.dataset.libFmt; renderLibrary(); }));
    el.querySelectorAll("[data-lib-day]").forEach((b) => b.addEventListener("click", () => { ui.libDay = b.dataset.libDay; renderLibrary(); }));
    el.querySelectorAll("[data-lib-status]").forEach((b) => b.addEventListener("click", () => { ui.libStatus = b.dataset.libStatus; renderLibrary(); }));
  }

  // ---------- VIEW 3: SPIRITUAL LEARNINGS VAULT ----------
  function renderLearningsVault() {
    const el = document.getElementById("view-learnings");
    const items = ALL_ITEMS.filter((it) => {
      if (ui.vaultDay !== "all" && String(it.day) !== String(ui.vaultDay)) return false;
      if (ui.vaultFormat !== "all" && it.type !== ui.vaultFormat) return false;
      return true;
    });

    el.innerHTML = `
      <div class="section-header" style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;">
        <div>
          <h2>✨ ${esc(t("vaultTitle"))}</h2>
          <p>${esc(t("vaultSub"))}</p>
        </div>
        <button type="button" class="btn btn-outline btn-sm" onclick="window.print()">🖨 ${esc(t("printStudySheet"))}</button>
      </div>

      <div class="toolbar">
        <div class="filter-row">
          ${[
            ["learnings", "🪷 " + t("vaultModeLearnings")],
            ["quotes", "💫 " + t("vaultModeQuotes")],
            ["parables", "📖 " + t("vaultModeParables")],
            ["practice", "🧘 " + t("vaultModePractice")],
          ].map(([m, lbl]) => `
            <button type="button" class="pill-filter ${ui.vaultMode === m ? "active" : ""}" data-vmode="${m}">${esc(lbl)}</button>
          `).join("")}
        </div>
        <div class="filter-row">
          ${["all", "1", "2", "3", "4"].map((d) => `
            <button type="button" class="pill-filter ${ui.vaultDay === d ? "active" : ""}" data-vday="${d}">
              ${d === "all" ? esc(t("dayFilterAll")) : esc(t("dayLabel") + " " + d)}
            </button>
          `).join("")}
          <span style="width:1px;height:18px;background:var(--border);margin:0 4px;"></span>
          ${[
            ["all", t("filterAll")],
            ["video", "🎬 " + t("videoFormatShort")],
            ["podcast", "🎧 " + t("podcastFormatShort")],
          ].map(([f, lbl]) => `
            <button type="button" class="pill-filter ${f === "podcast" ? "teal" : ""} ${ui.vaultFormat === f ? "active" : ""}" data-vfmt="${f}">${esc(lbl)}</button>
          `).join("")}
        </div>
      </div>

      <div class="vault-grid">
        ${items.map((item) => {
          const isPod = item.type === "podcast";
          const headBadges = `
            <div class="vault-card-head">
              <span class="format-chip ${isPod ? "chip-podcast" : "chip-video"}">${isPod ? "🎧" : "🎬"} ${esc(item.code)}</span>
              <button type="button" class="btn btn-ghost btn-sm" data-open-video="${esc(item.key)}">${esc(t("openSession"))} →</button>
            </div>
            <h3 style="font-size:1.02rem;color:var(--primary);">${esc(tr(item.cleanTitle))}</h3>
          `;
          if (ui.vaultMode === "quotes") {
            const qt = `“${tr(item.goldenQuote)}”`;
            const shareText = `${qt}\n— ${t("appTitle")}\n${t("brandTitle")} (${item.code}: ${tr(item.cleanTitle)})`;
            return `
              <article class="vault-card quote-box" style="border-left:5px solid var(--gold);">
                ${headBadges}
                <blockquote style="font-size:1.04rem;font-weight:600;margin:4px 0;">${esc(qt)}</blockquote>
                <div style="display:flex;gap:8px;margin-top:auto;flex-wrap:wrap;">
                  <button type="button" class="btn btn-ghost btn-sm" data-copy-text="${esc(shareText)}">📋 ${esc(t("copyQuote"))}</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-wa-text="${esc(shareText)}">↗ ${esc(t("shareWhatsApp"))}</button>
                </div>
              </article>
            `;
          }
          if (ui.vaultMode === "parables") {
            const ph = item.parableHighlight;
            return `
              <article class="vault-card parable-card">
                ${headBadges}
                <strong style="color:var(--teal);">${esc(tr(ph.title))}</strong>
                <p style="margin:0;font-size:0.9rem;color:var(--ink-muted);">${esc(tr(ph.story))}</p>
                <div class="parable-lesson-box"><strong>${esc(t("parableLesson"))}</strong> ${esc(tr(ph.lesson))}</div>
              </article>
            `;
          }
          if (ui.vaultMode === "practice") {
            return `
              <article class="vault-card practice-card">
                ${headBadges}
                <div>
                  <div style="font-size:0.78rem;font-weight:700;color:var(--teal);margin-bottom:4px;">🧘 ${esc(t("practiceTitle"))}</div>
                  <p style="margin:0 0 10px;font-size:0.92rem;">${esc(tr(item.dailyPractice))}</p>
                </div>
                <div style="padding:10px 12px;border-radius:10px;background:var(--gold-soft);border:1px solid var(--border);margin-top:auto;">
                  <div style="font-size:0.76rem;font-weight:700;color:var(--gold);margin-bottom:3px;">🪞 ${esc(t("reflectionTitle"))}</div>
                  <div style="font-size:0.88rem;font-weight:600;">${esc(tr(item.reflectionQuestion))}</div>
                </div>
              </article>
            `;
          }
          return `
            <article class="vault-card">
              ${headBadges}
              <ul class="learnings-list" style="gap:8px;">
                ${item.learnings.map((lr, idx) => `
                  <li style="font-size:0.86rem;line-height:1.5;display:flex;gap:8px;align-items:flex-start;">
                    <span style="color:var(--gold);font-weight:700;">${idx + 1}.</span>
                    <span><strong>${esc(tr(lr.heading))}:</strong> <span style="color:var(--ink-muted);">${esc(tr(lr.detail))}</span></span>
                  </li>
                `).join("")}
              </ul>
            </article>
          `;
        }).join("")}
      </div>
    `;

    el.querySelectorAll("[data-vmode]").forEach((b) => b.addEventListener("click", () => { ui.vaultMode = b.dataset.vmode; renderLearningsVault(); }));
    el.querySelectorAll("[data-vday]").forEach((b) => b.addEventListener("click", () => { ui.vaultDay = b.dataset.vday; renderLearningsVault(); }));
    el.querySelectorAll("[data-vfmt]").forEach((b) => b.addEventListener("click", () => { ui.vaultFormat = b.dataset.vfmt; renderLearningsVault(); }));
    el.querySelectorAll("[data-open-video]").forEach((b) => b.addEventListener("click", () => {
      navigate("detail", { videoKey: b.dataset.openVideo, tab: "learnings", resetDetailQuiz: true });
    }));
    el.querySelectorAll("[data-copy-text]").forEach((b) => b.addEventListener("click", () => copyText(b.dataset.copyText)));
    el.querySelectorAll("[data-wa-text]").forEach((b) => b.addEventListener("click", () => openWhatsApp(b.dataset.waText)));
  }

  // ---------- VIEW 4: QUIZ ARENA & PROGRESS DASHBOARD ----------
  function renderQuizArena() {
    const el = document.getElementById("view-quiz");
    if (ui.arenaQuiz) {
      el.innerHTML = `
        <div class="detail-topbar">
          <button type="button" class="btn btn-outline btn-sm" id="exitArenaQuizBtn">← ${esc(t("navQuiz"))}</button>
          <span class="badge badge-code">${esc(t("customQuizTitle"))}</span>
        </div>
        <div class="quiz-shell" id="arenaQuizHost"></div>
      `;
      el.querySelector("#exitArenaQuizBtn").addEventListener("click", () => {
        ui.arenaQuiz = null;
        ui.showReview = false;
        renderQuizArena();
      });
      renderQuizEngine(el.querySelector("#arenaQuizHost"), ui.arenaQuiz, { isCustom: true });
      return;
    }

    const comp = completedCount();
    const qStats = state.qStats;
    const pctOf = (bucket) => bucket && bucket.total > 0 ? Math.round((bucket.right / bucket.total) * 100) : 0;

    const cPct = pctOf(qStats.content);
    const aPct = pctOf(qStats.application);
    const d1Done = ALL_ITEMS.filter((x) => x.day === 1 && state.completed[x.key]).length;
    const earned = {
      first_step: comp >= 1,
      quiz_starter: Object.keys(state.quizBest).length >= 1,
      day1_done: d1Done === 6,
      balanced_mind: qStats.content.total >= 4 && qStats.application.total >= 4 && cPct >= 75 && aPct >= 75,
      halfway: comp >= 12,
      scholar: comp === 24,
    };

    el.innerHTML = `
      <div class="section-header">
        <h2>🧭 ${esc(t("arenaTitle"))}</h2>
        <p>${esc(t("arenaSub"))}</p>
      </div>

      <div class="quiz-shell" style="margin-bottom:20px;">
        <h3 style="color:var(--primary);margin-bottom:6px;">🎯 ${esc(t("customQuizTitle"))}</h3>
        <p style="margin:0;color:var(--ink-muted);font-size:0.9rem;">${esc(t("quizSetupSub"))}</p>

        <div class="quiz-setup-grid">
          <div class="setup-group">
            <label class="group-label">${esc(t("dayLabel"))}</label>
            <div class="filter-row">
              ${["all", "1", "2", "3", "4"].map((d) => `
                <button type="button" class="pill-filter ${ui.cqDay === d ? "active" : ""}" data-cq-day="${d}">
                  ${d === "all" ? esc(t("dayFilterAll")) : esc(t("dayLabel") + " " + d)}
                </button>
              `).join("")}
            </div>
          </div>
          <div class="setup-group">
            <label class="group-label">${esc(t("formatLabel"))}</label>
            <div class="filter-row">
              ${[
                ["all", t("formatBoth")],
                ["video", "🎬 " + t("videoFormatShort")],
                ["podcast", "🎧 " + t("podcastFormatShort")],
              ].map(([v, lbl]) => `
                <button type="button" class="pill-filter ${v === "podcast" ? "teal" : ""} ${ui.cqFormat === v ? "active" : ""}" data-cq-fmt="${v}">${esc(lbl)}</button>
              `).join("")}
            </div>
          </div>
          <div class="setup-group">
            <label class="group-label">${esc(t("diffLabel"))}</label>
            <div class="filter-row">
              ${[
                ["all", t("diffAll")],
                ["simple", t("diffSimple")],
                ["medium", t("diffMedium")],
                ["hard", t("diffHard")],
              ].map(([v, lbl]) => `
                <button type="button" class="pill-filter ${ui.cqDiff === v ? "active" : ""}" data-cq-diff="${v}">${esc(lbl)}</button>
              `).join("")}
            </div>
          </div>
          <div class="setup-group">
            <label class="group-label">${esc(t("sourceLabel"))}</label>
            <div class="filter-row">
              ${[
                ["all", t("sourceAll")],
                ["content", t("sourceContent")],
                ["application", t("sourceApplication")],
              ].map(([v, lbl]) => `
                <button type="button" class="pill-filter ${v === "application" ? "teal" : ""} ${ui.cqSource === v ? "active" : ""}" data-cq-src="${v}">${esc(lbl)}</button>
              `).join("")}
            </div>
          </div>
          <div class="setup-group">
            <label class="group-label">${esc(t("countLabel"))}</label>
            <div class="filter-row">
              ${[6, 12, 18, 24].map((n) => `
                <button type="button" class="pill-filter ${ui.cqCount === n ? "active" : ""}" data-cq-cnt="${n}">${n}</button>
              `).join("")}
            </div>
          </div>
          <div class="setup-group" style="display:flex;align-items:flex-end;">
            <label class="toggle-row">
              <input type="checkbox" id="cqShuffleChk" ${ui.cqShuffle ? "checked" : ""} />
              ${esc(t("shuffleOptions"))}
            </label>
          </div>
        </div>

        <button type="button" class="btn btn-primary" id="launchCustomQuizBtn">▶ ${esc(t("launchCustomQuiz"))}</button>
      </div>

      <div class="two-col-cards" style="margin-bottom:20px;">
        <div class="study-card">
          <h3>📊 ${esc(t("masteryByLevel"))}</h3>
          ${["simple", "medium", "hard"].map((lv) => {
            const b = qStats[lv] || { right: 0, total: 0 };
            const p = pctOf(b);
            return `
              <div style="margin-bottom:12px;">
                <div style="display:flex;justify-content:space-between;font-size:0.86rem;font-weight:700;">
                  <span>${esc(diffLabel(lv))}</span>
                  <span>${p}% (${b.right}/${b.total})</span>
                </div>
                <div class="bar-track"><div class="bar-fill ${lv === "simple" ? "green" : lv === "medium" ? "gold" : ""}" style="width:${p}%"></div></div>
              </div>
            `;
          }).join("")}
        </div>
        <div class="study-card">
          <h3>⚖️ ${esc(t("masteryBySource"))}</h3>
          ${[
            ["content", t("contentAccuracy"), ""],
            ["application", t("applicationAccuracy"), "teal"],
          ].map(([k, lbl, cls]) => {
            const b = qStats[k] || { right: 0, total: 0 };
            const p = pctOf(b);
            return `
              <div style="margin-bottom:12px;">
                <div style="display:flex;justify-content:space-between;font-size:0.86rem;font-weight:700;">
                  <span>${esc(lbl)}</span>
                  <span>${p}% (${b.right}/${b.total})</span>
                </div>
                <div class="bar-track"><div class="bar-fill ${cls}" style="width:${p}%"></div></div>
              </div>
            `;
          }).join("")}
          <h3 style="margin-top:18px;">🗓 ${esc(t("masteryByDay"))}</h3>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px;">
            ${[1, 2, 3, 4].map((d) => {
              const dl = ALL_ITEMS.filter((x) => x.day === d);
              const dd = dl.filter((x) => state.completed[x.key]).length;
              return `
                <div style="text-align:center;padding:8px;border-radius:10px;background:var(--bg);border:1px solid var(--border);">
                  <div style="font-size:0.74rem;color:var(--ink-muted);font-weight:700;">D${d}</div>
                  <div style="font-size:1.05rem;font-weight:700;color:var(--primary);">${dd}/6</div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      </div>

      <div class="study-card">
        <h3>🏅 ${esc(t("badgesTitle"))}</h3>
        <div class="badges-grid" style="margin-top:10px;">
          ${window.UI_STRINGS[state.lang].badges.map((bd) => `
            <div class="badge-tile ${earned[bd.id] ? "earned" : ""}">
              <span class="b-icon">${bd.icon}</span>
              <strong>${esc(bd.title)}</strong>
              <small>${esc(bd.desc)}</small>
            </div>
          `).join("")}
        </div>
      </div>
    `;

    el.querySelectorAll("[data-cq-day]").forEach((b) => b.addEventListener("click", () => { ui.cqDay = b.dataset.cqDay; renderQuizArena(); }));
    el.querySelectorAll("[data-cq-fmt]").forEach((b) => b.addEventListener("click", () => { ui.cqFormat = b.dataset.cqFmt; renderQuizArena(); }));
    el.querySelectorAll("[data-cq-diff]").forEach((b) => b.addEventListener("click", () => { ui.cqDiff = b.dataset.cqDiff; renderQuizArena(); }));
    el.querySelectorAll("[data-cq-src]").forEach((b) => b.addEventListener("click", () => { ui.cqSource = b.dataset.cqSrc; renderQuizArena(); }));
    el.querySelectorAll("[data-cq-cnt]").forEach((b) => b.addEventListener("click", () => { ui.cqCount = Number(b.dataset.cqCnt); renderQuizArena(); }));
    el.querySelector("#cqShuffleChk")?.addEventListener("change", (e) => { ui.cqShuffle = e.target.checked; });
    el.querySelector("#launchCustomQuizBtn")?.addEventListener("click", () => {
      const pool = [];
      ALL_ITEMS.forEach((it) => {
        if (ui.cqDay !== "all" && String(it.day) !== String(ui.cqDay)) return;
        if (ui.cqFormat !== "all" && it.type !== ui.cqFormat) return;
        it.quiz.forEach((q) => {
          if (ui.cqDiff !== "all" && q.difficulty !== ui.cqDiff) return;
          if (ui.cqSource !== "all" && q.source !== ui.cqSource) return;
          pool.push({ ...q, itemCode: it.code, itemKey: it.key, itemTitle: it.cleanTitle });
        });
      });
      if (!pool.length) {
        showToast(t("noQuestionsMatch"));
        return;
      }
      // Preserve 50/50 balance when source === "all"
      let picked;
      if (ui.cqSource === "all") {
        const cPool = shuffleArr(pool.filter((x) => x.source === "content"));
        const aPool = shuffleArr(pool.filter((x) => x.source === "application"));
        const half = Math.ceil(ui.cqCount / 2);
        const takeC = Math.min(half, cPool.length);
        const takeA = Math.min(ui.cqCount - takeC, aPool.length);
        const leftover = ui.cqCount - (takeC + takeA);
        picked = shuffleArr([...cPool.slice(0, takeC + Math.max(0, leftover)), ...aPool.slice(0, takeA)]);
      } else {
        picked = shuffleArr(pool).slice(0, ui.cqCount);
      }
      ui.showReview = false;
      ui.arenaQuiz = createQuizSession(picked, ui.cqShuffle);
      renderQuizArena();
    });
  }

  // ---------- VIEW 5: VIDEO DETAIL (Player + Learnings + Quiz + Notes) ----------
  function renderDetail() {
    const el = document.getElementById("view-detail");
    const item = ITEM_BY_KEY[ui.activeVideoKey] || ALL_ITEMS[0];
    if (!item) return;

    const idx = ALL_ITEMS.findIndex((x) => x.key === item.key);
    const prev = idx > 0 ? ALL_ITEMS[idx - 1] : null;
    const next = idx < ALL_ITEMS.length - 1 ? ALL_ITEMS[idx + 1] : null;
    const siblingType = item.type === "video" ? "podcast" : "video";
    const sibling = ALL_ITEMS.find((x) => x.day === item.day && x.session === item.session && x.type === siblingType);
    const isPod = item.type === "podcast";
    const done = !!state.completed[item.key];
    const bm = !!state.bookmarks[item.key];
    const isFileProto = location.protocol === "file:";
    const ytWatch = `https://www.youtube.com/watch?v=${encodeURIComponent(item.videoId)}`;
    const ytEmbed = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(item.videoId)}?rel=0&modestbranding=1`;

    el.innerHTML = `
      <div class="detail-topbar">
        <button type="button" class="btn btn-outline btn-sm" id="backShibirBtn">${esc(t("backToShibir"))}</button>
        <div class="nav-pair">
          ${prev ? `<button type="button" class="btn btn-ghost btn-sm" data-nav-key="${esc(prev.key)}">${esc(t("prevLecture"))}</button>` : ""}
          ${next ? `<button type="button" class="btn btn-ghost btn-sm" data-nav-key="${esc(next.key)}">${esc(t("nextLecture"))}</button>` : ""}
        </div>
      </div>

      ${sibling ? `
        <div class="sibling-switcher">
          <span class="sibling-label">D${item.day} S${item.session} • ${esc(t("switchFormatLabel"))}</span>
          <div class="sibling-btns">
            <button type="button" class="sibling-btn ${!isPod ? "active-video" : ""}" data-nav-key="${esc(isPod ? sibling.key : item.key)}">
              🎬 ${esc(t("videoFormat"))}
            </button>
            <button type="button" class="sibling-btn ${isPod ? "active-podcast" : ""}" data-nav-key="${esc(isPod ? item.key : sibling.key)}">
              🎧 ${esc(t("podcastFormat"))}
            </button>
          </div>
        </div>
      ` : ""}

      <div class="player-shell">
        <div class="video-frame-wrap">
          <iframe
            src="${ytEmbed}"
            title="${esc(tr(item.cleanTitle))}"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerpolicy="strict-origin-when-cross-origin"
            allowfullscreen></iframe>
        </div>
        <div class="embed-notice">
          <span>${esc(isFileProto ? t("embedHintFile") : t("embedHintGeneral"))}</span>
          <a href="${ytWatch}" target="_blank" rel="noopener noreferrer" class="btn btn-gold btn-sm">▶ ${esc(t("openOnYouTube"))}</a>
        </div>
        <div class="player-meta">
          <div class="player-badges">
            <span class="badge badge-code">${esc(item.code)} • ${esc(t("dayLabel"))} ${item.day}, ${esc(t("sessionLabel"))} ${item.session}</span>
            <span class="format-chip ${isPod ? "chip-podcast" : "chip-video"}" style="margin:0;">
              ${isPod ? "🎧" : "🎬"} ${esc(isPod ? t("podcastFormat") : t("videoFormat"))} • ${fmtDuration(item.lengthSeconds)}
            </span>
          </div>
          <h2 class="player-title">${esc(tr(item.cleanTitle))}</h2>
          <p class="player-subtitle">${esc(tr(item.subtitle))}</p>
          <div class="player-action-bar">
            <button type="button" class="btn ${done ? "btn-teal" : "btn-primary"} btn-sm" id="toggleCompleteBtn">
              ${done ? esc(t("markedComplete")) : "○ " + esc(t("markComplete"))}
            </button>
            <button type="button" class="btn btn-outline btn-sm" id="toggleBmBtn">
              ${bm ? esc(t("bookmarked")) : "☆ " + esc(t("bookmark"))}
            </button>
            <button type="button" class="btn btn-ghost btn-sm" onclick="window.print()">🖨 ${esc(t("printStudySheet"))}</button>
          </div>
        </div>
      </div>

      <div class="detail-tabs" role="tablist">
        <button type="button" class="detail-tab-btn ${ui.detailTab === "learnings" ? "active" : ""}" data-dtab="learnings">✨ ${esc(t("tabLearnings"))}</button>
        <button type="button" class="detail-tab-btn ${ui.detailTab === "quiz" ? "active" : ""}" data-dtab="quiz">🧭 ${esc(t("tabQuiz"))}</button>
        <button type="button" class="detail-tab-btn ${ui.detailTab === "notes" ? "active" : ""}" data-dtab="notes">📝 ${esc(t("tabNotes"))}</button>
      </div>

      <div id="detailTabContent"></div>
    `;

    el.querySelector("#backShibirBtn").addEventListener("click", () => navigate("shibir"));
    el.querySelectorAll("[data-nav-key]").forEach((b) => {
      b.addEventListener("click", () => navigate("detail", { videoKey: b.dataset.navKey, tab: ui.detailTab, resetDetailQuiz: true }));
    });
    el.querySelector("#toggleCompleteBtn").addEventListener("click", () => {
      state.completed[item.key] = !state.completed[item.key];
      saveState();
      renderDetail();
      applyShellPreferences();
    });
    el.querySelector("#toggleBmBtn").addEventListener("click", () => {
      state.bookmarks[item.key] = !state.bookmarks[item.key];
      saveState();
      renderDetail();
    });
    el.querySelectorAll("[data-dtab]").forEach((b) => {
      b.addEventListener("click", () => {
        ui.detailTab = b.dataset.dtab;
        try { history.replaceState(null, "", `#detail/${item.key}/${ui.detailTab}`); } catch (_) {}
        renderDetail();
      });
    });

    const host = el.querySelector("#detailTabContent");
    if (ui.detailTab === "learnings") renderDetailLearnings(host, item);
    else if (ui.detailTab === "quiz") renderDetailQuiz(host, item);
    else renderDetailNotes(host, item);
  }

  function renderDetailLearnings(host, item) {
    const ph = item.parableHighlight;
    const tags = item.keyThemes[state.lang] || item.keyThemes.gu || [];
    const quoteText = `“${tr(item.goldenQuote)}”`;
    const shareMsg = `${quoteText}\n\n— ${t("appTitle")}\n${t("brandTitle")}\n${item.code}: ${tr(item.cleanTitle)}`;

    host.innerHTML = `
      <div class="study-grid">
        <div class="study-card quote-box">
          <div style="font-size:0.78rem;font-weight:700;color:var(--gold);margin-bottom:6px;">💫 ${esc(t("goldenQuoteTitle"))}</div>
          <blockquote>${esc(quoteText)}</blockquote>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-ghost btn-sm" id="copyDetQuote">📋 ${esc(t("copyQuote"))}</button>
            <button type="button" class="btn btn-ghost btn-sm" id="waDetQuote">↗ ${esc(t("shareWhatsApp"))}</button>
          </div>
        </div>

        <div class="study-card">
          <h3>🪔 ${esc(t("summaryTitle"))}</h3>
          <p style="margin:0 0 12px;color:var(--ink);">${esc(tr(item.summary))}</p>
          <div class="lib-tags">${tags.map((tg) => `<span class="tag-chip" style="font-size:0.78rem;padding:4px 10px;">#${esc(tg)}</span>`).join("")}</div>
        </div>

        <div class="study-card">
          <h3>🪷 ${esc(t("learningsTitle"))}</h3>
          <ol class="learnings-list">
            ${item.learnings.map((lr, i) => `
              <li class="learning-item">
                <span class="learning-num">${i + 1}</span>
                <div>
                  <strong>${esc(tr(lr.heading))}</strong>
                  <p>${esc(tr(lr.detail))}</p>
                </div>
              </li>
            `).join("")}
          </ol>
        </div>

        <div class="study-card parable-card">
          <h3>📖 ${esc(t("parableTitle"))}: ${esc(tr(ph.title))}</h3>
          <p style="margin:0;color:var(--ink);">${esc(tr(ph.story))}</p>
          <div class="parable-lesson-box"><strong>${esc(t("parableLesson"))}</strong> ${esc(tr(ph.lesson))}</div>
        </div>

        <div class="two-col-cards">
          <div class="study-card practice-card">
            <h3>🧘 ${esc(t("practiceTitle"))}</h3>
            <p style="margin:0;">${esc(tr(item.dailyPractice))}</p>
          </div>
          <div class="study-card reflection-card">
            <h3>🪞 ${esc(t("reflectionTitle"))}</h3>
            <p style="margin:0;font-weight:600;font-size:1.02rem;">${esc(tr(item.reflectionQuestion))}</p>
          </div>
        </div>
      </div>
    `;

    host.querySelector("#copyDetQuote")?.addEventListener("click", () => copyText(shareMsg));
    host.querySelector("#waDetQuote")?.addEventListener("click", () => openWhatsApp(shareMsg));
  }

  function renderDetailNotes(host, item) {
    const val = state.notes[item.key] || "";
    host.innerHTML = `
      <div class="study-card">
        <h3>📝 ${esc(t("notesTitle"))}</h3>
        <p style="margin:0 0 12px;color:var(--ink-muted);font-size:0.86rem;">${esc(t("notesAutoInfo"))}</p>
        <textarea class="notes-textarea" id="sessionNoteInput" placeholder="${esc(t("notesPlaceholder"))}">${esc(val)}</textarea>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;gap:10px;flex-wrap:wrap;">
          <span id="noteSavedStatus" style="font-size:0.8rem;color:var(--success);font-weight:600;"></span>
          <button type="button" class="btn btn-outline btn-sm" id="shareNoteBtn">↗ ${esc(t("shareWhatsApp"))}</button>
        </div>
      </div>
    `;
    const ta = host.querySelector("#sessionNoteInput");
    const st = host.querySelector("#noteSavedStatus");
    let tmr = null;
    ta.addEventListener("input", () => {
      state.notes[item.key] = ta.value;
      clearTimeout(tmr);
      tmr = setTimeout(() => {
        saveState();
        if (st) st.textContent = "✓ " + t("notesSaved");
      }, 280);
    });
    host.querySelector("#shareNoteBtn").addEventListener("click", () => {
      const txt = `${item.code}: ${tr(item.cleanTitle)}\n\n${ta.value}\n\n— ${t("appTitle")}\n${t("brandTitle")}`;
      openWhatsApp(txt);
    });
  }

  function renderDetailQuiz(host, item) {
    if (ui.detailQuiz && ui.detailQuiz.ownerKey === item.key) {
      host.innerHTML = `<div class="quiz-shell" id="detQuizHost"></div>`;
      renderQuizEngine(host.querySelector("#detQuizHost"), ui.detailQuiz, { ownerItem: item });
      return;
    }

    const best = state.quizBest[item.key];
    const bestPct = best ? (typeof best === "object" ? best.pct : best) : null;
    const matchCount = item.quiz.filter((q) => {
      if (ui.dqDiff !== "all" && q.difficulty !== ui.dqDiff) return false;
      if (ui.dqSource !== "all" && q.source !== ui.dqSource) return false;
      return true;
    }).length;

    host.innerHTML = `
      <div class="quiz-shell">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
          <div>
            <h3 style="color:var(--primary);margin-bottom:4px;">🧭 ${esc(t("quizSetupTitle"))}</h3>
            <p style="margin:0;color:var(--ink-muted);font-size:0.9rem;">${esc(t("quizSetupSub"))}</p>
          </div>
          ${bestPct !== null ? `<span class="format-chip chip-score" style="font-size:0.84rem;padding:6px 12px;">🏆 ${esc(t("bestScore"))}: ${bestPct}%</span>` : ""}
        </div>

        <div class="quiz-setup-grid">
          <div class="setup-group">
            <label class="group-label">${esc(t("diffLabel"))}</label>
            <div class="filter-row">
              ${[
                ["all", t("diffAll") + " (12)"],
                ["simple", t("diffSimple") + " (4)"],
                ["medium", t("diffMedium") + " (4)"],
                ["hard", t("diffHard") + " (4)"],
              ].map(([val, lbl]) => `
                <button type="button" class="pill-filter ${ui.dqDiff === val ? "active" : ""}" data-dq-diff="${val}">${esc(lbl)}</button>
              `).join("")}
            </div>
          </div>
          <div class="setup-group">
            <label class="group-label">${esc(t("sourceLabel"))}</label>
            <div class="filter-row">
              ${[
                ["all", t("sourceAll")],
                ["content", t("sourceContent")],
                ["application", t("sourceApplication")],
              ].map(([val, lbl]) => `
                <button type="button" class="pill-filter ${val === "application" ? "teal" : ""} ${ui.dqSource === val ? "active" : ""}" data-dq-src="${val}">${esc(lbl)}</button>
              `).join("")}
            </div>
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <label class="toggle-row">
            <input type="checkbox" id="dqShuffleChk" ${ui.dqShuffle ? "checked" : ""} />
            ${esc(t("shuffleOptions"))}
          </label>
          <button type="button" class="btn btn-primary" id="startDetQuizBtn">▶ ${esc(t("startQuiz"))} (${matchCount})</button>
        </div>
      </div>
    `;

    host.querySelectorAll("[data-dq-diff]").forEach((b) => b.addEventListener("click", () => { ui.dqDiff = b.dataset.dqDiff; renderDetailQuiz(host, item); }));
    host.querySelectorAll("[data-dq-src]").forEach((b) => b.addEventListener("click", () => { ui.dqSource = b.dataset.dqSrc; renderDetailQuiz(host, item); }));
    host.querySelector("#dqShuffleChk").addEventListener("change", (e) => { ui.dqShuffle = e.target.checked; });
    host.querySelector("#startDetQuizBtn").addEventListener("click", () => {
      const filtered = item.quiz.filter((q) => {
        if (ui.dqDiff !== "all" && q.difficulty !== ui.dqDiff) return false;
        if (ui.dqSource !== "all" && q.source !== ui.dqSource) return false;
        return true;
      });
      if (!filtered.length) { showToast(t("noQuestionsMatch")); return; }
      ui.showReview = false;
      ui.detailQuiz = createQuizSession(filtered, ui.dqShuffle, item.key);
      renderDetailQuiz(host, item);
    });
  }

  // ---------- SHARED INTERACTIVE QUIZ ENGINE ----------
  function createQuizSession(questions, doShuffle, ownerKey = null) {
    const items = questions.map((q) => {
      const order = doShuffle ? shuffleArr([0, 1, 2, 3]) : [0, 1, 2, 3];
      return {
        q,
        order,                // displayIdx -> original option idx
        correctDisplay: order.indexOf(q.correctIndex),
        chosenDisplay: null,
      };
    });
    return {
      ownerKey,
      items,
      idx: 0,
      finished: false,
      statsCommitted: false,
    };
  }

  function commitQuizStats(session, ownerItem) {
    if (session.statsCommitted) return;
    session.statsCommitted = true;
    let right = 0;
    session.items.forEach((it) => {
      const isOk = it.chosenDisplay === it.correctDisplay;
      if (isOk) right++;
      const d = it.q.difficulty;
      const s = it.q.source;
      if (!state.qStats[d]) state.qStats[d] = { right: 0, total: 0 };
      if (!state.qStats[s]) state.qStats[s] = { right: 0, total: 0 };
      state.qStats[d].total++;
      state.qStats[s].total++;
      if (isOk) {
        state.qStats[d].right++;
        state.qStats[s].right++;
      }
    });
    if (ownerItem) {
      const pct = Math.round((right / session.items.length) * 100);
      const prev = state.quizBest[ownerItem.key];
      const prevPct = prev ? (typeof prev === "object" ? prev.pct : prev) : -1;
      if (pct >= prevPct) {
        state.quizBest[ownerItem.key] = { right, total: session.items.length, pct };
      }
      if (pct >= 50) {
        state.completed[ownerItem.key] = true;
      }
    }
    saveState();
    applyShellPreferences();
  }

  function renderQuizEngine(host, session, opts = {}) {
    const rerender = () => renderQuizEngine(host, session, opts);

    if (session.finished) {
      commitQuizStats(session, opts.ownerItem || null);
      const total = session.items.length;
      const right = session.items.filter((x) => x.chosenDisplay === x.correctDisplay).length;
      const pct = Math.round((right / total) * 100);
      const gradeMsg = pct >= 80 ? t("resultGradeHigh") : pct >= 55 ? t("resultGradeMid") : t("resultGradeLow");

      const calc = (pred) => {
        const sub = session.items.filter(pred);
        const ok = sub.filter((x) => x.chosenDisplay === x.correctDisplay).length;
        return { ok, total: sub.length, pct: sub.length ? Math.round((ok / sub.length) * 100) : 0 };
      };
      const cB = calc((x) => x.q.source === "content");
      const aB = calc((x) => x.q.source === "application");
      const sB = calc((x) => x.q.difficulty === "simple");
      const mB = calc((x) => x.q.difficulty === "medium");
      const hB = calc((x) => x.q.difficulty === "hard");
      const wrongList = session.items.filter((x) => x.chosenDisplay !== x.correctDisplay).map((x) => x.q);

      const titleTag = opts.ownerItem ? `${opts.ownerItem.code}: ${tr(opts.ownerItem.cleanTitle)}` : t("customQuizTitle");
      const shareStr = `🪷 ${t("appTitle")}\n${t("brandTitle")}\n${titleTag}\nQuiz Score: ${right}/${total} (${pct}%)\n• ${t("contentAccuracy")}: ${cB.ok}/${cB.total}\n• ${t("applicationAccuracy")}: ${aB.ok}/${aB.total}`;

      host.innerHTML = `
        <div class="result-hero">
          <div class="score-ring">
            <span class="big">${pct}%</span>
            <span class="small">${right} / ${total}</span>
          </div>
          <h3 style="color:var(--primary);font-size:1.3rem;margin-bottom:6px;">${esc(t("resultTitle"))}</h3>
          <p style="margin:0 auto;max-width:540px;color:var(--ink-muted);">${esc(gradeMsg)}</p>
        </div>

        <div class="breakdown-grid">
          <div class="breakdown-card">
            <div style="display:flex;justify-content:space-between;font-weight:700;font-size:0.86rem;">
              <span>📘 ${esc(t("contentAccuracy"))}</span>
              <span>${cB.total ? `${cB.ok}/${cB.total} (${cB.pct}%)` : "—"}</span>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:${cB.pct}%"></div></div>
          </div>
          <div class="breakdown-card">
            <div style="display:flex;justify-content:space-between;font-weight:700;font-size:0.86rem;">
              <span>🧭 ${esc(t("applicationAccuracy"))}</span>
              <span>${aB.total ? `${aB.ok}/${aB.total} (${aB.pct}%)` : "—"}</span>
            </div>
            <div class="bar-track"><div class="bar-fill teal" style="width:${aB.pct}%"></div></div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:18px;">
          ${[[t("diffSimple"), sB], [t("diffMedium"), mB], [t("diffHard"), hB]].map(([lbl, b]) => `
            <div style="padding:10px;border-radius:10px;background:var(--bg);border:1px solid var(--border);text-align:center;">
              <div style="font-size:0.75rem;color:var(--ink-muted);font-weight:700;">${esc(lbl)}</div>
              <div style="font-weight:700;color:var(--primary);">${b.total ? `${b.ok}/${b.total}` : "—"}</div>
            </div>
          `).join("")}
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
          <button type="button" class="btn btn-primary btn-sm" id="retryAllBtn">↻ ${esc(t("retryAll"))}</button>
          ${wrongList.length ? `<button type="button" class="btn btn-teal btn-sm" id="retryWrongBtn">🎯 ${esc(t("retryWrong"))} (${wrongList.length})</button>` : ""}
          <button type="button" class="btn btn-outline btn-sm" id="toggleReviewBtn">${ui.showReview ? esc(t("hideReview")) : esc(t("reviewAnswers"))}</button>
          <button type="button" class="btn btn-gold btn-sm" id="shareQuizScoreBtn">↗ ${esc(t("shareScore"))}</button>
        </div>

        ${ui.showReview ? `
          <div class="review-list">
            ${session.items.map((it, i) => {
              const ok = it.chosenDisplay === it.correctDisplay;
              const yourOpt = it.q.options[it.order[it.chosenDisplay]];
              const corrOpt = it.q.options[it.q.correctIndex];
              return `
                <div class="review-item ${ok ? "ok" : "bad"}">
                  <div class="q-meta-badges" style="margin-bottom:6px;">
                    <span class="badge badge-code">#${i + 1}</span>
                    <span class="badge badge-${it.q.difficulty}">${esc(diffLabel(it.q.difficulty))}</span>
                    <span class="badge badge-${it.q.source}">${esc(sourceLabel(it.q.source))}</span>
                    ${it.q.itemCode ? `<span class="badge badge-code">${esc(it.q.itemCode)}</span>` : ""}
                  </div>
                  <div style="font-weight:700;margin-bottom:6px;">${esc(tr(it.q.question))}</div>
                  <div style="font-size:0.86rem;margin-bottom:3px;color:${ok ? "var(--success)" : "var(--danger)"};">
                    ${ok ? "✓" : "✗"} <strong>${esc(t("yourAnswer"))}:</strong> ${esc(tr(yourOpt))}
                  </div>
                  ${!ok ? `<div style="font-size:0.86rem;margin-bottom:3px;color:var(--success);">✓ <strong>${esc(t("rightAnswer"))}:</strong> ${esc(tr(corrOpt))}</div>` : ""}
                  <div style="font-size:0.84rem;color:var(--ink-muted);margin-top:6px;">${esc(tr(it.q.explanation))}</div>
                </div>
              `;
            }).join("")}
          </div>
        ` : ""}
      `;

      host.querySelector("#retryAllBtn").addEventListener("click", () => {
        const fresh = createQuizSession(session.items.map((x) => x.q), true, session.ownerKey);
        if (opts.isCustom) { ui.arenaQuiz = fresh; ui.showReview = false; renderQuizArena(); }
        else { ui.detailQuiz = fresh; ui.showReview = false; renderDetailQuiz(document.getElementById("detailTabContent"), opts.ownerItem); }
      });
      host.querySelector("#retryWrongBtn")?.addEventListener("click", () => {
        const fresh = createQuizSession(wrongList, true, session.ownerKey);
        if (opts.isCustom) { ui.arenaQuiz = fresh; ui.showReview = false; renderQuizArena(); }
        else { ui.detailQuiz = fresh; ui.showReview = false; renderDetailQuiz(document.getElementById("detailTabContent"), opts.ownerItem); }
      });
      host.querySelector("#toggleReviewBtn").addEventListener("click", () => {
        ui.showReview = !ui.showReview;
        rerender();
      });
      host.querySelector("#shareQuizScoreBtn").addEventListener("click", () => openWhatsApp(shareStr));
      return;
    }

    // Active Question Screen
    const cur = session.items[session.idx];
    const q = cur.q;
    const answered = cur.chosenDisplay !== null;
    const isCorrect = answered && cur.chosenDisplay === cur.correctDisplay;
    const scoreSoFar = session.items.filter((x) => x.chosenDisplay !== null && x.chosenDisplay === x.correctDisplay).length;
    const pctBar = Math.round(((session.idx + (answered ? 1 : 0)) / session.items.length) * 100);

    host.innerHTML = `
      <div class="quiz-topbar">
        <div class="q-meta-badges">
          <span class="badge badge-code">${esc(t("questionProgress"))} ${session.idx + 1} / ${session.items.length}</span>
          <span class="badge badge-${q.difficulty}">${esc(diffLabel(q.difficulty))}</span>
          <span class="badge badge-${q.source}">${esc(sourceLabel(q.source))}</span>
          ${q.itemCode ? `<span class="badge badge-code">${esc(q.itemCode)}</span>` : ""}
        </div>
        <span style="font-size:0.84rem;font-weight:700;color:var(--primary);">${esc(t("scoreLabel"))}: ${scoreSoFar}</span>
      </div>

      <div class="quiz-progress-bar"><div class="quiz-progress-fill" style="width:${pctBar}%"></div></div>

      <div class="question-text">${esc(tr(q.question))}</div>

      <div class="options-list">
        ${cur.order.map((origIdx, dispIdx) => {
          let cls = "";
          if (answered) {
            if (dispIdx === cur.correctDisplay) cls = "is-correct";
            else if (dispIdx === cur.chosenDisplay) cls = "is-wrong";
            else cls = "is-dim";
          }
          return `
            <button type="button" class="option-btn ${cls}" data-opt-idx="${dispIdx}" ${answered ? "disabled" : ""}>
              <span class="option-letter">${OPTION_LETTERS[dispIdx]}</span>
              <span>${esc(tr(q.options[origIdx]))}</span>
            </button>
          `;
        }).join("")}
      </div>

      ${answered ? `
        <div class="explanation-box ${isCorrect ? "" : "wrong"}">
          <strong>${isCorrect ? "✓ " + esc(t("correctMsg")) : "✗ " + esc(t("wrongMsg"))}</strong>
          <div style="font-size:0.9rem;">${esc(tr(q.explanation))}</div>
        </div>
      ` : ""}

      <div class="quiz-footer-actions">
        <button type="button" class="btn btn-ghost btn-sm" id="quitQuizBtn">✕ ${esc(t("backToShibir").replace("← ", ""))}</button>
        ${answered ? `
          <button type="button" class="btn btn-primary" id="nextQBtn">
            ${session.idx < session.items.length - 1 ? esc(t("nextQuestion")) : esc(t("finishQuiz"))}
          </button>
        ` : `<span style="font-size:0.76rem;color:var(--ink-subtle);">1–4 / A–D</span>`}
      </div>
    `;

    host.querySelectorAll("[data-opt-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (cur.chosenDisplay !== null) return;
        cur.chosenDisplay = Number(btn.dataset.optIdx);
        rerender();
      });
    });
    host.querySelector("#nextQBtn")?.addEventListener("click", () => {
      if (session.idx < session.items.length - 1) session.idx++;
      else session.finished = true;
      rerender();
    });
    host.querySelector("#quitQuizBtn").addEventListener("click", () => {
      if (opts.isCustom) { ui.arenaQuiz = null; renderQuizArena(); }
      else { ui.detailQuiz = null; renderDetailQuiz(document.getElementById("detailTabContent"), opts.ownerItem); }
    });
  }

  // ---------- Keyboard shortcuts inside active quiz ----------
  document.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) || "";
    if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
    let activeSession = null;
    let hostId = null;
    if (ui.view === "quiz" && ui.arenaQuiz && !ui.arenaQuiz.finished) {
      activeSession = ui.arenaQuiz;
      hostId = "arenaQuizHost";
    } else if (ui.view === "detail" && ui.detailTab === "quiz" && ui.detailQuiz && !ui.detailQuiz.finished) {
      activeSession = ui.detailQuiz;
      hostId = "detQuizHost";
    }
    if (!activeSession) return;
    const host = document.getElementById(hostId);
    if (!host) return;
    const keyMap = { "1": 0, "2": 1, "3": 2, "4": 3, a: 0, b: 1, c: 2, d: 3 };
    const k = e.key.toLowerCase();
    const cur = activeSession.items[activeSession.idx];
    if (cur.chosenDisplay === null && k in keyMap) {
      const btn = host.querySelector(`[data-opt-idx="${keyMap[k]}"]`);
      btn?.click();
    } else if (cur.chosenDisplay !== null && e.key === "Enter") {
      host.querySelector("#nextQBtn")?.click();
    }
  });

  // ---------- Wire Global Controls ----------
  function wireGlobalEvents() {
    document.getElementById("brandHomeBtn")?.addEventListener("click", () => navigate("shibir"));

    document.querySelectorAll(".lang-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.lang = b.dataset.lang;
        saveState();
        renderActiveView();
      });
    });

    document.querySelectorAll("[data-font-action]").forEach((b) => {
      b.addEventListener("click", () => {
        const i = FONT_STEPS.indexOf(state.font);
        const ni = b.dataset.fontAction === "inc" ? Math.min(FONT_STEPS.length - 1, i + 1) : Math.max(0, i - 1);
        state.font = FONT_STEPS[ni];
        saveState();
        applyShellPreferences();
      });
    });

    document.getElementById("themeToggle")?.addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      saveState();
      applyShellPreferences();
    });

    document.querySelectorAll(".nav-tab, .mobile-tab").forEach((b) => {
      b.addEventListener("click", () => navigate(b.dataset.view));
    });

    window.addEventListener("popstate", () => {
      syncFromHash();
      renderActiveView();
    });
  }

  // ---------- Bootstrap ----------
  function init() {
    wireGlobalEvents();
    if (!window.SHIBIR_DATA || !Array.isArray(window.SHIBIR_DATA.items)) {
      const lv = document.getElementById("loadingView");
      if (lv) lv.innerHTML = "<p>Content data not loaded yet. Please ensure data/content.js is present.</p>";
      return;
    }
    DATA = window.SHIBIR_DATA;
    ALL_ITEMS = DATA.items.slice().sort(itemSortOrder);
    ITEM_BY_KEY = {};
    ALL_ITEMS.forEach((it) => { ITEM_BY_KEY[it.key] = it; });

    // Pick a gentle daily contemplation based on day-of-year
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 0);
    const doy = Math.floor((now - start) / 86400000);
    ui.quoteIdx = doy % ALL_ITEMS.length;

    syncFromHash();
    renderActiveView();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
