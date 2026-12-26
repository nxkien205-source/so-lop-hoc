/**
 * SỔ LỚP HỌC · ỨNG DỤNG CHÍNH
 * Kết nối Giao diện sổ 2 trang, Theme Studio, Phân quyền 3 vai trò,
 * Đồng bộ Cloud Firebase (1B) & Chấm bài tự động Gemini AI chờ GV duyệt (2A).
 */

(function () {
  const SESSION_KEY = "soLopHoc_session_v1";
  const USER_THEME_KEY = "soLopHoc_user_theme_v1";

  const ROLE_LABELS = {
    teacher: "Giáo viên",
    parent: "Phụ huynh",
    student: "Học sinh",
  };

  // Trạng thái giao diện runtime (không lưu vào DB)
  const ui = {
    role: null, // "teacher" | "parent" | "student"
    selectedLoginRole: "teacher",
    selectedMonth: null,
    spreadIndex: 0,
    themeGroup: "basic",
    notifFilter: "all",
    // Lưu ảnh, tệp đính kèm & ghi chú học sinh chuẩn bị nộp theo từng lessonId
    pendingUploadImages: {},
    pendingUploadDocs: {},
    pendingNotes: {},
    // Giáo viên bật form "Nộp thử như học sinh" cho lessonId nào
    teacherTestSubmitOpen: {},
    // Đính kèm phần chữa chi tiết AI khi công bố cho lessonId nào
    shareAiDetailsChecked: {},
    // Thu gọn/mở rộng thẻ Tổng hợp Công thức trên đầu sổ
    formulaCollapsed: false,
    pendingFormulaFile: null,
    // Ảnh đáp án & tệp đính kèm tạm thời trong Modal Thêm/Sửa buổi học
    modalRubricImages: [],
    modalDocFiles: [],
    modalProblemFiles: [],
    modalHwFiles: [],
    modalPendingDeleteFileIds: [],
    // Trạng thái xoay/zoom/tải về của Lightbox & PDF Viewer
    lightboxRotation: 0,
    lightboxZoomed: false,
    lightboxFileName: "tai-lieu.jpg",
    pdfCurrentBlobUrl: "",
    pdfCurrentDataUrl: "",
    pdfCurrentFileName: "tai-lieu.pdf",
  };

  // ============ TIỆN ÍCH CHUNG ============
  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    const trimmed = String(url || "").trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return "https://" + trimmed;
  }

  function generateId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function formatFileSize(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function getFileIcon(name = "", mime = "") {
    const lower = `${name} ${mime}`.toLowerCase();
    if (lower.includes("pdf")) return "📕";
    if (lower.includes("word") || /\.docx?\b/.test(lower)) return "📘";
    if (lower.includes("excel") || lower.includes("spreadsheet") || /\.xlsx?\b/.test(lower)) return "📊";
    if (lower.includes("powerpoint") || lower.includes("presentation") || /\.pptx?\b/.test(lower)) return "📙";
    if (lower.includes("image/") || /\.(png|jpe?g|webp|gif)\b/.test(lower)) return "🖼️";
    return "📎";
  }

  function dataUrlToBlobUrl(dataUrl) {
    const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || "");
    if (!match) return dataUrl;
    const mime = match[1];
    const bin = atob(match[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: mime });
    return URL.createObjectURL(blob);
  }

  function triggerFileDownload(dataUrl, fileName) {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = fileName || "tai-lieu";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function renderDirectFileChips(lessonId, bucket, files, isTeacher) {
    if (!Array.isArray(files) || files.length === 0) return "";
    return `
      <div class="direct-files-strip">
        ${files
          .map(
            (f) => `
          <span class="file-chip-wrap">
            <button type="button" class="file-chip-btn open-direct-file-btn" data-file-id="${escapeHtml(
              f.id
            )}" data-file-name="${escapeHtml(f.name)}" title="Bấm để xem hoặc tải ${escapeHtml(f.name)}">
              <span>${getFileIcon(f.name, f.mimeType)}</span>
              <span class="file-chip-name">${escapeHtml(f.name)}</span>
              <span class="file-chip-size">(${escapeHtml(formatFileSize(f.size))})</span>
            </button>
            ${
              isTeacher
                ? `<button type="button" class="file-chip-del delete-direct-file-btn" data-lesson-id="${escapeHtml(
                    lessonId
                  )}" data-bucket="${escapeHtml(bucket)}" data-file-id="${escapeHtml(
                    f.id
                  )}" title="Xóa tệp này">✕</button>`
                : ""
            }
          </span>`
          )
          .join("")}
      </div>
    `;
  }

  async function openDirectFile(fileId, fallbackName = "tai-lieu") {
    showToast("Đang mở tệp...", "info");
    try {
      const record = await window.dataStore.downloadDirectFile(fileId);
      const name = record.name || fallbackName;
      const mime = (record.mimeType || "").toLowerCase();

      if (mime.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(name)) {
        openLightbox(record.dataUrl, name, name);
        return;
      }

      if (mime.includes("pdf") || /\.pdf$/i.test(name)) {
        if (ui.pdfCurrentBlobUrl) {
          URL.revokeObjectURL(ui.pdfCurrentBlobUrl);
        }
        const blobUrl = dataUrlToBlobUrl(record.dataUrl);
        ui.pdfCurrentBlobUrl = blobUrl;
        ui.pdfCurrentDataUrl = record.dataUrl;
        ui.pdfCurrentFileName = name;
        $("pdf-viewer-title").textContent = `📕 ${name}`;
        $("pdf-viewer-frame").src = blobUrl;
        $("pdf-viewer-modal").classList.remove("hidden");
        return;
      }

      // Word, Excel, PowerPoint hoặc định dạng khác -> tải thẳng về máy
      triggerFileDownload(record.dataUrl, name);
      showToast(`Đã tải tệp "${name}" về máy!`, "success");
    } catch (err) {
      showToast(err.message || "Không mở được tệp này.", "error");
    }
  }

  function formatVnd(amount) {
    const n = Number(amount) || 0;
    return n.toLocaleString("vi-VN") + " đ";
  }

  function formatMonthLabel(monthKey) {
    const [y, m] = String(monthKey || "").split("-");
    if (!y || !m) return monthKey || "";
    return `Tháng ${Number(m)}/${y}`;
  }

  function formatVietnameseDate(dateStr) {
    if (!dateStr) return "";
    const parts = dateStr.split("-").map(Number);
    if (parts.length !== 3) return dateStr;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    const weekdays = [
      "Chủ nhật",
      "thứ 2",
      "thứ 3",
      "thứ 4",
      "thứ 5",
      "thứ 6",
      "thứ 7",
    ];
    return `${weekdays[d.getDay()]}, ${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function formatShortDate(dateStr) {
    if (!dateStr) return "";
    const parts = dateStr.split("-").map(Number);
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}`;
  }

  function formatFullShortDate(dateStr) {
    if (!dateStr) return "";
    const parts = dateStr.split("-").map(Number);
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function formatDateTime(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${d.getDate()}/${
      d.getMonth() + 1
    }/${d.getFullYear()}`;
  }

  function formatShortDateTime(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getHours())}:${pad(d.getMinutes())} · ${d.getDate()}/${
      d.getMonth() + 1
    }/${d.getFullYear()}`;
  }

  function showToast(message, type = "info") {
    const container = $("toast-container");
    if (!container) return;
    const el = document.createElement("div");
    el.className = `toast ${type !== "info" ? "toast-" + type : ""}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      el.style.transition = "all 0.2s ease";
      setTimeout(() => el.remove(), 220);
    }, 3600);
  }

  function sendBrowserNotification(title, body, tag = "so-lop-hoc") {
    if (window.pwaNotify) {
      window.pwaNotify.showDeviceNotification(title, body, tag);
      return;
    }
    if ("Notification" in window && Notification.permission === "granted") {
      try {
        new Notification(title, { body });
      } catch (_) {}
    }
  }

  function formatLateDuration(dueIso, submittedDate) {
    if (!dueIso) return "nộp muộn";
    const diffMs = submittedDate.getTime() - new Date(dueIso).getTime();
    if (diffMs <= 0) return "đúng hạn";
    const mins = Math.max(1, Math.round(diffMs / 60000));
    if (mins < 60) return `muộn ${mins} phút`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours < 24) return remMins ? `muộn ${hours} giờ ${remMins} phút` : `muộn ${hours} giờ`;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours ? `muộn ${days} ngày ${remHours} giờ` : `muộn ${days} ngày`;
  }

  function jumpToLesson(lessonId) {
    const ls = window.dataStore.state.lessons.find((l) => l.id === lessonId);
    if (!ls) return;
    ui.selectedMonth = ls.monthKey || ls.date.slice(0, 7);
    const monthLessons = getLessonsInMonth(ui.selectedMonth);
    const idx = monthLessons.findIndex((l) => l.id === ls.id);
    if (idx >= 0) ui.spreadIndex = Math.floor(idx / 2);
    renderAll();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ============ HỆ THỐNG ĐỔI MÀU & 24 GIAO DIỆN (THEME STUDIO) ============
  function darkenHex(hex, percent = 16) {
    const clean = (hex || "").replace("#", "");
    if (clean.length !== 6) return hex;
    const num = parseInt(clean, 16);
    const r = Math.max(0, Math.round(((num >> 16) & 255) * (1 - percent / 100)));
    const g = Math.max(0, Math.round(((num >> 8) & 255) * (1 - percent / 100)));
    const b = Math.max(0, Math.round((num & 255) * (1 - percent / 100)));
    return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
  }

  function getActiveThemeConfig() {
    try {
      const saved = localStorage.getItem(USER_THEME_KEY);
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return (
      window.dataStore.state.settings.theme || {
        preset: "classic",
        customAccent: "",
        paper: "lined",
        fxEnabled: true,
      }
    );
  }

  function renderThemeFx(themeMeta, fxEnabled) {
    const layer = $("theme-fx-layer");
    if (!layer) return;
    layer.innerHTML = "";
    if (!fxEnabled || !themeMeta || themeMeta.fx === "none") return;

    const symbols = themeMeta.fxSymbols || ["✦"];
    const count = themeMeta.fx === "stars" ? 20 : themeMeta.fx === "snow" ? 18 : 14;
    const frag = document.createDocumentFragment();

    for (let i = 0; i < count; i++) {
      const el = document.createElement("span");
      el.className = `fx-particle fx-${themeMeta.fx}`;
      el.textContent = symbols[i % symbols.length];

      if (themeMeta.fx === "stars") {
        // Đặt sao nhẹ ở hai mép & phía trên để không che chữ trong sổ
        const leftPos = i % 2 === 0 ? Math.random() * 18 : 82 + Math.random() * 17;
        el.style.left = `${leftPos.toFixed(1)}%`;
        el.style.top = `${(6 + Math.random() * 88).toFixed(1)}%`;
        el.style.fontSize = `${(10 + (i % 4) * 4)}px`;
        el.style.animationDuration = `${(3 + (i % 5) * 1.1).toFixed(1)}s`;
        el.style.animationDelay = `${((i * 0.45) % 4).toFixed(1)}s`;
      } else {
        el.style.left = `${(2 + (i * 97) / count + (Math.random() * 4 - 2)).toFixed(1)}%`;
        el.style.fontSize = `${(11 + (i % 4) * 3)}px`;
        el.style.animationDuration = `${(9 + (i % 6) * 2.2).toFixed(1)}s`;
        el.style.animationDelay = `${(-Math.random() * 12).toFixed(1)}s`;
      }
      frag.appendChild(el);
    }
    layer.appendChild(frag);
  }

  function renderThemeCatalogGrid(group, activePresetId) {
    const grid = $("theme-preset-grid");
    if (!grid || !Array.isArray(window.THEME_CATALOG)) return;
    const items = window.THEME_CATALOG.filter((t) => t.group === group);
    grid.innerHTML = items
      .map(
        (t) => `
      <button type="button" class="theme-swatch ${t.id === activePresetId ? "active" : ""}" data-theme="${escapeHtml(
          t.id
        )}">
        <span class="swatch-preview" style="background: linear-gradient(135deg, ${t.colors[0]} 48%, ${
          t.colors[1]
        } 52%);">${t.icon}</span>
        <span class="swatch-text">
          <span class="swatch-name">${escapeHtml(t.name)}</span>
          <span class="swatch-sub">${escapeHtml(t.subtitle)}</span>
        </span>
      </button>
    `
      )
      .join("");
  }

  function applyTheme(themeCfg, persistLocal = true) {
    const cfg = {
      preset: themeCfg.preset || "classic",
      customAccent: themeCfg.customAccent || "",
      paper: themeCfg.paper || "lined",
      fxEnabled: themeCfg.fxEnabled !== false,
    };

    const html = document.documentElement;
    html.setAttribute("data-theme", cfg.preset);
    html.setAttribute("data-paper", cfg.paper);

    if (cfg.customAccent) {
      html.style.setProperty("--accent", cfg.customAccent);
      html.style.setProperty("--accent-hover", darkenHex(cfg.customAccent, 18));
      html.style.setProperty(
        "--accent-soft",
        `color-mix(in srgb, ${cfg.customAccent} 15%, transparent)`
      );
    } else {
      html.style.removeProperty("--accent");
      html.style.removeProperty("--accent-hover");
      html.style.removeProperty("--accent-soft");
    }

    const meta = window.getThemeMeta ? window.getThemeMeta(cfg.preset) : null;
    if (meta) {
      const avatarEl = $("header-avatar");
      if (avatarEl) {
        avatarEl.textContent = meta.icon;
        avatarEl.title = `Giao diện: ${meta.name}`;
      }
      const captionEl = $("active-theme-caption");
      if (captionEl) captionEl.textContent = `Đang dùng: ${meta.icon} ${meta.name}`;
      const metaColor = $("meta-theme-color");
      if (metaColor) metaColor.setAttribute("content", cfg.customAccent || meta.colors[1]);
      renderThemeFx(meta, cfg.fxEnabled);
      renderFestivalDecorations(meta, cfg.fxEnabled);
    }

    if (persistLocal) {
      try {
        localStorage.setItem(USER_THEME_KEY, JSON.stringify(cfg));
      } catch (_) {}
    }

    syncThemePopoverUI(cfg);
    if (ui.role) {
      renderBookSpread();
    }
  }

  function getActiveFestivalDecor() {
    const cfg = getActiveThemeConfig();
    if (cfg.fxEnabled === false) return null;
    const meta = window.getThemeMeta ? window.getThemeMeta(cfg.preset) : null;
    if (!meta || !Array.isArray(meta.bannerIcons) || meta.bannerIcons.length === 0) {
      return null;
    }
    return { meta, icons: meta.bannerIcons };
  }

  function renderPageTopGarland(decor) {
    if (!decor) return "";
    const list = decor.icons.slice(0, 7);
    const pieces = [];
    list.forEach((ic, idx) => {
      pieces.push(`<span class="page-garland-node">${ic}</span>`);
      if (idx < list.length - 1) pieces.push(`<span class="page-garland-wire"></span>`);
    });
    return `<div class="page-top-garland" aria-hidden="true">${pieces.join("")}</div>`;
  }

  function renderHangingOrnaments(decor, compact = false) {
    if (!decor) return "";
    const lengths = compact ? [14, 24, 18, 28, 16, 22] : [22, 42, 28, 52, 34, 46, 24];
    const items = lengths.map((h, i) => {
      const icon = decor.icons[i % decor.icons.length];
      return `
        <span class="ornament-drop">
          <span class="ornament-string" style="height:${h}px"></span>
          <span class="ornament-charm">${icon}</span>
        </span>
      `;
    });
    return `<div class="hanging-ornaments-row ${
      compact ? "page-bottom-ornaments" : ""
    }" aria-hidden="true">${items.join("")}</div>`;
  }

  function renderFestivalDivider(decor, offset = 0) {
    if (!decor) return "";
    const a = decor.icons[offset % decor.icons.length];
    const b = decor.icons[(offset + 1) % decor.icons.length];
    const c = decor.icons[(offset + 2) % decor.icons.length];
    return `<div class="festival-line-divider" aria-hidden="true"><span>${a}</span><span>${b}</span><span>${c}</span></div>`;
  }

  function renderEmptyRuledLines(decor) {
    if (!decor) return "";
    const rows = [0, 1, 2, 3, 4].map((idx) => {
      const leftIc = idx % 2 === 0 ? decor.icons[idx % decor.icons.length] : "";
      const rightIc = idx % 2 === 1 ? decor.icons[(idx + 2) % decor.icons.length] : "";
      return `<div class="empty-ruled-line"><span>${leftIc}</span><span>${rightIc}</span></div>`;
    });
    return `<div class="empty-lined-notes" aria-hidden="true">${rows.join("")}</div>`;
  }

  function festivalLabelIcon(decor, idx) {
    if (!decor) return "";
    return `<span class="block-festival-icon" aria-hidden="true">${
      decor.icons[idx % decor.icons.length]
    }</span>`;
  }

  function renderFestivalDecorations(meta, fxEnabled) {
    const ribbon = $("festival-ribbon");
    const loginStrip = $("login-festival-strip");
    const cornerEls = [$("corner-tl"), $("corner-tr"), $("corner-bl"), $("corner-br")];

    const hasDecor = Boolean(meta && meta.bannerText && Array.isArray(meta.bannerIcons) && meta.bannerIcons.length > 0);
    if (!hasDecor || !fxEnabled) {
      if (ribbon) ribbon.classList.add("hidden");
      if (loginStrip) loginStrip.classList.add("hidden");
      cornerEls.forEach((el) => el && el.classList.add("hidden"));
      return;
    }

    const icons = meta.bannerIcons;
    const half = Math.ceil(icons.length / 2);
    const leftIcons = icons.slice(0, half).map((ic) => `<span>${ic}</span>`).join("");
    const rightIcons = icons.slice(half).map((ic) => `<span>${ic}</span>`).join("");

    if (ribbon) {
      ribbon.innerHTML = `
        <span class="festival-ribbon-icons">${leftIcons}</span>
        <span>${escapeHtml(meta.bannerText)}</span>
        <span class="festival-ribbon-icons">${rightIcons}</span>
      `;
      ribbon.classList.remove("hidden");
    }

    if (loginStrip) {
      loginStrip.innerHTML = `${icons.slice(0, 3).join(" ")} <span>${escapeHtml(meta.bannerText)}</span> ${icons.slice(-2).join(" ")}`;
      loginStrip.classList.remove("hidden");
    }

    const corners = Array.isArray(meta.corners) ? meta.corners : [];
    cornerEls.forEach((el, idx) => {
      if (!el) return;
      if (corners[idx]) {
        el.textContent = corners[idx];
        el.classList.remove("hidden");
      } else {
        el.classList.add("hidden");
      }
    });
  }

  function syncThemePopoverUI(cfg) {
    const meta = window.getThemeMeta ? window.getThemeMeta(cfg.preset) : null;
    if (meta && !["basic", "festival", "zodiac"].includes(ui.themeGroup)) {
      ui.themeGroup = meta.group;
    }

    document.querySelectorAll("#theme-group-tabs .theme-group-tab").forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.group === ui.themeGroup);
    });

    renderThemeCatalogGrid(ui.themeGroup, cfg.preset);

    document.querySelectorAll("#paper-pattern-grid .pattern-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.paper === cfg.paper);
    });

    const fxToggle = $("theme-fx-toggle");
    if (fxToggle) fxToggle.checked = cfg.fxEnabled !== false;

    const computedAccent =
      cfg.customAccent ||
      getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() ||
      "#21615c";
    const colorInput = $("custom-accent-input");
    const hexLabel = $("custom-accent-hex");
    if (colorInput && /^#[0-9a-f]{6}$/i.test(computedAccent)) {
      colorInput.value = computedAccent;
    }
    if (hexLabel) {
      hexLabel.textContent = computedAccent.toUpperCase();
    }
  }

  // ============ ĐĂNG NHẬP & PHÂN QUYỀN ============
  function loadSavedSession() {
    const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && ["teacher", "parent", "student"].includes(parsed.role)) {
        return parsed.role;
      }
    } catch (_) {}
    return null;
  }

  function saveSession(role, remember) {
    const payload = JSON.stringify({ role, at: Date.now() });
    if (remember) {
      localStorage.setItem(SESSION_KEY, payload);
      sessionStorage.removeItem(SESSION_KEY);
    } else {
      sessionStorage.setItem(SESSION_KEY, payload);
      localStorage.removeItem(SESSION_KEY);
    }
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  }

  function renderLoginScreen() {
    const settings = window.dataStore.state.settings;
    document.querySelectorAll(".teacher-only").forEach((el) => el.classList.add("hidden"));
    $("login-subtitle").textContent = `Chọn vai trò và nhập mật khẩu để vào lớp học của ${
      settings.studentShortName || "học sinh"
    }.`;

    // Chỉ hiển thị gợi ý mật khẩu mặc định nếu chưa đổi mật khẩu
    const isDefaultPw =
      settings.passwords.teacher === "gv123" &&
      settings.passwords.parent === "ph123" &&
      settings.passwords.student === "hs123";
    $("login-demo-hint").classList.toggle("hidden", !isDefaultPw);
  }

  function enterApp(role) {
    ui.role = role;
    $("login-screen").classList.add("hidden");
    $("app-shell").classList.remove("hidden");
    renderAll();
    // Tự động kiểm tra bài quá hạn chưa nộp cho Giáo viên & Phụ huynh khi mở App
    if (role === "teacher" || role === "parent") {
      autoCheckOverdueHomework();
    }
  }

  function logout() {
    clearSession();
    ui.role = null;
    $("app-shell").classList.add("hidden");
    $("login-screen").classList.remove("hidden");
    $("login-password").value = "";
    $("login-error").classList.add("hidden");
    closeNotifDrawer();
    $("theme-popover").classList.add("hidden");
    renderLoginScreen();
  }

  // ============ TÍNH TOÁN DỮ LIỆU THEO THÁNG ============
  function getMonthsSummary() {
    const map = new Map();
    window.dataStore.state.lessons.forEach((ls) => {
      const mk = ls.monthKey || (ls.date ? ls.date.slice(0, 7) : "2026-12");
      map.set(mk, (map.get(mk) || 0) + 1);
    });
    const keys = Array.from(map.keys()).sort((a, b) => a.localeCompare(b));
    return keys.map((key) => ({ key, count: map.get(key) }));
  }

  function getLessonsInMonth(monthKey) {
    return window.dataStore.state.lessons
      .filter((ls) => (ls.monthKey || (ls.date ? ls.date.slice(0, 7) : "")) === monthKey)
      .sort((a, b) => {
        const cmp = (b.date || "").localeCompare(a.date || "");
        if (cmp !== 0) return cmp;
        return (b.id || "").localeCompare(a.id || "");
      });
  }

  function getSubmissionsForLesson(lessonId) {
    return window.dataStore.state.submissions
      .filter((s) => s.lessonId === lessonId)
      .sort((a, b) => (b.attempt || 0) - (a.attempt || 0));
  }

  function computeQualityInfo(evaluation) {
    if (!evaluation || !evaluation.approved || evaluation.score === "" || evaluation.score === null || evaluation.score === undefined) {
      return { text: "Chất lượng buổi học: chưa đánh giá", cls: "" };
    }
    const score = Number(evaluation.score);
    const att = Number(evaluation.attitude ?? 100);
    if (Number.isNaN(score)) return { text: "Chất lượng buổi học: chưa đánh giá", cls: "" };
    const weighted = score * 0.8 + (att / 10) * 0.2;
    if (weighted >= 8.5) return { text: `Chất lượng buổi học: Xuất sắc (${weighted.toFixed(1)}/10)`, cls: "rated-high" };
    if (weighted >= 7.0) return { text: `Chất lượng buổi học: Tốt (${weighted.toFixed(1)}/10)`, cls: "rated-high" };
    if (weighted >= 5.5) return { text: `Chất lượng buổi học: Khá (${weighted.toFixed(1)}/10)`, cls: "rated-mid" };
    return { text: `Chất lượng buổi học: Cần cố gắng (${weighted.toFixed(1)}/10)`, cls: "rated-low" };
  }

  // ============ RENDER TOÀN BỘ GIAO DIỆN ============
  function renderAll() {
    if (!ui.role) {
      renderLoginScreen();
      return;
    }

    const { settings, notifications, submissions } = window.dataStore.state;
    const isTeacher = ui.role === "teacher";

    // Hiện/ẩn các phần tử chỉ dành cho giáo viên
    document.querySelectorAll(".teacher-only").forEach((el) => {
      el.classList.toggle("hidden", !isTeacher);
    });

    // Header
    $("header-title").textContent = `Sổ Lớp Học · ${settings.studentShortName || "Học sinh"}`;
    $("header-subject").textContent = settings.subject || "";
    $("role-badge").textContent = ROLE_LABELS[ui.role] || ui.role;

    // Trạng thái Cloud / Local
    const syncPill = $("sync-status-pill");
    const syncText = $("sync-status-text");
    if (window.dataStore.mode === "cloud") {
      syncPill.className = "sync-pill sync-cloud";
      syncText.textContent = "Cloud Firebase";
    } else {
      syncPill.className = "sync-pill sync-local";
      syncText.textContent = "Cục bộ (Local)";
    }

    // Trạng thái Gemini AI (chỉ hiện badge cho GV hoặc khi đang bật)
    const aiPill = $("ai-status-pill");
    const hasGeminiKey = Boolean((settings.gemini?.apiKey || "").trim());
    aiPill.classList.toggle("hidden", !isTeacher);
    aiPill.textContent = hasGeminiKey ? "✨ Gemini AI: Sẵn sàng" : "✨ Gemini AI: Demo";

    // Badge thông báo chưa đọc
    const unreadCount = notifications.filter((n) => !n.read).length;
    const badge = $("notif-badge");
    badge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
    badge.classList.toggle("hidden", unreadCount === 0);

    // Chọn tháng hợp lệ
    const months = getMonthsSummary();
    if (!ui.selectedMonth || !months.some((m) => m.key === ui.selectedMonth)) {
      ui.selectedMonth = months.length ? months[months.length - 1].key : new Date().toISOString().slice(0, 7);
    }

    renderSidebar(months, submissions);
    renderHomeworkAlertBar();
    renderFormulaHub();
    renderBookSpread();
    renderNotificationsDrawer();
  }

  // ============ KHO TỔNG HỢP CÔNG THỨC TOÀN BỘ CHƯƠNG (ĐẦU SỔ) ============
  function renderFormulaHub() {
    const card = $("formula-hub-card");
    const body = $("formula-hub-body");
    const listEl = $("formula-hub-list");
    const subEl = $("formula-hub-sub");
    const toggleBtn = $("formula-toggle-btn");
    if (!card || !listEl) return;

    const isTeacher = ui.role === "teacher";
    const items = Array.isArray(window.dataStore.state.settings.formulaBank)
      ? window.dataStore.state.settings.formulaBank
      : [];

    if (body) body.classList.toggle("hidden", ui.formulaCollapsed);
    if (toggleBtn) toggleBtn.textContent = ui.formulaCollapsed ? `Mở rộng (${items.length})` : "Thu gọn";

    if (subEl) {
      subEl.textContent =
        items.length > 0
          ? `${items.length} tài liệu công thức tổng hợp — bấm để xem trực tiếp hoặc tải về`
          : "Tài liệu công thức trọng tâm — giúp học sinh tra cứu nhanh mọi lúc";
    }

    if (items.length === 0) {
      listEl.innerHTML = `<div class="formula-empty-box">${
        isTeacher
          ? 'Chưa có tệp công thức nào. Bấm <strong>"📎 + Tải file công thức"</strong> để ghim bảng công thức cả chương/cả năm ngay trên đầu sổ cho học sinh dễ thấy!'
          : "Giáo viên chưa tải lên tài liệu tổng hợp công thức cho lớp học này."
      }</div>`;
      return;
    }

    listEl.innerHTML = items
      .map((it) => {
        const hasFile = Boolean(it.file && it.file.id);
        const icon = hasFile ? getFileIcon(it.file.name, it.file.mimeType) : "🔗";
        const displayName = it.title || it.file?.name || "Tài liệu công thức";
        const sizePart = hasFile && it.file.size ? ` (${formatFileSize(it.file.size)})` : "";
        return `
        <div class="formula-item-card">
          <button
            type="button"
            class="formula-item-main open-formula-item-btn"
            data-formula-id="${escapeHtml(it.id)}"
            data-file-id="${escapeHtml(it.file?.id || "")}"
            data-file-name="${escapeHtml(it.file?.name || displayName)}"
            data-url="${escapeHtml(it.url || "")}"
            title="Bấm để mở xem hoặc tải về"
          >
            <span class="formula-chapter-tag">${escapeHtml(it.chapter || "Tổng hợp")}</span>
            <div class="formula-item-name">
              <span>${icon}</span>
              <span>${escapeHtml(displayName)}${escapeHtml(sizePart)}</span>
            </div>
            ${it.note ? `<div class="formula-item-note">${escapeHtml(it.note)}</div>` : ""}
          </button>
          ${
            isTeacher
              ? `<button type="button" class="extra-fee-del delete-formula-item-btn" data-formula-id="${escapeHtml(
                  it.id
                )}" title="Xóa tài liệu công thức này">✕</button>`
              : ""
          }
        </div>
      `;
      })
      .join("");
  }

  function getHomeworkOverview() {
    const { lessons, submissions } = window.dataStore.state;
    const now = new Date();
    const overdue = [];
    const dueSoon = [];
    let submittedOnTime = 0;
    let submittedLate = 0;

    lessons.forEach((ls) => {
      if (!ls.homework?.text) return;
      const subs = submissions.filter((s) => s.lessonId === ls.id);
      if (subs.length > 0) {
        const hasAnyOnTime = subs.some((s) => !s.isLate);
        if (hasAnyOnTime) submittedOnTime++;
        else submittedLate++;
      } else if (ls.homework.dueDate) {
        const due = new Date(ls.homework.dueDate);
        if (due < now) {
          overdue.push(ls);
        } else if ((due - now) / (1000 * 60 * 60) <= 48) {
          dueSoon.push(ls);
        }
      }
    });

    overdue.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    dueSoon.sort((a, b) => (a.homework.dueDate || "").localeCompare(b.homework.dueDate || ""));
    return { overdue, dueSoon, submittedOnTime, submittedLate };
  }

  function renderHomeworkAlertBar() {
    const bar = $("homework-alert-bar");
    if (!bar) return;
    const { settings } = window.dataStore.state;
    const hwStats = getHomeworkOverview();
    const isParentOrTeacher = ui.role === "parent" || ui.role === "teacher";

    // Hiện thanh theo dõi khi là Phụ huynh, hoặc khi có bài quá hạn / sắp hết hạn
    if (!isParentOrTeacher && hwStats.overdue.length === 0 && hwStats.dueSoon.length === 0) {
      bar.classList.add("hidden");
      return;
    }

    bar.classList.remove("hidden", "has-danger", "has-warn");
    if (hwStats.overdue.length > 0) bar.classList.add("has-danger");
    else if (hwStats.dueSoon.length > 0) bar.classList.add("has-warn");

    const studentLabel = ui.role === "student" ? "Con" : settings.studentFullName || "Học sinh";
    let headline = `📋 Theo dõi bài tập của ${studentLabel}`;
    if (hwStats.overdue.length > 0) {
      headline = `⚠️ Cảnh báo: ${studentLabel} có ${hwStats.overdue.length} bài tập quá hạn chưa nộp`;
    } else if (hwStats.dueSoon.length > 0) {
      headline = `⏰ ${studentLabel} có ${hwStats.dueSoon.length} bài tập sắp đến hạn nộp`;
    } else {
      headline = `✅ ${studentLabel} không có bài tập quá hạn chưa nộp`;
    }

    const alertItems = [
      ...hwStats.overdue.map((ls) => ({ ls, overdue: true })),
      ...hwStats.dueSoon.map((ls) => ({ ls, overdue: false })),
    ];

    bar.innerHTML = `
      <div class="hw-alert-top">
        <div class="hw-alert-title">${escapeHtml(headline)}</div>
        <div class="hw-alert-stats">
          <span class="status-chip ontime">✅ Đúng hạn: ${hwStats.submittedOnTime}</span>
          ${
            hwStats.submittedLate > 0
              ? `<span class="status-chip pending-review">🕒 Nộp muộn: ${hwStats.submittedLate}</span>`
              : ""
          }
          ${
            hwStats.overdue.length > 0
              ? `<span class="status-chip late">⚠️ Chưa nộp quá hạn: ${hwStats.overdue.length}</span>`
              : ""
          }
          ${
            ui.role === "teacher" && alertItems.length > 0
              ? `<button type="button" class="btn btn-sm btn-outline quick-remind-bar-btn">🔔 Gửi nhắc Phụ huynh & HS</button>`
              : ""
          }
        </div>
      </div>
      ${
        alertItems.length > 0
          ? `<div class="hw-alert-chips">
              ${alertItems
                .slice(0, 5)
                .map(
                  ({ ls, overdue }) => `
                <button type="button" class="hw-jump-btn ${
                  overdue ? "is-overdue" : ""
                }" data-jump-lesson="${escapeHtml(ls.id)}">
                  ${overdue ? "🔴 Quá hạn" : "🟡 Sắp hạn"} · ${escapeHtml(formatShortDate(ls.date))} · ${escapeHtml(
                    ls.title
                  )}
                </button>`
                )
                .join("")}
            </div>`
          : ""
      }
    `;
  }

  function isLessonBillable(lesson) {
    if (!lesson) return false;
    if (typeof lesson.chargeFee === "boolean") return lesson.chargeFee;
    return lesson.type !== "extra" && Boolean(lesson.attended);
  }

  function getMonthlyExtras(monthKey) {
    const map = window.dataStore.state.settings.monthlyExtras || {};
    return Array.isArray(map[monthKey]) ? map[monthKey] : [];
  }

  function calculateMonthTuition(monthKey) {
    const { settings } = window.dataStore.state;
    const monthLessons = getLessonsInMonth(monthKey);
    const billableLessons = monthLessons.filter(isLessonBillable);
    const unitPrice = Number(settings.pricePerLesson) || 0;
    const baseFee = billableLessons.length * unitPrice;
    const extras = getMonthlyExtras(monthKey);
    const extraTotal = extras.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    return {
      monthLessons,
      billableLessons,
      unitPrice,
      baseFee,
      extras,
      extraTotal,
      totalFee: Math.max(0, baseFee + extraTotal),
    };
  }

  function renderSidebar(months, submissions) {
    const { settings } = window.dataStore.state;
    const monthList = $("month-list");
    monthList.innerHTML = months
      .map(
        (m) => `
      <button type="button" class="month-item ${m.key === ui.selectedMonth ? "active" : ""}" data-month="${escapeHtml(m.key)}">
        <span>${escapeHtml(formatMonthLabel(m.key))}</span>
        <span class="month-count">${m.count}</span>
      </button>
    `
      )
      .join("");

    const tuition = calculateMonthTuition(ui.selectedMonth);
    const monthLessons = tuition.monthLessons;
    const officialLessons = monthLessons.filter((l) => l.type !== "extra");
    const extraLessons = monthLessons.filter((l) => l.type === "extra");
    const billableLessons = tuition.billableLessons;

    // Điểm trung bình tháng (chỉ tính các buổi đã duyệt)
    const graded = monthLessons.filter(
      (l) => l.evaluation && l.evaluation.approved && l.evaluation.score !== "" && !Number.isNaN(Number(l.evaluation.score))
    );
    if (graded.length > 0) {
      const avg = graded.reduce((acc, l) => acc + Number(l.evaluation.score), 0) / graded.length;
      $("month-avg-score").textContent = `${avg.toFixed(1)} / 10`;
      $("month-eval-label").textContent = `Trung bình ${graded.length}/${monthLessons.length} buổi đã chấm`;
    } else {
      $("month-avg-score").textContent = "—";
      $("month-eval-label").textContent = "Chưa có dữ liệu đánh giá";
    }

    $("stat-total-lessons").textContent = String(monthLessons.length);
    $("stat-official-lessons").textContent = String(officialLessons.length);
    $("stat-extra-lessons").textContent = String(extraLessons.length);
    $("stat-billable-lessons").textContent = String(billableLessons.length);

    // Đếm số bài AI chấm xong chờ giáo viên duyệt
    const pendingAiCount = submissions.filter(
      (s) => s.aiStatus === "done" && s.reviewStatus === "pending"
    ).length;
    const pendingBox = $("pending-ai-box");
    if (ui.role === "teacher" && pendingAiCount > 0) {
      pendingBox.classList.remove("hidden");
      $("pending-ai-count").textContent = String(pendingAiCount);
    } else {
      pendingBox.classList.add("hidden");
    }

    // Đếm số bài quá hạn chưa nộp trên toàn sổ (hiện cho GV & Phụ huynh & HS)
    const hwOverview = getHomeworkOverview();
    const missingBox = $("missing-hw-sidebar-box");
    if (missingBox) {
      if (hwOverview.overdue.length > 0) {
        missingBox.classList.remove("hidden");
        $("missing-hw-count").textContent = String(hwOverview.overdue.length);
      } else {
        missingBox.classList.add("hidden");
      }
    }

    // Thẻ gợi ý cài App cho Phụ huynh (ẩn nếu đang mở bằng App standalone)
    const parentCard = $("parent-app-card");
    if (parentCard) {
      const showParentCard =
        ui.role === "parent" && !(window.pwaNotify && window.pwaNotify.isStandalone());
      parentCard.classList.toggle("hidden", !showParentCard);
    }

    // Học phí tháng (Tự tích buổi & tự thêm giá)
    $("tuition-amount").textContent = formatVnd(tuition.totalFee);
    const unitSummary = $("tuition-unit-summary");
    if (unitSummary) {
      unitSummary.textContent = `${billableLessons.length} buổi × ${formatVnd(tuition.unitPrice)}`;
    }
    const settledAt = settings.settledMonths?.[ui.selectedMonth];
    $("tuition-status").textContent = settledAt
      ? `Đã thông báo học phí (${formatShortDateTime(settledAt)})`
      : tuition.extraTotal !== 0
      ? `Gồm ${billableLessons.length} buổi + điều chỉnh ${formatVnd(tuition.extraTotal)}`
      : "Chưa chốt học phí";

    // Đồng bộ ô chỉnh đơn giá nhanh & danh sách tích buổi (chỉ khi là GV)
    const quickPriceInp = $("quick-price-input");
    if (quickPriceInp && document.activeElement !== quickPriceInp) {
      quickPriceInp.value = tuition.unitPrice || "";
    }
    document.querySelectorAll("#price-presets .price-chip").forEach((chip) => {
      chip.classList.toggle("active", Number(chip.dataset.price) === tuition.unitPrice);
    });

    const checklistEl = $("tuition-lesson-checklist");
    if (checklistEl) {
      if (monthLessons.length === 0) {
        checklistEl.innerHTML = `<div class="field-help">Chưa có buổi học nào trong tháng.</div>`;
      } else {
        checklistEl.innerHTML = monthLessons
          .map((ls) => {
            const checked = isLessonBillable(ls);
            return `
            <label class="tuition-check-item ${checked ? "checked" : ""}">
              <span class="tuition-check-left">
                <input type="checkbox" class="tuition-lesson-cb" data-lesson-id="${escapeHtml(
                  ls.id
                )}" ${checked ? "checked" : ""} />
                <span>
                  <div class="tuition-check-title">${escapeHtml(formatShortDate(ls.date))} · ${escapeHtml(
                    ls.title
                  )}</div>
                  <div class="tuition-check-sub">${
                    ls.type === "extra" ? "BT bổ trợ" : "Chính thức"
                  }${checked ? " · +" + formatVnd(tuition.unitPrice) : " · 0 đ"}</div>
                </span>
              </span>
            </label>
          `;
          })
          .join("");
      }
      const allChecked =
        monthLessons.length > 0 && monthLessons.every((ls) => isLessonBillable(ls));
      const toggleAllBtn = $("tuition-check-all-btn");
      if (toggleAllBtn) toggleAllBtn.textContent = allChecked ? "Bỏ tích hết" : "Tích hết";
    }

    const extrasEl = $("tuition-extras-list");
    if (extrasEl) {
      extrasEl.innerHTML = tuition.extras
        .map(
          (item) => `
        <div class="extra-fee-row">
          <span>${escapeHtml(item.label)}</span>
          <span style="display:flex; align-items:center; gap:4px; font-weight:700;">
            ${Number(item.amount) >= 0 ? "+" : ""}${formatVnd(item.amount)}
            <button type="button" class="extra-fee-del" data-extra-id="${escapeHtml(item.id)}" title="Xóa khoản này">✕</button>
          </span>
        </div>
      `
        )
        .join("");
    }
  }

  function renderBookSpread() {
    const lessons = getLessonsInMonth(ui.selectedMonth);
    const totalSpreads = Math.max(1, Math.ceil(lessons.length / 2));
    if (ui.spreadIndex >= totalSpreads) ui.spreadIndex = totalSpreads - 1;
    if (ui.spreadIndex < 0) ui.spreadIndex = 0;

    // Cập nhật 2 thanh điều hướng trên & dưới
    document.querySelectorAll(".prev-spread-btn").forEach((b) => {
      b.disabled = ui.spreadIndex <= 0;
    });
    document.querySelectorAll(".next-spread-btn").forEach((b) => {
      b.disabled = ui.spreadIndex >= totalSpreads - 1;
    });
    document.querySelectorAll(".spread-total-label").forEach((el) => {
      el.textContent = `/ ${lessons.length} buổi`;
    });

    const optionsHtml =
      lessons.length === 0
        ? `<option value="0">Chưa có buổi học</option>`
        : Array.from({ length: totalSpreads })
            .map((_, idx) => {
              const p1 = idx * 2 + 1;
              const p2 = Math.min(idx * 2 + 2, lessons.length);
              const firstDate = formatShortDate(lessons[idx * 2]?.date);
              const label =
                p1 === p2
                  ? `Trang ${p1} · ${firstDate}`
                  : `Trang ${p1}–${p2} · ${firstDate}`;
              return `<option value="${idx}" ${idx === ui.spreadIndex ? "selected" : ""}>${escapeHtml(
                label
              )}</option>`;
            })
            .join("");

    document.querySelectorAll(".spread-select").forEach((sel) => {
      sel.innerHTML = optionsHtml;
      sel.value = String(ui.spreadIndex);
    });

    const spreadEl = $("notebook-spread");
    const activeDecor = getActiveFestivalDecor();
    if (lessons.length === 0) {
      spreadEl.innerHTML = `
        <article class="book-page book-page-left book-page-empty">
          <div class="empty-page-decor-wrap">
            ${renderHangingOrnaments(activeDecor, false)}
            <div style="padding:18px 0;">
              <div class="empty-notebook-icon">${activeDecor ? activeDecor.meta.icon : "📓"}</div>
              <h3 class="serif-title">Tháng này chưa có buổi học nào</h3>
              <p>${
                ui.role === "teacher"
                  ? 'Bấm "+ Thêm buổi học" ở cột bên trái để bắt đầu ghi sổ.'
                  : "Giáo viên chưa cập nhật buổi học cho tháng này."
              }</p>
            </div>
            ${renderEmptyRuledLines(activeDecor)}
          </div>
        </article>
        <article class="book-page book-page-right book-page-empty">
          <div class="empty-page-decor-wrap">
            ${renderHangingOrnaments(activeDecor, false)}
            <p class="field-help">Các trang sổ sẽ tự động mở hai trang song song khi có buổi học.</p>
            ${renderEmptyRuledLines(activeDecor)}
          </div>
        </article>
      `;
      return;
    }

    const leftIdx = ui.spreadIndex * 2;
    const rightIdx = leftIdx + 1;
    const leftLesson = lessons[leftIdx];
    const rightLesson = lessons[rightIdx] || null;

    spreadEl.innerHTML =
      renderLessonPage(leftLesson, leftIdx + 1, lessons.length, "left") +
      (rightLesson
        ? renderLessonPage(rightLesson, rightIdx + 1, lessons.length, "right")
        : `<article class="book-page book-page-right book-page-empty">
             <div class="empty-page-decor-wrap">
               ${renderHangingOrnaments(activeDecor, false)}
               <div style="padding:14px 0;">
                 <div class="empty-notebook-icon">${activeDecor ? activeDecor.meta.icon : "✍️"}</div>
                 <p>Trang trống · Sẵn sàng cho buổi học tiếp theo</p>
                 ${
                   ui.role === "teacher"
                     ? `<button type="button" class="btn btn-outline btn-sm quick-add-lesson-btn">+ Thêm buổi học mới</button>`
                     : ""
                 }
               </div>
               ${renderEmptyRuledLines(activeDecor)}
             </div>
           </article>`);
  }

  function renderLessonPage(lesson, pageNum, totalPages, side) {
    const isTeacher = ui.role === "teacher";
    const decor = getActiveFestivalDecor();
    const isStudent = ui.role === "student";
    const submissions = getSubmissionsForLesson(lesson.id);
    const hasSubmission = submissions.length > 0;
    const hw = lesson.homework || {};
    const links = lesson.links || {};
    const evalData = lesson.evaluation || {};

    const dueIsOverdue = hw.dueDate && !hasSubmission && new Date(hw.dueDate) < new Date();
    const pendingThumbs = ui.pendingUploadImages[lesson.id] || [];
    const pendingDocs = ui.pendingUploadDocs[lesson.id] || [];
    const showSubmitBox = isStudent || (isTeacher && ui.teacherTestSubmitOpen[lesson.id]);

    // Badge loại buổi học
    const typeBadge =
      lesson.type === "extra"
        ? `<span class="type-badge extra">BT bổ trợ</span>`
        : `<span class="type-badge official">Chính thức</span>`;

    // Link tài liệu
    const makeResourceLink = (url, icon, label) => {
      if (url && url.trim()) {
        return `<a class="resource-pill" href="${escapeHtml(
          safeUrl(url)
        )}" target="_blank" rel="noopener noreferrer">${icon} ${label}</a>`;
      }
      return `<span class="resource-pill disabled">${icon} ${label} · chưa cập nhật</span>`;
    };

    // Tính toán & gom nhóm tiến độ nộp bài nhiều lần theo từng ngày
    const totalTasks = Number(hw.totalTasks) || 0;
    const chronologicalSubs = [...submissions].sort((a, b) => (a.attempt || 0) - (b.attempt || 0));
    const latestSub = chronologicalSubs[chronologicalSubs.length - 1] || null;
    const currentPercent = chronologicalSubs.reduce((maxP, s) => {
      if (typeof s.progressPercent === "number" && !Number.isNaN(s.progressPercent)) {
        return Math.max(maxP, Math.min(100, Math.round(s.progressPercent)));
      }
      if (totalTasks > 0 && typeof s.doneCount === "number") {
        return Math.max(maxP, Math.min(100, Math.round((s.doneCount / totalTasks) * 100)));
      }
      return maxP;
    }, 0);

    const progressTrackerHtml =
      chronologicalSubs.length > 0 || totalTasks > 0
        ? `<div class="progress-tracker-card">
            <div class="progress-tracker-head">
              <span>📈 Tiến độ làm bài qua từng ngày (${chronologicalSubs.length} lần nộp)</span>
              <span>${
                latestSub && totalTasks > 0 && typeof latestSub.doneCount === "number"
                  ? `${latestSub.doneCount}/${totalTasks} bài (${currentPercent}%)`
                  : `${currentPercent}%`
              }</span>
            </div>
            <div class="progress-bar-track">
              <div class="progress-bar-fill" style="width:${currentPercent}%"></div>
            </div>
            ${
              chronologicalSubs.length > 0
                ? `<div class="daily-steps-grid">
                    ${chronologicalSubs
                      .map((s) => {
                        const dayKey = s.progressDay || (s.submittedAt || "").slice(0, 10);
                        const pct =
                          typeof s.progressPercent === "number"
                            ? Math.round(s.progressPercent)
                            : totalTasks > 0 && typeof s.doneCount === "number"
                            ? Math.min(100, Math.round((s.doneCount / totalTasks) * 100))
                            : null;
                        const detail =
                          totalTasks > 0 && typeof s.doneCount === "number"
                            ? `${s.doneCount}/${totalTasks} (${pct}%)`
                            : pct !== null
                            ? `${pct}%`
                            : `Lần ${s.attempt}`;
                        return `
                        <span class="daily-step-pill ${s.isLate ? "is-late" : ""}">
                          📅 ${escapeHtml(formatShortDate(dayKey))} · Lần ${s.attempt}: <strong>${escapeHtml(detail)}</strong>
                        </span>`;
                      })
                      .join("")}
                  </div>`
                : `<div class="field-help">Chưa có lần nộp nào. Mỗi ngày học sinh nộp bài, tiến độ sẽ tự cập nhật tại đây.</div>`
            }
          </div>`
        : "";

    // Gom danh sách các lần nộp theo từng ngày (mới nhất lên trên)
    const subsByDay = new Map();
    submissions.forEach((sub) => {
      const dayKey = sub.progressDay || (sub.submittedAt || "").slice(0, 10) || "khac";
      if (!subsByDay.has(dayKey)) subsByDay.set(dayKey, []);
      subsByDay.get(dayKey).push(sub);
    });

    const submissionsHtml = Array.from(subsByDay.entries())
      .map(
        ([dayKey, list]) => `
        <div class="day-group-header">📅 Ngày ${escapeHtml(formatFullShortDate(dayKey))} (${list.length} lần nộp)</div>
        ${list.map((sub) => renderSubmissionCard(lesson, sub, chronologicalSubs)).join("")}
      `
      )
      .join("");

    // Render khu vực Chấm bài & Đánh giá
    const quality = computeQualityInfo(evalData);
    const latestAiSub = submissions.find((s) => s.aiStatus === "done" && s.aiResult);
    const hasPendingReview = submissions.some((s) => s.reviewStatus === "pending");

    let evalHtml = "";
    if (isTeacher) {
      const shareChecked = ui.shareAiDetailsChecked[lesson.id] ?? Boolean(evalData.sharedAiDetails);
      evalHtml = `
        <form class="eval-card eval-form" data-lesson-id="${escapeHtml(lesson.id)}">
          <div class="eval-grid-3">
            <div class="form-group" style="margin-bottom:0">
              <label>Điểm BTVN (/10)</label>
              <input type="number" step="0.25" min="0" max="10" name="score" value="${escapeHtml(
                evalData.score ?? ""
              )}" placeholder="VD: 8.5" />
            </div>
            <div class="form-group" style="margin-bottom:0">
              <label>Hoàn thành BTVN (VD: 9/10, 14/20...)</label>
              <input type="text" name="completion" value="${escapeHtml(
                evalData.completion ?? ""
              )}" placeholder="VD: 9/10" />
            </div>
            <div class="form-group" style="margin-bottom:0">
              <label>Thái độ trên lớp (%)</label>
              <input type="number" min="0" max="100" name="attitude" value="${escapeHtml(
                evalData.attitude ?? 100
              )}" />
            </div>
          </div>

          <div class="form-group" style="margin-bottom:8px">
            <label>Nhận xét</label>
            <textarea name="comment" rows="3" placeholder="Nhận xét cho học sinh...">${escapeHtml(
              evalData.comment || ""
            )}</textarea>
          </div>

          ${
            latestAiSub
              ? `<label class="checkbox-row" style="margin-bottom:10px; font-size:0.79rem;">
                  <input type="checkbox" class="share-ai-details-cb" data-lesson-id="${escapeHtml(
                    lesson.id
                  )}" ${shareChecked ? "checked" : ""} />
                  <span>Kèm phần chữa chi tiết từng câu (đã duyệt) cho Học sinh & Phụ huynh xem</span>
                </label>`
              : ""
          }

          <div class="eval-footer-row">
            <button type="submit" class="btn btn-primary">
              ${hasPendingReview ? "✅ Duyệt & Lưu đánh giá" : "Lưu đánh giá"}
            </button>
            ${
              evalData.approved && evalData.updatedAt
                ? `<span class="field-help">Đã công bố lúc ${escapeHtml(
                    formatShortDateTime(evalData.updatedAt)
                  )}</span>`
                : `<span class="field-help">Chưa công bố cho học sinh</span>`
            }
          </div>
        </form>
        <div class="quality-pill ${quality.cls}">${escapeHtml(quality.text)}</div>
      `;
    } else if (evalData.approved) {
      evalHtml = `
        <div class="eval-card">
          <div class="eval-readonly-grid">
            <div class="eval-stat-box">
              <div class="eval-stat-label">Điểm BTVN</div>
              <div class="eval-stat-val">${
                evalData.score !== "" && evalData.score !== undefined ? `${escapeHtml(evalData.score)} / 10` : "—"
              }</div>
            </div>
            <div class="eval-stat-box">
              <div class="eval-stat-label">Hoàn thành BTVN</div>
              <div class="eval-stat-val">${escapeHtml(evalData.completion || "—")}</div>
            </div>
            <div class="eval-stat-box">
              <div class="eval-stat-label">Thái độ trên lớp</div>
              <div class="eval-stat-val">${escapeHtml(evalData.attitude ?? 100)}%</div>
            </div>
          </div>
          ${
            evalData.comment
              ? `<div class="eval-comment-display">${escapeHtml(evalData.comment)}</div>`
              : ""
          }
          ${
            Array.isArray(evalData.sharedAiDetails) && evalData.sharedAiDetails.length > 0
              ? `<div class="approved-detail-box">
                  <div class="approved-detail-title">📝 Chữa bài chi tiết từng câu (Giáo viên đã duyệt)</div>
                  <div class="ai-items-list" style="margin-bottom:0">
                    ${evalData.sharedAiDetails.map((it) => renderAiItemRow(it)).join("")}
                  </div>
                </div>`
              : ""
          }
        </div>
        <div class="quality-pill ${quality.cls}">${escapeHtml(quality.text)}</div>
      `;
    } else {
      evalHtml = `
        <div class="hw-box hw-empty">
          ${
            hasSubmission
              ? "⏳ Bài làm đã nộp — đang chờ giáo viên kiểm tra và duyệt kết quả chính thức."
              : "Chưa có đánh giá cho buổi học này."
          }
        </div>
        <div class="quality-pill">Chất lượng buổi học: chưa đánh giá</div>
      `;
    }

    // Bình luận
    const comments = lesson.comments || [];
    const emptyInlineIcons = decor
      ? `<span class="empty-inline-ornament" aria-hidden="true">${decor.icons.slice(0, 3).join("")}</span>`
      : "";
    const commentsHtml =
      comments.length === 0
        ? `<div class="comment-empty">Chưa có bình luận nào.${emptyInlineIcons}</div>`
        : comments
            .map(
              (c) => `
          <div class="comment-item">
            <div class="comment-meta">
              <div>
                <span class="comment-author">${escapeHtml(c.author)}</span>
                <span class="comment-role-tag">${escapeHtml(ROLE_LABELS[c.role] || c.role)}</span>
              </div>
              <span class="comment-time">${escapeHtml(formatShortDateTime(c.createdAt))}</span>
            </div>
            <div class="comment-text">${escapeHtml(c.text)}</div>
          </div>
        `
            )
            .join("");

    return `
      <article class="book-page book-page-${side}" data-lesson-id="${escapeHtml(lesson.id)}">
        ${renderPageTopGarland(decor)}
        <div class="page-header">
          <div class="page-title-group">
            <h2 class="serif-title lesson-title">${escapeHtml(lesson.title)}</h2>
            ${typeBadge}
          </div>
          ${
            isTeacher
              ? `<div class="page-actions">
                  <button type="button" class="page-action-link ${
                    lesson.attended ? "attended" : ""
                  } toggle-attend-btn" data-lesson-id="${escapeHtml(lesson.id)}" title="Đánh dấu đã học để tính học phí">
                    ${lesson.attended ? "✓ Đã điểm danh" : "Điểm danh"}
                  </button>
                  <button type="button" class="page-action-link duplicate-lesson-btn" data-lesson-id="${escapeHtml(
                    lesson.id
                  )}">Tạo bản sao</button>
                  <button type="button" class="page-action-link edit-lesson-btn" data-lesson-id="${escapeHtml(
                    lesson.id
                  )}">Sửa</button>
                  <button type="button" class="page-action-link danger delete-lesson-btn" data-lesson-id="${escapeHtml(
                    lesson.id
                  )}">Xóa</button>
                </div>`
              : ""
          }
        </div>

        <div class="lesson-meta-line">
          <span>Buổi học ${escapeHtml(formatVietnameseDate(lesson.date))} · ${escapeHtml(
      lesson.time || ""
    )} · ${escapeHtml(lesson.mode || "Online")}</span>
          ${lesson.attended ? `<span class="attended-pill">✓ Đã hoàn thành</span>` : ""}
        </div>

        <div class="page-block">
          <div class="block-label"><span>${festivalLabelIcon(decor, 0)}Mục tiêu & nội dung học</span></div>
          <div class="lesson-content-text">${escapeHtml(lesson.content || "Chưa cập nhật nội dung.")}</div>
        </div>

        <div class="page-block">
          <div class="block-label"><span>${festivalLabelIcon(decor, 1)}Tài liệu & liên kết buổi học</span></div>
          <div class="pill-link-row">
            ${
              links.doc?.trim() || !(lesson.attachments?.docs?.length > 0)
                ? makeResourceLink(links.doc, "📄", "Tài liệu")
                : ""
            }
            ${makeResourceLink(links.classroom, "🔗", "Link lớp học")}
            ${makeResourceLink(links.video, "🎬", "Video buổi học")}
            ${
              isTeacher
                ? `<label class="quick-upload-pill" title="Tải thẳng PDF, Word, Ảnh lên mục Tài liệu (tối đa 10 MB)">
                    📎 + Tải tệp lên
                    <input type="file" class="direct-file-upload-input sr-file-input" data-lesson-id="${escapeHtml(
                      lesson.id
                    )}" data-bucket="docs" multiple />
                  </label>`
                : ""
            }
          </div>
          ${renderDirectFileChips(lesson.id, "docs", lesson.attachments?.docs, isTeacher)}
        </div>

        <div class="page-block">
          <div class="block-label"><span>${festivalLabelIcon(decor, 2)}Đề bài</span></div>
          <div class="pill-link-row">
            ${
              links.problem?.trim() || !(lesson.attachments?.problems?.length > 0)
                ? makeResourceLink(links.problem, "📌", "Link đề bài")
                : ""
            }
            ${
              isTeacher
                ? `<label class="quick-upload-pill" title="Tải thẳng PDF, Word, Ảnh lên mục Đề bài (tối đa 10 MB)">
                    📎 + Tải tệp đề lên
                    <input type="file" class="direct-file-upload-input sr-file-input" data-lesson-id="${escapeHtml(
                      lesson.id
                    )}" data-bucket="problems" multiple />
                  </label>`
                : ""
            }
            ${
              isTeacher && (hw.rubric || (hw.rubricImages || []).length > 0)
                ? `<span class="status-chip ai-grading" title="Chỉ giáo viên thấy">✨ Đã có đáp án chuẩn cho Gemini</span>`
                : ""
            }
          </div>
          ${renderDirectFileChips(lesson.id, "problems", lesson.attachments?.problems, isTeacher)}
        </div>

        ${renderFestivalDivider(decor, 0)}

        <div class="page-block">
          <div class="block-label">
            <span>${festivalLabelIcon(decor, 3)}Bài tập về nhà</span>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              ${
                isTeacher
                  ? `<label class="quick-upload-pill" title="Tải thẳng tệp đề BTVN (PDF, Word, Ảnh · tối đa 10 MB)">
                      📎 + Tải tệp BTVN
                      <input type="file" class="direct-file-upload-input sr-file-input" data-lesson-id="${escapeHtml(
                        lesson.id
                      )}" data-bucket="homeworks" multiple />
                    </label>
                    <button type="button" class="text-link-btn toggle-teacher-submit-btn" data-lesson-id="${escapeHtml(
                      lesson.id
                    )}">${
                      ui.teacherTestSubmitOpen[lesson.id] ? "Ẩn khung nộp thử" : "+ Nộp thử bài"
                    }</button>`
                  : ""
              }
            </div>
          </div>
          <div class="hw-box ${hw.text || (lesson.attachments?.homeworks?.length > 0) ? "" : "hw-empty"}">
            <div style="white-space:pre-line">${escapeHtml(
              hw.text || (lesson.attachments?.homeworks?.length > 0 ? "Xem tệp bài tập đính kèm bên dưới:" : "Chưa giao bài tập")
            )}</div>
            <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
              ${
                hw.dueDate
                  ? `<div class="hw-due-tag ${dueIsOverdue ? "overdue" : ""}">⏰ Hạn nộp: ${escapeHtml(
                      formatShortDateTime(hw.dueDate)
                    )}${dueIsOverdue ? " · Quá hạn" : ""}</div>`
                  : ""
              }
              ${
                totalTasks > 0
                  ? `<div class="hw-due-tag">🎯 Mục tiêu: ${totalTasks} bài / câu</div>`
                  : ""
              }
            </div>
            ${
              lesson.attachments?.homeworks?.length > 0
                ? `<div class="hw-files-bar">
                    <div class="hw-files-bar-label">📎 Tệp đề bài tập về nhà:</div>
                    ${renderDirectFileChips(lesson.id, "homeworks", lesson.attachments.homeworks, isTeacher)}
                  </div>`
                : ""
            }
          </div>

          ${progressTrackerHtml}

          ${
            showSubmitBox
              ? `<div class="submit-card" data-lesson-id="${escapeHtml(lesson.id)}">
                  <div class="submit-card-title">
                    <span>📤 ${
                      isTeacher
                        ? "Nộp bài thử nhiều lần (Chế độ test Gemini AI)"
                        : submissions.length > 0
                        ? `Nộp tiếp tiến độ hôm nay · Lần ${submissions.length + 1}`
                        : "Nộp bài tập về nhà · Lần 1"
                    }</span>
                    <span class="field-help">Có thể nộp nhiều lần qua từng ngày</span>
                  </div>
                  <div class="submit-progress-inputs">
                    <div>
                      <label>📅 Ngày nộp tiến độ</label>
                      <input type="date" class="hw-progress-day-input" data-lesson-id="${escapeHtml(
                        lesson.id
                      )}" value="${escapeHtml(new Date().toISOString().slice(0, 10))}" />
                    </div>
                    <div>
                      <label>${
                        totalTasks > 0
                          ? `📈 Đã làm xong mấy câu (trên ${totalTasks} câu)?`
                          : "📈 Mức độ hoàn thành tích lũy (%)"
                      }</label>
                      <input type="number" class="hw-progress-val-input" data-lesson-id="${escapeHtml(
                        lesson.id
                      )}" min="0" max="${totalTasks > 0 ? totalTasks : 100}" value="${escapeHtml(
                        totalTasks > 0
                          ? latestSub && typeof latestSub.doneCount === "number"
                            ? latestSub.doneCount
                            : ""
                          : currentPercent || ""
                      )}" placeholder="${totalTasks > 0 ? `VD: ${Math.min(totalTasks, (latestSub?.doneCount || 0) + 3)}/${totalTasks}` : "VD: 40, 75, 100"}" />
                    </div>
                  </div>
                  <div class="submit-upload-bar">
                    <label class="btn btn-sm btn-outline file-btn-label">
                      📷 Chọn / Chụp ảnh bài làm
                      <input type="file" class="hw-file-input" data-lesson-id="${escapeHtml(
                        lesson.id
                      )}" accept="image/*" multiple hidden />
                    </label>
                    <label class="btn btn-sm btn-outline file-btn-label">
                      📎 Đính kèm tệp (PDF/Word)
                      <input type="file" class="hw-submit-doc-input" data-lesson-id="${escapeHtml(
                        lesson.id
                      )}" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt" multiple hidden />
                    </label>
                  </div>
                  ${
                    pendingDocs.length > 0
                      ? `<div class="direct-files-strip" style="margin-bottom:8px;">
                          ${pendingDocs
                            .map(
                              (f, idx) => `
                            <span class="file-chip-wrap">
                              <span class="file-chip-btn" style="cursor:default;">
                                <span>${getFileIcon(f.name, f.type)}</span>
                                <span class="file-chip-name">${escapeHtml(f.name)}</span>
                                <span class="file-chip-size">(${escapeHtml(formatFileSize(f.size))})</span>
                              </span>
                              <button type="button" class="file-chip-del remove-pending-doc-btn" data-lesson-id="${escapeHtml(
                                lesson.id
                              )}" data-idx="${idx}" title="Bỏ tệp này">✕</button>
                            </span>`
                            )
                            .join("")}
                        </div>`
                      : ""
                  }
                  ${
                    pendingThumbs.length > 0
                      ? `<div class="thumb-strip">
                          ${pendingThumbs
                            .map(
                              (img, idx) => `
                            <div class="thumb-item">
                              <img src="${img.dataUrl}" alt="${escapeHtml(img.name)}" class="open-lightbox-img" data-caption="Ảnh chuẩn bị nộp #${
                                idx + 1
                              }" />
                              <button type="button" class="thumb-remove-btn remove-pending-img-btn" data-lesson-id="${escapeHtml(
                                lesson.id
                              )}" data-idx="${idx}" title="Xóa ảnh">✕</button>
                            </div>`
                            )
                            .join("")}
                        </div>`
                      : ""
                  }
                  <textarea class="hw-note-input" data-lesson-id="${escapeHtml(
                    lesson.id
                  )}" rows="2" placeholder="Hôm nay con làm thêm được những bài nào? Ghi chú hoặc gõ lời giải...">${escapeHtml(
                    ui.pendingNotes[lesson.id] || ""
                  )}</textarea>
                  <div style="margin-top:8px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
                    <span class="field-help">Mỗi lần nộp sẽ tự lưu lịch sử ngày & gửi cho giáo viên duyệt.</span>
                    <button type="button" class="btn btn-primary btn-sm submit-hw-btn" data-lesson-id="${escapeHtml(
                      lesson.id
                    )}">📤 Nộp bài · Lần ${submissions.length + 1}</button>
                  </div>
                </div>`
              : ""
          }

          ${
            submissions.length > 0
              ? `<div class="submissions-list">${submissionsHtml}</div>`
              : ""
          }
        </div>

        ${renderFestivalDivider(decor, 2)}

        <div class="page-block">
          <div class="block-label"><span>${festivalLabelIcon(decor, 4)}Chấm bài & đánh giá</span></div>
          ${evalHtml}
        </div>

        <div class="comments-section">
          <div class="block-label"><span>${festivalLabelIcon(decor, 5)}Bình luận</span></div>
          <div class="comments-list">${commentsHtml}</div>
          <form class="comment-form" data-lesson-id="${escapeHtml(lesson.id)}">
            <textarea name="text" placeholder="Viết bình luận..." required></textarea>
            <button type="submit" class="btn btn-dark">Gửi</button>
          </form>
        </div>

        ${renderHangingOrnaments(decor, true)}
        <div class="page-footer-num">— ${decor ? decor.meta.icon + " " : ""}Trang ${pageNum} / ${totalPages}${decor ? " " + decor.meta.icon : ""} —</div>
      </article>
    `;
  }

  function renderAiItemRow(it) {
    const icon = it.status === "correct" ? "✅" : it.status === "wrong" ? "❌" : "⚠️";
    const statusText = it.status === "correct" ? "Đúng" : it.status === "wrong" ? "Sai" : "Cần sửa";
    return `
      <div class="ai-item-row status-${escapeHtml(it.status || "partial")}">
        <div class="ai-item-top">
          <span>${icon} ${escapeHtml(it.question)}</span>
          <span style="font-size:0.73rem; opacity:0.85">${statusText}</span>
        </div>
        <div>${escapeHtml(it.feedback)}</div>
        ${
          it.correction
            ? `<div class="ai-item-correction">💡 Gợi ý sửa: ${escapeHtml(it.correction)}</div>`
            : ""
        }
      </div>
    `;
  }

  function renderSubmissionCard(lesson, sub, chronologicalSubs = []) {
    const isTeacher = ui.role === "teacher";
    const totalTasks = Number(lesson.homework?.totalTasks || sub.totalTasks) || 0;
    const subIndex = chronologicalSubs.findIndex((x) => x.id === sub.id);
    const prevSub = subIndex > 0 ? chronologicalSubs[subIndex - 1] : null;

    let progressBadge = "";
    if (totalTasks > 0 && typeof sub.doneCount === "number") {
      const pct = Math.min(100, Math.round((sub.doneCount / totalTasks) * 100));
      const delta =
        prevSub && typeof prevSub.doneCount === "number" ? sub.doneCount - prevSub.doneCount : null;
      const deltaText = delta !== null && delta > 0 ? ` · +${delta} bài` : "";
      progressBadge = `<span class="progress-delta-chip">📈 ${sub.doneCount}/${totalTasks} (${pct}%${deltaText})</span>`;
    } else if (typeof sub.progressPercent === "number") {
      const delta =
        prevSub && typeof prevSub.progressPercent === "number"
          ? Math.round(sub.progressPercent - prevSub.progressPercent)
          : null;
      const deltaText = delta !== null && delta > 0 ? ` · +${delta}%` : "";
      progressBadge = `<span class="progress-delta-chip">📈 Tiến độ: ${Math.round(
        sub.progressPercent
      )}%${deltaText}</span>`;
    }

    // Trạng thái duyệt hiển thị với người dùng
    let reviewChip = "";
    if (sub.reviewStatus === "approved") {
      reviewChip = `<span class="status-chip approved">✅ Giáo viên đã duyệt</span>`;
    } else if (isTeacher && sub.aiStatus === "grading") {
      reviewChip = `<span class="status-chip ai-grading">✨ Gemini đang chấm...</span>`;
    } else if (isTeacher && sub.aiStatus === "done" && sub.reviewStatus === "pending") {
      reviewChip = `<span class="status-chip ai-grading">✨ AI đã chấm nháp · Chờ GV duyệt</span>`;
    } else {
      reviewChip = `<span class="status-chip pending-review">⏳ Chờ giáo viên duyệt</span>`;
    }

    const imagesHtml =
      sub.images && sub.images.length > 0
        ? `<div class="thumb-strip">
            ${sub.images
              .map(
                (img, idx) => `
              <div class="thumb-item">
                <img src="${img.dataUrl}" alt="${escapeHtml(
                  img.name || "Bài làm"
                )}" class="open-lightbox-img" data-caption="Bài nộp Lần ${sub.attempt} · Ảnh ${idx + 1}" />
              </div>`
              )
              .join("")}
          </div>`
        : "";

    // KHUNG GEMINI AI CHỈ RENDER KHI VAI TRÒ LÀ GIÁO VIÊN (Đảm bảo cơ chế Chờ giáo viên duyệt)
    let teacherAiHtml = "";
    if (isTeacher) {
      if (sub.aiStatus === "grading") {
        teacherAiHtml = `
          <div class="ai-loading-box">
            <div class="spinner"></div>
            <span>Gemini AI đang đọc bài làm và tạo bản chấm nháp (học sinh chưa thấy)...</span>
          </div>
        `;
      } else if (sub.aiStatus === "error") {
        teacherAiHtml = `
          <div class="ai-draft-card">
            <div class="ai-draft-header">
              <span class="ai-badge-title">⚠️ Gemini chưa chấm được bài này</span>
            </div>
            <div class="ai-summary-text">${escapeHtml(
              sub.aiError || "Kiểm tra lại Gemini API Key trong Cài đặt lớp học."
            )}</div>
            <div class="ai-actions-row">
              <button type="button" class="btn btn-ai btn-sm regrade-ai-btn" data-lesson-id="${escapeHtml(
                lesson.id
              )}" data-sub-id="${escapeHtml(sub.id)}">🔄 Thử chấm lại</button>
              <button type="button" class="btn btn-outline btn-sm open-gemini-settings-btn">⚙️ Cài đặt Gemini</button>
            </div>
          </div>
        `;
      } else if (sub.aiStatus === "done" && sub.aiResult && sub.reviewStatus !== "dismissed") {
        const ai = sub.aiResult;
        teacherAiHtml = `
          <div class="ai-draft-card">
            <div class="ai-draft-header">
              <span class="ai-badge-title">
                ✨ Bản chấm nháp Gemini AI ${ai.isDemo ? "(Demo)" : ""} · Chỉ giáo viên thấy
              </span>
              <span class="field-help">${escapeHtml(ai.model || "")}</span>
            </div>

            <div class="ai-metrics-row">
              <div class="ai-metric-pill">Điểm gợi ý: <strong>${escapeHtml(ai.suggestedScore)}/10</strong></div>
              ${
                ai.completionRatio
                  ? `<div class="ai-metric-pill">Hoàn thành: <strong>${escapeHtml(
                      ai.completionRatio
                    )}</strong></div>`
                  : ""
              }
            </div>

            ${
              ai.handwritingNote
                ? `<div class="field-help" style="margin-bottom:6px">🔎 ${escapeHtml(
                    ai.handwritingNote
                  )}</div>`
                : ""
            }

            <div class="ai-summary-text">${escapeHtml(ai.summary)}</div>

            ${
              ai.items && ai.items.length > 0
                ? `<div class="ai-items-list">${ai.items.map((it) => renderAiItemRow(it)).join("")}</div>`
                : ""
            }

            <div class="ai-actions-row">
              <button type="button" class="btn btn-ai btn-sm apply-ai-btn" data-lesson-id="${escapeHtml(
                lesson.id
              )}" data-sub-id="${escapeHtml(sub.id)}">
                ✅ Áp dụng vào ô đánh giá
              </button>
              <button type="button" class="btn btn-outline btn-sm regrade-ai-btn" data-lesson-id="${escapeHtml(
                lesson.id
              )}" data-sub-id="${escapeHtml(sub.id)}">
                🔄 Chấm lại
              </button>
              ${
                sub.reviewStatus !== "approved"
                  ? `<button type="button" class="text-link-btn dismiss-ai-btn" data-sub-id="${escapeHtml(
                      sub.id
                    )}">Bỏ qua bản nháp</button>`
                  : ""
              }
            </div>
          </div>
        `;
      } else {
        teacherAiHtml = `
          <div style="margin-top:8px;">
            <button type="button" class="btn btn-outline btn-sm regrade-ai-btn" data-lesson-id="${escapeHtml(
              lesson.id
            )}" data-sub-id="${escapeHtml(sub.id)}">
              ✨ Chấm nháp bài này bằng Gemini AI
            </button>
          </div>
        `;
      }
    }

    return `
      <div class="submission-item" data-sub-id="${escapeHtml(sub.id)}">
        <div class="submission-head">
          <div>
            <span class="submission-title">Bài nộp Lần ${sub.attempt}</span>
            <span class="submission-time"> · ${escapeHtml(formatDateTime(sub.submittedAt))}</span>
          </div>
          <div style="display:flex; gap:5px; flex-wrap:wrap;">
            ${progressBadge}
            ${
              sub.isLate
                ? `<span class="status-chip late">Nộp muộn</span>`
                : `<span class="status-chip ontime">Đúng hạn</span>`
            }
            ${reviewChip}
          </div>
        </div>
        ${sub.note ? `<div class="submission-note">${escapeHtml(sub.note)}</div>` : ""}
        ${imagesHtml}
        ${sub.files && sub.files.length > 0 ? renderDirectFileChips(lesson.id, "subfiles", sub.files, false) : ""}
        ${teacherAiHtml}
      </div>
    `;
  }

  // ============ PANEL THÔNG BÁO (LỌC & PHÂN LOẠI GV / PHỤ HUYNH) ============
  function inferNotificationKind(n) {
    if (n.kind) return n.kind;
    const msg = (n.message || "").toLowerCase();
    if (msg.includes("nộp muộn")) return "late";
    if (msg.includes("nhắc hạn") || msg.includes("chưa nộp") || msg.includes("quá hạn")) return "overdue";
    if (msg.includes("đã nộp bài")) return "submitted";
    if (msg.includes("học phí")) return "tuition";
    return "graded";
  }

  function renderNotificationsDrawer() {
    const listEl = $("notif-list");
    const allNotifications = window.dataStore.state.notifications || [];

    // Cập nhật nút tab lọc
    document.querySelectorAll("#notif-filter-bar .notif-filter-chip").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.filter === ui.notifFilter);
    });

    const filtered = allNotifications.filter((n) => {
      const k = inferNotificationKind(n);
      if (ui.notifFilter === "all") return true;
      if (ui.notifFilter === "submit") return k === "submitted" || k === "late";
      if (ui.notifFilter === "alert") return k === "late" || k === "overdue";
      if (ui.notifFilter === "other") return k === "graded" || k === "tuition";
      return true;
    });

    if (filtered.length === 0) {
      listEl.innerHTML = `<div style="padding:28px; text-align:center; color:var(--text-muted); font-size:0.86rem;">Không có thông báo nào trong mục này.</div>`;
    } else {
      const kindBadges = {
        submitted: { text: "✅ Nộp bài", cls: "ontime" },
        late: { text: "⚠️ Nộp muộn", cls: "late" },
        overdue: { text: "⏰ Chưa nộp / Quá hạn", cls: "late" },
        graded: { text: "📝 Đánh giá", cls: "approved" },
        tuition: { text: "💰 Học phí", cls: "pending-review" },
      };

      const isTeacher = ui.role === "teacher";
      listEl.innerHTML = filtered
        .map((n) => {
          const k = inferNotificationKind(n);
          const kb = kindBadges[k] || kindBadges.graded;
          const recs = Array.isArray(n.recipients) ? n.recipients : ["teacher", "parent"];
          const recText =
            recs.includes("teacher") && recs.includes("parent")
              ? "Báo GV & Phụ huynh"
              : recs.includes("parent")
              ? "Báo Phụ huynh"
              : "Cả lớp";

          return `
        <div class="notif-row-wrap ${n.read ? "" : "unread"} kind-${escapeHtml(k)}">
          <button type="button" class="notif-item" data-notif-id="${escapeHtml(
            n.id
          )}" data-lesson-id="${escapeHtml(n.lessonId || "")}" data-month="${escapeHtml(n.monthKey || "")}">
            <div class="notif-meta-row">
              <span class="status-chip ${kb.cls}">${kb.text}</span>
              <span class="notif-recipient-tag">${escapeHtml(recText)}</span>
            </div>
            <div class="notif-msg">${escapeHtml(n.message)}</div>
            <div class="notif-time">${escapeHtml(formatDateTime(n.createdAt))}</div>
          </button>
          ${
            isTeacher
              ? `<button type="button" class="notif-delete-btn delete-single-notif-btn" data-notif-id="${escapeHtml(
                  n.id
                )}" title="Xóa thông báo này">🗑️</button>`
              : ""
          }
        </div>
      `;
        })
        .join("");
    }

    // Hiển thị rõ trạng thái đẩy thông báo khi TẮT WEB (Trạm Google Apps Script + ntfy / Telegram)
    const bgBanner = $("notif-bg-push-banner");
    if (bgBanner) {
      const alerts = window.dataStore.state.settings.alerts || {};
      const relay = (alerts.relayUrl || "").trim();
      const ntfy = (alerts.ntfyTopic || "").trim();
      const hasTg = Boolean((alerts.telegramBotToken || "").trim() && (alerts.telegramChatId || "").trim());
      if (relay && (ntfy || hasTg)) {
        const channels = [ntfy ? `App ntfy (${escapeHtml(ntfy)})` : "", hasTg ? "Telegram" : ""]
          .filter(Boolean)
          .join(" & ");
        bgBanner.className = "notif-bg-push-banner is-active";
        bgBanner.innerHTML = `✅ <strong>Báo thẳng điện thoại khi tắt web: ĐÃ BẬT</strong> (${channels}).`;
      } else if (!relay && (ntfy || hasTg)) {
        bgBanner.className = "notif-bg-push-banner is-warn";
        bgBanner.innerHTML =
          ui.role === "teacher"
            ? `⚠️ Bạn đã có mã kênh nhưng <strong>chưa gắn Link Trạm Google Apps Script</strong> nên điện thoại chưa nhận được khi tắt web — <button type="button" class="text-link-btn open-alerts-tab-btn" style="font-size:0.75rem; font-weight:700;">gắn link tại đây</button>.`
            : `⚠️ Giáo viên chưa gắn Link Trạm chuyển tiếp nên thông báo hiện chỉ hiện khi mở web.`;
      } else {
        bgBanner.className = "notif-bg-push-banner is-warn";
        bgBanner.innerHTML =
          ui.role === "teacher"
            ? `⚠️ Thông báo trình duyệt chỉ nổ khi đang mở web. Để điện thoại báo kể cả khi <strong>tắt web</strong>, hãy <button type="button" class="text-link-btn open-alerts-tab-btn" style="font-size:0.75rem; font-weight:700;">cài Trạm Apps Script & ntfy miễn phí tại đây</button>.`
            : `⚠️ Để điện thoại nhận thông báo ngay cả khi <strong>tắt web</strong>, hãy nhờ Giáo viên bật kênh <strong>ntfy</strong> và bấm nút <em>Cài App</em> bên dưới.`;
      }
    }

    // Cập nhật nút bật thông báo thiết bị
    const pushBtn = $("enable-push-btn");
    const pushNote = $("push-status-text");
    if (!("Notification" in window)) {
      pushBtn.disabled = true;
      pushNote.textContent = "Trình duyệt này không hỗ trợ thông báo hệ thống.";
      pushNote.classList.remove("hidden");
    } else if (Notification.permission === "granted") {
      pushBtn.textContent = "✅ Đã bật thông báo trên thiết bị này";
      pushNote.classList.add("hidden");
    } else if (Notification.permission === "denied") {
      pushBtn.textContent = "⚠️ Thông báo đang bị chặn trong trình duyệt";
      pushNote.textContent = "Hãy mở cài đặt trang web trên thanh địa chỉ để cho phép thông báo.";
      pushNote.classList.remove("hidden");
    } else {
      pushBtn.textContent = "📲 Bật thông báo trên thiết bị này";
      pushNote.classList.add("hidden");
    }
  }

  function openNotifDrawer() {
    $("notif-backdrop").classList.remove("hidden");
    $("notif-drawer").classList.remove("hidden");
  }

  function closeNotifDrawer() {
    $("notif-backdrop").classList.add("hidden");
    $("notif-drawer").classList.add("hidden");
  }

  // ============ XỬ LÝ NỘP BÀI & TỰ ĐỘNG CHẤM BẰNG GEMINI ============
  async function handleSubmitHomework(lessonId) {
    const lesson = window.dataStore.state.lessons.find((l) => l.id === lessonId);
    if (!lesson) return;

    const noteEl = document.querySelector(`.hw-note-input[data-lesson-id="${lessonId}"]`);
    const dayEl = document.querySelector(`.hw-progress-day-input[data-lesson-id="${lessonId}"]`);
    const progValEl = document.querySelector(`.hw-progress-val-input[data-lesson-id="${lessonId}"]`);
    const note = (noteEl?.value || "").trim();
    const images = ui.pendingUploadImages[lessonId] || [];
    const rawDocs = ui.pendingUploadDocs[lessonId] || [];

    if (images.length === 0 && rawDocs.length === 0 && !note) {
      showToast("Hãy chọn ảnh bài làm, đính kèm tệp (PDF/Word) hoặc nhập lời giải trước khi nộp.", "error");
      return;
    }

    // Tải các tệp PDF/Word học sinh đính kèm lên Cloud nếu có
    const uploadedSubFiles = [];
    if (rawDocs.length > 0) {
      showToast(`Đang tải ${rawDocs.length} tệp bài làm lên Cloud...`, "info");
      for (const f of rawDocs) {
        try {
          const meta = await window.dataStore.uploadDirectFile(f);
          uploadedSubFiles.push(meta);
        } catch (err) {
          showToast(err.message || `Không tải được tệp ${f.name}`, "error");
        }
      }
    }

    const existing = getSubmissionsForLesson(lessonId);
    const attempt = existing.length + 1;
    const now = new Date();
    const progressDay = dayEl?.value || now.toISOString().slice(0, 10);
    const totalTasks = Number(lesson.homework?.totalTasks) || 0;
    const rawProg = progValEl?.value !== "" && progValEl?.value !== undefined ? Number(progValEl.value) : null;

    let doneCount = null;
    let progressPercent = null;
    if (totalTasks > 0 && rawProg !== null && !Number.isNaN(rawProg)) {
      doneCount = Math.max(0, Math.min(totalTasks, Math.round(rawProg)));
      progressPercent = Math.round((doneCount / totalTasks) * 100);
    } else if (rawProg !== null && !Number.isNaN(rawProg)) {
      progressPercent = Math.max(0, Math.min(100, Math.round(rawProg)));
    }

    const isLate = Boolean(lesson.homework?.dueDate && now > new Date(lesson.homework.dueDate));
    const settings = window.dataStore.state.settings;
    const autoGrade = settings.gemini?.autoGrade !== false;

    const submission = {
      id: generateId("sub"),
      lessonId,
      attempt,
      studentName: settings.studentFullName || "Học sinh",
      submittedAt: now.toISOString(),
      progressDay,
      doneCount,
      totalTasks: totalTasks || null,
      progressPercent,
      isLate,
      note,
      images,
      files: uploadedSubFiles,
      aiStatus: autoGrade ? "grading" : "idle",
      reviewStatus: "pending",
      aiResult: null,
      aiError: "",
    };

    try {
      await window.dataStore.saveSubmission(submission);
    } catch (err) {
      showToast(err.message || "Lỗi khi lưu bài nộp.", "error");
      return;
    }

    // Dọn form nộp bài
    ui.pendingUploadImages[lessonId] = [];
    ui.pendingUploadDocs[lessonId] = [];
    ui.pendingNotes[lessonId] = "";
    if (noteEl) noteEl.value = "";
    ui.teacherTestSubmitOpen[lessonId] = false;

    // Tạo thông báo nộp bài / nộp muộn gửi cho Giáo viên & Phụ huynh
    const lateDetail = isLate ? formatLateDuration(lesson.homework?.dueDate, now) : "đúng hạn";
    const progressText =
      doneCount !== null && totalTasks > 0
        ? ` · Tiến độ: ${doneCount}/${totalTasks} (${progressPercent}%)`
        : progressPercent !== null
        ? ` · Tiến độ: ${progressPercent}%`
        : "";
    const notifMsg = isLate
      ? `⚠️ ${submission.studentName} đã nộp bài MUỘN Lần ${attempt} (${lateDetail}${progressText}) — buổi ${formatFullShortDate(
          lesson.date
        )} · ${lesson.title}`
      : `✅ ${submission.studentName} đã nộp bài Lần ${attempt}${progressText} — buổi ${formatFullShortDate(
          lesson.date
        )} · ${lesson.title} (đúng hạn)`;

    await window.dataStore.addNotification({
      id: generateId("ntf"),
      lessonId: lesson.id,
      monthKey: lesson.monthKey || lesson.date.slice(0, 7),
      kind: isLate ? "late" : "submitted",
      recipients: ["teacher", "parent"],
      message: notifMsg,
      createdAt: now.toISOString(),
      read: false,
    });

    // Đẩy thông báo tới App thiết bị & kênh ngoài (ntfy / Telegram) cho Giáo viên & Phụ huynh
    const alertsCfg = settings.alerts || {};
    const shouldPush = isLate
      ? alertsCfg.notifyOnLate !== false
      : alertsCfg.notifyOnSubmit !== false;
    if (shouldPush && window.pwaNotify) {
      window.pwaNotify.dispatchExternalAlert({
        alertsCfg,
        title: isLate
          ? `⚠️ ${submission.studentName} nộp bài MUỘN`
          : `✅ ${submission.studentName} đã nộp bài tập`,
        message: notifMsg,
        urgent: isLate,
        tag: `submit-${lesson.id}`,
      });
    } else {
      sendBrowserNotification("Sổ Lớp Học · Có bài nộp mới", notifMsg);
    }

    if (ui.role === "teacher") {
      showToast("Đã nộp bài thử! Đang tự động gửi sang Gemini chấm nháp...", "ai");
    } else {
      showToast("Đã nộp bài thành công! Bài làm đã được gửi để chờ giáo viên duyệt.", "success");
    }

    // Tự động kích hoạt Gemini AI chấm ngầm (kết quả chỉ Giáo viên thấy để duyệt)
    if (autoGrade) {
      triggerGeminiGrading(lesson, submission);
    }
  }

  async function triggerGeminiGrading(lesson, submission, extraInstruction = "") {
    const settings = window.dataStore.state.settings;
    const updated = { ...submission, aiStatus: "grading", aiError: "" };
    await window.dataStore.saveSubmission(updated);

    try {
      const result = await window.geminiGrader.gradeSubmission({
        lesson,
        submission: updated,
        settings,
        extraInstruction,
      });

      const latest =
        window.dataStore.state.submissions.find((s) => s.id === updated.id) || updated;
      const finished = {
        ...latest,
        aiStatus: "done",
        reviewStatus: latest.reviewStatus === "approved" ? "approved" : "pending",
        aiResult: result,
        aiError: "",
      };
      await window.dataStore.saveSubmission(finished);

      if (ui.role === "teacher") {
        showToast(
          `✨ Gemini đã chấm xong Lần ${finished.attempt} (${result.suggestedScore}/10) — mời giáo viên kiểm duyệt!`,
          "ai"
        );
      }
    } catch (err) {
      const failed = {
        ...updated,
        aiStatus: "error",
        aiError: err.message || "Không thể gọi Gemini API.",
      };
      await window.dataStore.saveSubmission(failed);
      if (ui.role === "teacher") {
        showToast("Lỗi chấm bài Gemini: " + failed.aiError, "error");
      }
    }
  }

  function applyAiDraftToForm(lessonId, subId) {
    const sub = window.dataStore.state.submissions.find((s) => s.id === subId);
    if (!sub || !sub.aiResult) return;
    const ai = sub.aiResult;

    const form = document.querySelector(`.eval-form[data-lesson-id="${lessonId}"]`);
    if (!form) return;

    const scoreInput = form.querySelector('input[name="score"]');
    const compInput = form.querySelector('input[name="completion"]');
    const commentInput = form.querySelector('textarea[name="comment"]');

    if (scoreInput) scoreInput.value = ai.suggestedScore;
    if (compInput && ai.completionRatio) compInput.value = ai.completionRatio;
    if (commentInput) commentInput.value = ai.summary || "";

    // Bật sẵn tùy chọn chia sẻ lời chữa chi tiết nếu có phân tích từng câu
    if (ai.items && ai.items.length > 0) {
      ui.shareAiDetailsChecked[lessonId] = true;
      const cb = form.querySelector(".share-ai-details-cb");
      if (cb) cb.checked = true;
    }

    form.scrollIntoView({ behavior: "smooth", block: "center" });
    commentInput?.focus();
    showToast(
      'Đã điền gợi ý từ Gemini vào ô đánh giá. Bạn hãy kiểm tra/sửa lại rồi bấm "Duyệt & Lưu đánh giá".',
      "ai"
    );
  }

  async function handleSaveEvaluation(form) {
    const lessonId = form.dataset.lessonId;
    const lesson = window.dataStore.state.lessons.find((l) => l.id === lessonId);
    if (!lesson) return;

    const scoreRaw = form.querySelector('input[name="score"]').value.trim();
    const completion = form.querySelector('input[name="completion"]').value.trim();
    const attitudeRaw = form.querySelector('input[name="attitude"]').value.trim();
    const comment = form.querySelector('textarea[name="comment"]').value.trim();
    const shareCb = form.querySelector(".share-ai-details-cb");

    const lessonSubs = getSubmissionsForLesson(lessonId);
    const latestAiSub = lessonSubs.find((s) => s.aiStatus === "done" && s.aiResult);

    const sharedAiDetails =
      shareCb && shareCb.checked && latestAiSub?.aiResult?.items?.length
        ? latestAiSub.aiResult.items
        : null;

    const updatedLesson = {
      ...lesson,
      evaluation: {
        approved: true,
        score: scoreRaw === "" ? "" : Number(scoreRaw),
        completion,
        attitude: attitudeRaw === "" ? 100 : Number(attitudeRaw),
        comment,
        sharedAiDetails,
        updatedAt: new Date().toISOString(),
      },
    };

    await window.dataStore.saveLesson(updatedLesson);

    // Chuyển tất cả bài nộp đang chờ duyệt của buổi này sang trạng thái ĐÃ DUYỆT
    const pendingSubs = lessonSubs.filter((s) => s.reviewStatus === "pending");
    for (const s of pendingSubs) {
      await window.dataStore.saveSubmission({ ...s, reviewStatus: "approved" });
    }

    // Thêm thông báo công bố kết quả cho Học sinh & Phụ huynh
    const scorePart = updatedLesson.evaluation.score !== "" ? ` · Điểm: ${updatedLesson.evaluation.score}/10` : "";
    const evalNotifMsg = `${
      window.dataStore.state.settings.displayNames.teacher || "Giáo viên"
    } đã chấm & duyệt buổi ${formatFullShortDate(lesson.date)} · ${lesson.title}${scorePart}`;
    await window.dataStore.addNotification({
      id: generateId("ntf"),
      lessonId: lesson.id,
      monthKey: lesson.monthKey || lesson.date.slice(0, 7),
      kind: "graded",
      recipients: ["parent", "student"],
      message: evalNotifMsg,
      createdAt: new Date().toISOString(),
      read: false,
    });

    if (window.pwaNotify) {
      window.pwaNotify.dispatchExternalAlert({
        alertsCfg: window.dataStore.state.settings.alerts,
        title: "📝 Giáo viên đã chấm & duyệt bài tập",
        message: evalNotifMsg,
        urgent: false,
        tag: `graded-${lesson.id}`,
      });
    }

    showToast("Đã duyệt và công bố đánh giá cho Học sinh & Phụ huynh!", "success");
  }

  // ============ MODAL THÊM / SỬA BUỔI HỌC ============
  function openLessonModal(lessonToEdit = null) {
    const isEdit = Boolean(lessonToEdit);
    $("lesson-modal-title").textContent = isEdit ? "Chỉnh sửa buổi học" : "Thêm buổi học mới";
    $("lesson-id").value = isEdit ? lessonToEdit.id : "";
    $("lesson-title").value = isEdit ? lessonToEdit.title : "";
    $("lesson-type").value = isEdit ? lessonToEdit.type || "official" : "official";

    // Mặc định ngày thuộc tháng đang chọn
    const defaultDate =
      isEdit && lessonToEdit.date
        ? lessonToEdit.date
        : ui.selectedMonth
        ? `${ui.selectedMonth}-${String(Math.min(28, new Date().getDate())).padStart(2, "0")}`
        : new Date().toISOString().slice(0, 10);
    $("lesson-date").value = defaultDate;
    $("lesson-time").value = isEdit ? lessonToEdit.time || "" : "19:30–21:30";
    $("lesson-mode").value = isEdit ? lessonToEdit.mode || "Online" : "Online";
    $("lesson-content").value = isEdit ? lessonToEdit.content || "" : "";

    $("lesson-doc-url").value = isEdit ? lessonToEdit.links?.doc || "" : "";
    $("lesson-class-url").value = isEdit ? lessonToEdit.links?.classroom || "" : "";
    $("lesson-video-url").value = isEdit ? lessonToEdit.links?.video || "" : "";
    $("lesson-problem-url").value = isEdit ? lessonToEdit.links?.problem || "" : "";

    $("lesson-hw-text").value = isEdit ? lessonToEdit.homework?.text || "" : "";
    $("lesson-hw-due").value = isEdit ? lessonToEdit.homework?.dueDate || "" : "";
    $("lesson-hw-total").value = isEdit && lessonToEdit.homework?.totalTasks ? lessonToEdit.homework.totalTasks : "";
    $("lesson-ai-rubric").value = isEdit ? lessonToEdit.homework?.rubric || "" : "";

    ui.modalRubricImages = isEdit ? [...(lessonToEdit.homework?.rubricImages || [])] : [];
    ui.modalDocFiles = isEdit ? [...(lessonToEdit.attachments?.docs || [])] : [];
    ui.modalProblemFiles = isEdit ? [...(lessonToEdit.attachments?.problems || [])] : [];
    ui.modalHwFiles = isEdit ? [...(lessonToEdit.attachments?.homeworks || [])] : [];
    ui.modalPendingDeleteFileIds = [];
    renderModalRubricThumbs();
    renderModalDirectFiles();

    $("lesson-modal").classList.remove("hidden");
  }

  function renderModalDirectFiles() {
    const renderList = (containerId, list, bucket) => {
      const el = $(containerId);
      if (!el) return;
      if (list.length === 0) {
        el.innerHTML = `<div class="field-help">Chưa tải tệp nào</div>`;
        return;
      }
      el.innerHTML = list
        .map(
          (f, idx) => `
        <div class="modal-file-row">
          <span class="modal-file-row-name">${getFileIcon(f.name, f.mimeType)} ${escapeHtml(
            f.name
          )} <span class="file-chip-size">(${escapeHtml(formatFileSize(f.size))})</span></span>
          <button type="button" class="extra-fee-del remove-modal-direct-file-btn" data-bucket="${bucket}" data-idx="${idx}" title="Xóa tệp">✕</button>
        </div>
      `
        )
        .join("");
    };
    renderList("modal-doc-files-list", ui.modalDocFiles, "docs");
    renderList("modal-problem-files-list", ui.modalProblemFiles, "problems");
    renderList("modal-hw-files-list", ui.modalHwFiles, "homeworks");
  }

  function renderModalRubricThumbs() {
    const countEl = $("rubric-images-count");
    const stripEl = $("rubric-images-preview");
    countEl.textContent =
      ui.modalRubricImages.length > 0
        ? `Đã đính kèm ${ui.modalRubricImages.length} ảnh đề/đáp án`
        : "Chưa có ảnh đáp án";

    stripEl.innerHTML = ui.modalRubricImages
      .map(
        (img, idx) => `
      <div class="thumb-item">
        <img src="${img.dataUrl}" alt="${escapeHtml(img.name)}" />
        <button type="button" class="thumb-remove-btn remove-rubric-img-btn" data-idx="${idx}">✕</button>
      </div>
    `
      )
      .join("");
  }

  // ============ MODAL CÀI ĐẶT LỚP HỌC ============
  function openSettingsModal(initialTab = "tab-general") {
    const { settings } = window.dataStore.state;
    $("set-student-short").value = settings.studentShortName || "";
    $("set-student-full").value = settings.studentFullName || "";
    $("set-subject").value = settings.subject || "";

    $("set-pw-teacher").value = settings.passwords?.teacher || "gv123";
    $("set-pw-parent").value = settings.passwords?.parent || "ph123";
    $("set-pw-student").value = settings.passwords?.student || "hs123";

    $("set-teacher-name").value = settings.displayNames?.teacher || "Giáo viên";
    $("set-parent-name").value = settings.displayNames?.parent || "Phụ huynh";
    $("set-price-per-lesson").value = settings.pricePerLesson ?? 0;

    // Tab App & Thông báo PH
    $("set-alert-submit").checked = settings.alerts?.notifyOnSubmit !== false;
    $("set-alert-late").checked = settings.alerts?.notifyOnLate !== false;
    $("set-alert-overdue").checked = settings.alerts?.notifyOnOverdue !== false;
    $("set-relay-url").value = settings.alerts?.relayUrl || "";
    $("set-ntfy-topic").value = settings.alerts?.ntfyTopic || "";
    $("set-tg-token").value = settings.alerts?.telegramBotToken || "";
    $("set-tg-chatid").value = settings.alerts?.telegramChatId || "";
    $("ntfy-test-result").textContent = "";
    $("tg-test-result").textContent = "";

    // Tab Gemini
    $("set-gemini-key").value = settings.gemini?.apiKey || "";
    const savedModel = settings.gemini?.model || "gemini-helium";
    const modelSel = $("set-gemini-model");
    if (modelSel && !Array.from(modelSel.options).some((o) => o.value === savedModel)) {
      const opt = document.createElement("option");
      opt.value = savedModel;
      opt.textContent = `${savedModel} (Đang lưu)`;
      modelSel.appendChild(opt);
    }
    if (modelSel) modelSel.value = savedModel;
    $("set-gemini-auto").checked = settings.gemini?.autoGrade !== false;
    $("set-gemini-prompt").value = settings.gemini?.customPrompt || "";
    $("set-gemini-demo-fallback").checked = settings.gemini?.demoFallback !== false;
    $("gemini-test-result").textContent = "";

    // Tab Cloud Firebase
    const savedCloud = window.dataStore.getSavedCloudConfig();
    $("set-class-id").value = savedCloud?.classId || window.dataStore.classId || "lop-my-toan-9";
    $("set-firebase-config").value = savedCloud?.config
      ? JSON.stringify(savedCloud.config, null, 2)
      : "";
    $("firebase-test-result").textContent = "";
    updateCloudStatusBanner();

    switchSettingsTab(initialTab);
    $("settings-modal").classList.remove("hidden");
  }

  function updateCloudStatusBanner() {
    const banner = $("cloud-status-banner");
    const disBtn = $("disconnect-firebase-btn");
    if (window.dataStore.mode === "cloud") {
      banner.innerHTML = `🟢 <strong>Đã kết nối Cloud Firebase</strong> (Mã lớp: <code>${escapeHtml(
        window.dataStore.classId
      )}</code>). Mọi thay đổi, bài nộp và điểm số đang đồng bộ thời gian thực!`;
      disBtn.classList.remove("hidden");
    } else {
      banner.innerHTML =
        "Hiện đang chạy ở <strong>Chế độ Cục bộ (Local)</strong>. Dán cấu hình Firebase bên dưới để đồng bộ thời gian thực giữa Giáo viên, Phụ huynh và Học sinh trên nhiều thiết bị (miễn phí với Firestore).";
      disBtn.classList.add("hidden");
    }
  }

  function switchSettingsTab(tabId) {
    document.querySelectorAll("#settings-modal .modal-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabId);
    });
    document.querySelectorAll("#settings-modal .tab-panel").forEach((panel) => {
      panel.classList.toggle("hidden", panel.id !== tabId);
      panel.classList.toggle("active", panel.id === tabId);
    });
  }

  // ============ NHẮC HẠN & TỰ ĐỘNG CẢNH BÁO BÀI CHƯA NỘP CHO PHỤ HUYNH ============
  async function autoCheckOverdueHomework() {
    const { settings } = window.dataStore.state;
    if (settings.alerts?.notifyOnOverdue === false) return;

    const hwOverview = getHomeworkOverview();
    if (hwOverview.overdue.length === 0) return;

    const todayKey = "soLopHoc_overdue_notified_" + new Date().toISOString().slice(0, 10);
    let alreadyNotified = [];
    try {
      alreadyNotified = JSON.parse(localStorage.getItem(todayKey) || "[]");
    } catch (_) {}

    const newlyOverdue = hwOverview.overdue.filter((ls) => !alreadyNotified.includes(ls.id));
    if (newlyOverdue.length === 0) return;

    const titles = newlyOverdue.map((l) => `${l.title} (${formatShortDate(l.date)})`).join(", ");
    const msg = `⚠️ Cảnh báo bài chưa nộp: ${
      settings.studentFullName || "Học sinh"
    } có ${newlyOverdue.length} bài tập đã quá hạn chưa nộp — ${titles}.`;

    await window.dataStore.addNotification({
      id: generateId("ntf"),
      lessonId: newlyOverdue[0].id,
      monthKey: newlyOverdue[0].monthKey || newlyOverdue[0].date.slice(0, 7),
      kind: "overdue",
      recipients: ["teacher", "parent", "student"],
      message: msg,
      createdAt: new Date().toISOString(),
      read: false,
    });

    if (window.pwaNotify) {
      window.pwaNotify.dispatchExternalAlert({
        alertsCfg: settings.alerts,
        title: `⚠️ ${settings.studentFullName || "Học sinh"} chưa nộp bài tập quá hạn`,
        message: msg,
        urgent: true,
        tag: "overdue-daily",
      });
    }

    try {
      localStorage.setItem(
        todayKey,
        JSON.stringify([...alreadyNotified, ...newlyOverdue.map((l) => l.id)])
      );
    } catch (_) {}
  }

  async function runDeadlineReminderNow() {
    const { lessons, submissions, settings } = window.dataStore.state;
    const now = new Date();
    const dueLessons = lessons.filter((ls) => {
      if (!ls.homework?.text || !ls.homework?.dueDate) return false;
      const hasSub = submissions.some((s) => s.lessonId === ls.id);
      if (hasSub) return false;
      const due = new Date(ls.homework.dueDate);
      const diffHours = (due - now) / (1000 * 60 * 60);
      return diffHours <= 48; // sắp đến hạn trong 48h hoặc đã quá hạn
    });

    if (dueLessons.length === 0) {
      showToast("Không có bài tập nào sắp đến hạn hoặc quá hạn chưa nộp!", "success");
      return;
    }

    const period = now.getHours() < 15 ? "đợt sáng" : "đợt tối";
    const titles = dueLessons.map((l) => l.title).join(", ");
    const msg = `⏰ Nhắc hạn nộp bài (${period}): ${
      settings.studentFullName || "Học sinh"
    } còn ${dueLessons.length} bài chưa nộp — ${titles}.`;

    await window.dataStore.addNotification({
      id: generateId("ntf"),
      lessonId: dueLessons[0].id,
      monthKey: dueLessons[0].monthKey || dueLessons[0].date.slice(0, 7),
      kind: "overdue",
      recipients: ["teacher", "parent", "student"],
      message: msg,
      createdAt: now.toISOString(),
      read: false,
    });

    if (window.pwaNotify) {
      await window.pwaNotify.dispatchExternalAlert({
        alertsCfg: settings.alerts,
        title: "⏰ Nhắc hạn bài tập chưa nộp",
        message: msg,
        urgent: true,
        tag: "deadline-reminder",
      });
    } else {
      sendBrowserNotification("Nhắc hạn nộp bài tập", msg);
    }

    showToast(`Đã gửi cảnh báo chưa nộp bài cho Phụ huynh & Học sinh (${dueLessons.length} bài)!`, "success");
  }

  function openInstallAppModal() {
    const canNative = window.pwaNotify && window.pwaNotify.canNativeInstall();
    const isStandalone = window.pwaNotify && window.pwaNotify.isStandalone();

    $("native-install-box").classList.toggle("hidden", !canNative || isStandalone);
    $("already-installed-box").classList.toggle("hidden", !isStandalone);

    const topic = (window.dataStore.state.settings.alerts?.ntfyTopic || "").trim();
    const topicBox = $("install-ntfy-topic-box");
    const statusEl = $("install-ntfy-status");
    if (topic) {
      topicBox.classList.remove("hidden");
      $("install-ntfy-topic-code").textContent = topic;
      statusEl.textContent = "Lớp học đã bật kênh nhận thông báo đẩy miễn phí qua ứng dụng ntfy:";
    } else {
      topicBox.classList.add("hidden");
      statusEl.innerHTML =
        "Giáo viên có thể bật 1 kênh <strong>ntfy</strong> miễn phí (trên App Store / CH Play) hoặc <strong>Telegram</strong> trong mục <em>Cài đặt lớp học → App & Thông báo PH</em> để phụ huynh nhận thông báo kể cả khi tắt App.";
    }

    $("install-app-modal").classList.remove("hidden");
  }

  // ============ LIGHTBOX XEM ẢNH ============
  function openLightbox(src, caption = "Ảnh bài làm", fileName = "anh-tai-lieu.jpg") {
    ui.lightboxRotation = 0;
    ui.lightboxZoomed = false;
    ui.lightboxFileName = fileName || "anh-tai-lieu.jpg";
    const img = $("lightbox-img");
    img.src = src;
    img.style.transform = "rotate(0deg)";
    img.classList.remove("zoomed");
    $("lightbox-caption").textContent = caption;
    $("lightbox-zoom-btn").textContent = "🔍 Phóng to";
    $("lightbox-modal").classList.remove("hidden");
  }

  // ============ GẮN SỰ KIỆN ============
  function bindEvents() {
    // 1. Màn hình đăng nhập
    document.querySelectorAll(".role-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.selectedLoginRole = btn.dataset.role;
        document.querySelectorAll(".role-btn").forEach((b) => b.classList.toggle("active", b === btn));
        $("login-error").classList.add("hidden");
      });
    });

    document.querySelectorAll(".quick-fill-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.selectedLoginRole = btn.dataset.role;
        document
          .querySelectorAll(".role-btn")
          .forEach((b) => b.classList.toggle("active", b.dataset.role === btn.dataset.role));
        $("login-password").value = btn.dataset.pw;
        $("login-error").classList.add("hidden");
      });
    });

    $("toggle-login-pw").addEventListener("click", () => {
      const inp = $("login-password");
      inp.type = inp.type === "password" ? "text" : "password";
    });

    $("login-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const entered = $("login-password").value.trim();
      const expected = window.dataStore.state.settings.passwords?.[ui.selectedLoginRole];
      if (entered === expected) {
        saveSession(ui.selectedLoginRole, $("remember-login").checked);
        $("login-error").classList.add("hidden");
        enterApp(ui.selectedLoginRole);
      } else {
        const errEl = $("login-error");
        errEl.textContent = "Mật khẩu chưa đúng cho vai trò đã chọn. Vui lòng thử lại.";
        errEl.classList.remove("hidden");
      }
    });

    $("logout-btn").addEventListener("click", logout);

    // 2. Theme Studio Popover (24 giao diện + 3 nhóm tab + hiệu ứng nền)
    const toggleThemePop = (e) => {
      e.stopPropagation();
      const pop = $("theme-popover");
      pop.classList.toggle("hidden");
      if (!pop.classList.contains("hidden")) {
        const cur = getActiveThemeConfig();
        const meta = window.getThemeMeta ? window.getThemeMeta(cur.preset) : null;
        if (meta) ui.themeGroup = meta.group;
        syncThemePopoverUI(cur);
      }
    };
    $("theme-toggle-btn").addEventListener("click", toggleThemePop);
    $("login-theme-btn").addEventListener("click", toggleThemePop);
    $("theme-close-btn").addEventListener("click", () => $("theme-popover").classList.add("hidden"));

    document.addEventListener("click", (e) => {
      const pop = $("theme-popover");
      if (
        !pop.classList.contains("hidden") &&
        !pop.contains(e.target) &&
        !$("theme-toggle-btn").contains(e.target) &&
        !$("login-theme-btn").contains(e.target)
      ) {
        pop.classList.add("hidden");
      }
    });

    $("theme-group-tabs").addEventListener("click", (e) => {
      const tab = e.target.closest(".theme-group-tab");
      if (!tab) return;
      ui.themeGroup = tab.dataset.group;
      syncThemePopoverUI(getActiveThemeConfig());
    });

    $("theme-preset-grid").addEventListener("click", (e) => {
      const btn = e.target.closest(".theme-swatch");
      if (!btn) return;
      const cur = getActiveThemeConfig();
      applyTheme({ ...cur, preset: btn.dataset.theme, customAccent: "" });
    });

    $("theme-fx-toggle").addEventListener("change", (e) => {
      const cur = getActiveThemeConfig();
      applyTheme({ ...cur, fxEnabled: e.target.checked });
    });

    $("custom-accent-input").addEventListener("input", (e) => {
      const cur = getActiveThemeConfig();
      applyTheme({ ...cur, customAccent: e.target.value });
    });

    $("reset-accent-btn").addEventListener("click", () => {
      const cur = getActiveThemeConfig();
      applyTheme({ ...cur, customAccent: "" });
    });

    $("paper-pattern-grid").addEventListener("click", (e) => {
      const btn = e.target.closest(".pattern-btn");
      if (!btn) return;
      const cur = getActiveThemeConfig();
      applyTheme({ ...cur, paper: btn.dataset.paper });
    });

    $("save-class-theme-btn").addEventListener("click", async () => {
      const cur = getActiveThemeConfig();
      const nextSettings = {
        ...window.dataStore.state.settings,
        theme: cur,
      };
      await window.dataStore.saveSettings(nextSettings);
      showToast("Đã đặt giao diện này làm mặc định cho cả lớp!", "success");
    });

    // 2B. Cài App PWA & Modal hướng dẫn Phụ huynh
    $("install-app-btn").addEventListener("click", openInstallAppModal);
    $("login-install-btn").addEventListener("click", openInstallAppModal);
    $("parent-install-cta-btn").addEventListener("click", openInstallAppModal);
    $("drawer-install-app-btn").addEventListener("click", () => {
      closeNotifDrawer();
      openInstallAppModal();
    });

    $("trigger-native-install-btn").addEventListener("click", async () => {
      if (!window.pwaNotify) return;
      const res = await window.pwaNotify.triggerNativeInstall();
      if (res.outcome === "accepted") {
        $("install-app-modal").classList.add("hidden");
        showToast("🎉 Đang cài đặt ứng dụng Sổ Lớp Học lên thiết bị!", "success");
      }
    });

    $("copy-ntfy-topic-btn").addEventListener("click", async () => {
      const topic = $("install-ntfy-topic-code").textContent.trim();
      if (!topic) return;
      try {
        await navigator.clipboard.writeText(topic);
        showToast("Đã sao chép tên kênh thông báo: " + topic, "success");
      } catch (_) {
        showToast("Tên kênh: " + topic, "info");
      }
    });

    $("open-alerts-settings-from-install").addEventListener("click", () => {
      $("install-app-modal").classList.add("hidden");
      openSettingsModal("tab-alerts");
    });

    // 2C. Thanh cảnh báo bài tập đầu sổ & sidebar
    $("homework-alert-bar").addEventListener("click", (e) => {
      const jumpBtn = e.target.closest(".hw-jump-btn");
      if (jumpBtn) {
        jumpToLesson(jumpBtn.dataset.jumpLesson);
        return;
      }
      if (e.target.closest(".quick-remind-bar-btn")) {
        runDeadlineReminderNow();
      }
    });

    $("missing-hw-sidebar-box").addEventListener("click", () => {
      const hwOverview = getHomeworkOverview();
      if (hwOverview.overdue.length > 0) {
        jumpToLesson(hwOverview.overdue[0].id);
      }
    });

    $("notif-filter-bar").addEventListener("click", (e) => {
      const btn = e.target.closest(".notif-filter-chip");
      if (!btn) return;
      ui.notifFilter = btn.dataset.filter;
      renderNotificationsDrawer();
    });

    // 3. Sidebar: Chọn tháng, thêm buổi, thông báo học phí, cài đặt
    $("month-list").addEventListener("click", (e) => {
      const btn = e.target.closest(".month-item");
      if (!btn) return;
      ui.selectedMonth = btn.dataset.month;
      ui.spreadIndex = 0;
      renderAll();
    });

    $("add-lesson-btn").addEventListener("click", () => openLessonModal(null));

    // Mở Modal Xác nhận chi tiết trước khi gửi Thông báo học phí tháng
    $("tuition-notify-btn").addEventListener("click", () => {
      const tuition = calculateMonthTuition(ui.selectedMonth);
      const label = formatMonthLabel(ui.selectedMonth);
      const { settings } = window.dataStore.state;

      const lessonsListHtml =
        tuition.billableLessons.length > 0
          ? `<ul class="tuition-confirm-list">
              ${tuition.billableLessons
                .map(
                  (ls) =>
                    `<li>${escapeHtml(formatFullShortDate(ls.date))} · ${escapeHtml(ls.title)}</li>`
                )
                .join("")}
            </ul>`
          : `<div class="field-help" style="margin-top:4px;">(Chưa tích buổi nào trong tháng này)</div>`;

      const extrasHtml =
        tuition.extras.length > 0
          ? `<div style="margin-top:8px;"><strong>Khoản cộng / giảm thêm:</strong>
              <ul class="tuition-confirm-list">
                ${tuition.extras
                  .map(
                    (ex) =>
                      `<li>${escapeHtml(ex.label)}: <strong>${
                        Number(ex.amount) >= 0 ? "+" : ""
                      }${formatVnd(ex.amount)}</strong></li>`
                  )
                  .join("")}
              </ul>
            </div>`
          : "";

      $("tuition-confirm-summary").innerHTML = `
        <div><strong>Học sinh:</strong> ${escapeHtml(settings.studentFullName || "Học sinh")} (${escapeHtml(
        settings.subject || ""
      )})</div>
        <div><strong>Kỳ học phí:</strong> ${escapeHtml(label)}</div>
        <div style="margin-top:6px;"><strong>Số buổi tính phí:</strong> ${
          tuition.billableLessons.length
        } buổi × ${formatVnd(tuition.unitPrice)} = <strong>${formatVnd(tuition.baseFee)}</strong></div>
        ${lessonsListHtml}
        ${extrasHtml}
        <div class="tuition-confirm-total">
          <span>Tổng học phí cần thanh toán:</span>
          <span>${formatVnd(tuition.totalFee)}</span>
        </div>
      `;
      $("tuition-confirm-note").value = "";
      $("tuition-confirm-modal").classList.remove("hidden");
    });

    $("tuition-confirm-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const sendBtn = $("tuition-confirm-send-btn");
      sendBtn.disabled = true;
      sendBtn.textContent = "⏳ Đang gửi...";
      try {
        const tuition = calculateMonthTuition(ui.selectedMonth);
        const label = formatMonthLabel(ui.selectedMonth);
        const customNote = $("tuition-confirm-note").value.trim();

        const nextSettings = {
          ...window.dataStore.state.settings,
          settledMonths: {
            ...(window.dataStore.state.settings.settledMonths || {}),
            [ui.selectedMonth]: new Date().toISOString(),
          },
        };
        await window.dataStore.saveSettings(nextSettings);

        const extraNote =
          tuition.extras.length > 0
            ? ` | Điều chỉnh: ${tuition.extras
                .map((ex) => `${ex.label} (${Number(ex.amount) >= 0 ? "+" : ""}${formatVnd(ex.amount)})`)
                .join(", ")}`
            : "";
        const msg = `📢 Thông báo học phí ${label}: ${tuition.billableLessons.length} buổi × ${formatVnd(
          tuition.unitPrice
        )}${extraNote} = ${formatVnd(tuition.totalFee)}.${customNote ? ` Ghi chú: ${customNote}` : ""}`;

        await window.dataStore.addNotification({
          id: generateId("ntf"),
          lessonId: "",
          monthKey: ui.selectedMonth,
          kind: "tuition",
          recipients: ["parent", "teacher"],
          message: msg,
          createdAt: new Date().toISOString(),
          read: false,
        });
        if (window.pwaNotify) {
          window.pwaNotify.dispatchExternalAlert({
            alertsCfg: window.dataStore.state.settings.alerts,
            title: `💰 Thông báo học phí ${label}`,
            message: msg,
            urgent: false,
            tag: `tuition-${ui.selectedMonth}`,
          });
        } else {
          sendBrowserNotification("Thông báo học phí tháng", msg);
        }
        $("tuition-confirm-modal").classList.add("hidden");
        showToast(`✅ Đã chốt & gửi thông báo học phí ${label}!`, "success");
      } catch (err) {
        showToast("Lỗi gửi thông báo học phí: " + (err.message || err), "error");
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = "✅ Xác nhận & Gửi thông báo";
      }
    });

    // 3B. Sửa nhanh Tên học sinh & Lớp môn (Toán 6-12...) ngay trên Header
    function openQuickClassModal() {
      const { settings } = window.dataStore.state;
      $("qc-student-short").value = settings.studentShortName || "";
      $("qc-student-full").value = settings.studentFullName || "";
      $("qc-subject").value = settings.subject || "";
      document.querySelectorAll("#subject-presets .subject-chip").forEach((chip) => {
        chip.classList.toggle(
          "active",
          chip.dataset.subject.toLowerCase() === (settings.subject || "").trim().toLowerCase()
        );
      });
      $("quick-class-modal").classList.remove("hidden");
    }

    $("quick-edit-class-btn").addEventListener("click", openQuickClassModal);

    $("subject-presets").addEventListener("click", (e) => {
      const chip = e.target.closest(".subject-chip");
      if (!chip) return;
      $("qc-subject").value = chip.dataset.subject;
      document.querySelectorAll("#subject-presets .subject-chip").forEach((c) => {
        c.classList.toggle("active", c === chip);
      });
    });

    $("quick-class-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const shortName = $("qc-student-short").value.trim() || "My";
      const fullName = $("qc-student-full").value.trim() || shortName;
      const subject = $("qc-subject").value.trim() || "Toán 9";
      await window.dataStore.saveSettings({
        ...window.dataStore.state.settings,
        studentShortName: shortName,
        studentFullName: fullName,
        subject,
      });
      $("quick-class-modal").classList.add("hidden");
      showToast(`Đã cập nhật: Sổ Lớp Học · ${shortName} (${subject})`, "success");
    });

    // 3C. Học phí tự tích buổi & tự thêm giá ngay trên Sidebar
    let priceSaveTimer = null;
    $("quick-price-input").addEventListener("input", (e) => {
      const val = Math.max(0, Number(e.target.value) || 0);
      clearTimeout(priceSaveTimer);
      priceSaveTimer = setTimeout(async () => {
        await window.dataStore.saveSettings({
          ...window.dataStore.state.settings,
          pricePerLesson: val,
        });
      }, 320);
    });

    $("price-presets").addEventListener("click", async (e) => {
      const chip = e.target.closest(".price-chip");
      if (!chip) return;
      const val = Number(chip.dataset.price) || 0;
      $("quick-price-input").value = val;
      await window.dataStore.saveSettings({
        ...window.dataStore.state.settings,
        pricePerLesson: val,
      });
      showToast(`Đã đặt giá 1 buổi: ${formatVnd(val)}`, "success");
    });

    $("tuition-lesson-checklist").addEventListener("change", async (e) => {
      const cb = e.target.closest(".tuition-lesson-cb");
      if (!cb) return;
      const ls = window.dataStore.state.lessons.find((l) => l.id === cb.dataset.lessonId);
      if (!ls) return;
      const checked = cb.checked;
      await window.dataStore.saveLesson({
        ...ls,
        attended: checked ? true : ls.type !== "extra" ? false : ls.attended,
        chargeFee: checked,
      });
    });

    $("tuition-check-all-btn").addEventListener("click", async () => {
      const monthLessons = getLessonsInMonth(ui.selectedMonth);
      if (monthLessons.length === 0) return;
      const allChecked = monthLessons.every((ls) => isLessonBillable(ls));
      const targetState = !allChecked;
      for (const ls of monthLessons) {
        await window.dataStore.saveLesson({
          ...ls,
          attended: targetState ? true : ls.type !== "extra" ? false : ls.attended,
          chargeFee: targetState,
        });
      }
      showToast(targetState ? "Đã tích tính phí tất cả buổi trong tháng!" : "Đã bỏ tích tất cả buổi trong tháng.");
    });

    $("add-extra-fee-btn").addEventListener("click", async () => {
      const label = $("extra-fee-label").value.trim();
      const amount = Number($("extra-fee-amount").value);
      if (!label || Number.isNaN(amount) || amount === 0) {
        showToast("Hãy nhập tên khoản (VD: Tài liệu) và số tiền khác 0.", "error");
        return;
      }
      const prevMap = window.dataStore.state.settings.monthlyExtras || {};
      const list = Array.isArray(prevMap[ui.selectedMonth]) ? [...prevMap[ui.selectedMonth]] : [];
      list.push({ id: generateId("ex"), label, amount });
      await window.dataStore.saveSettings({
        ...window.dataStore.state.settings,
        monthlyExtras: { ...prevMap, [ui.selectedMonth]: list },
      });
      $("extra-fee-label").value = "";
      $("extra-fee-amount").value = "";
      showToast(`Đã thêm khoản "${label}" (${formatVnd(amount)}) vào học phí tháng!`, "success");
    });

    $("tuition-extras-list").addEventListener("click", async (e) => {
      const del = e.target.closest(".extra-fee-del");
      if (!del) return;
      const prevMap = window.dataStore.state.settings.monthlyExtras || {};
      const list = (prevMap[ui.selectedMonth] || []).filter((x) => x.id !== del.dataset.extraId);
      await window.dataStore.saveSettings({
        ...window.dataStore.state.settings,
        monthlyExtras: { ...prevMap, [ui.selectedMonth]: list },
      });
    });

    $("settings-open-btn").addEventListener("click", () => openSettingsModal("tab-general"));

    $("pending-ai-box").addEventListener("click", () => {
      const pendingSub = window.dataStore.state.submissions.find(
        (s) => s.aiStatus === "done" && s.reviewStatus === "pending"
      );
      if (!pendingSub) return;
      const ls = window.dataStore.state.lessons.find((l) => l.id === pendingSub.lessonId);
      if (!ls) return;
      ui.selectedMonth = ls.monthKey || ls.date.slice(0, 7);
      const monthLessons = getLessonsInMonth(ui.selectedMonth);
      const idx = monthLessons.findIndex((l) => l.id === ls.id);
      if (idx >= 0) ui.spreadIndex = Math.floor(idx / 2);
      renderAll();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    // 4. Điều hướng lật trang cuốn sổ
    document.querySelectorAll(".prev-spread-btn").forEach((b) => {
      b.addEventListener("click", () => {
        if (ui.spreadIndex > 0) {
          ui.spreadIndex--;
          renderBookSpread();
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
    });

    document.querySelectorAll(".next-spread-btn").forEach((b) => {
      b.addEventListener("click", () => {
        ui.spreadIndex++;
        renderBookSpread();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    document.querySelectorAll(".spread-select").forEach((sel) => {
      sel.addEventListener("change", (e) => {
        ui.spreadIndex = Number(e.target.value) || 0;
        renderBookSpread();
      });
    });

    // 5. Event delegation trên toàn bộ cuốn sổ (#notebook-spread)
    const spreadEl = $("notebook-spread");

    spreadEl.addEventListener("click", async (e) => {
      // Nút thêm buổi học ở trang trống
      if (e.target.closest(".quick-add-lesson-btn")) {
        openLessonModal(null);
        return;
      }

      // Xem ảnh phóng to Lightbox
      const lbImg = e.target.closest(".open-lightbox-img");
      if (lbImg) {
        openLightbox(lbImg.src, lbImg.dataset.caption || "Ảnh bài làm");
        return;
      }

      // Xóa ảnh chuẩn bị nộp
      const rmBtn = e.target.closest(".remove-pending-img-btn");
      if (rmBtn) {
        const lid = rmBtn.dataset.lessonId;
        const idx = Number(rmBtn.dataset.idx);
        if (ui.pendingUploadImages[lid]) {
          ui.pendingUploadImages[lid].splice(idx, 1);
          renderBookSpread();
        }
        return;
      }

      // Xóa tệp PDF/Word chuẩn bị nộp của học sinh
      const rmDocBtn = e.target.closest(".remove-pending-doc-btn");
      if (rmDocBtn) {
        const lid = rmDocBtn.dataset.lessonId;
        const idx = Number(rmDocBtn.dataset.idx);
        if (ui.pendingUploadDocs[lid]) {
          ui.pendingUploadDocs[lid].splice(idx, 1);
          renderBookSpread();
        }
        return;
      }

      // Điểm danh
      const attendBtn = e.target.closest(".toggle-attend-btn");
      if (attendBtn) {
        const ls = window.dataStore.state.lessons.find((l) => l.id === attendBtn.dataset.lessonId);
        if (ls) {
          const nextAttended = !ls.attended;
          await window.dataStore.saveLesson({
            ...ls,
            attended: nextAttended,
            chargeFee: ls.type === "extra" ? Boolean(ls.chargeFee) : nextAttended,
          });
          showToast(ls.attended ? "Đã bỏ đánh dấu điểm danh." : "Đã điểm danh hoàn thành buổi học!", "success");
        }
        return;
      }

      // Tạo bản sao buổi học
      const dupBtn = e.target.closest(".duplicate-lesson-btn");
      if (dupBtn) {
        const ls = window.dataStore.state.lessons.find((l) => l.id === dupBtn.dataset.lessonId);
        if (ls) {
          const copy = {
            ...JSON.parse(JSON.stringify(ls)),
            id: generateId("ls"),
            title: ls.title + " (Bản sao)",
            attended: false,
            evaluation: {
              approved: false,
              score: "",
              completion: "",
              attitude: 100,
              comment: "",
              sharedAiDetails: null,
              updatedAt: null,
            },
            comments: [],
          };
          await window.dataStore.saveLesson(copy);
          showToast("Đã tạo bản sao buổi học!", "success");
        }
        return;
      }

      // Sửa buổi học
      const editBtn = e.target.closest(".edit-lesson-btn");
      if (editBtn) {
        const ls = window.dataStore.state.lessons.find((l) => l.id === editBtn.dataset.lessonId);
        if (ls) openLessonModal(ls);
        return;
      }

      // Xóa buổi học
      const delBtn = e.target.closest(".delete-lesson-btn");
      if (delBtn) {
        const ls = window.dataStore.state.lessons.find((l) => l.id === delBtn.dataset.lessonId);
        if (ls && confirm(`Bạn có chắc muốn xóa buổi "${ls.title}" cùng các bài nộp liên quan?`)) {
          await window.dataStore.deleteLesson(ls.id);
          showToast("Đã xóa buổi học.", "info");
        }
        return;
      }

      // GV bật/tắt khung nộp thử
      const toggleTestBtn = e.target.closest(".toggle-teacher-submit-btn");
      if (toggleTestBtn) {
        const lid = toggleTestBtn.dataset.lessonId;
        ui.teacherTestSubmitOpen[lid] = !ui.teacherTestSubmitOpen[lid];
        renderBookSpread();
        return;
      }

      // Nút Nộp bài tập
      const submitHwBtn = e.target.closest(".submit-hw-btn");
      if (submitHwBtn) {
        handleSubmitHomework(submitHwBtn.dataset.lessonId);
        return;
      }

      // GV: Áp dụng bản nháp Gemini vào form đánh giá
      const applyAiBtn = e.target.closest(".apply-ai-btn");
      if (applyAiBtn) {
        applyAiDraftToForm(applyAiBtn.dataset.lessonId, applyAiBtn.dataset.subId);
        return;
      }

      // GV: Chấm lại bằng Gemini
      const regradeBtn = e.target.closest(".regrade-ai-btn");
      if (regradeBtn) {
        const ls = window.dataStore.state.lessons.find((l) => l.id === regradeBtn.dataset.lessonId);
        const sub = window.dataStore.state.submissions.find((s) => s.id === regradeBtn.dataset.subId);
        if (ls && sub) {
          const extra = prompt(
            "Nhập lưu ý thêm cho Gemini (có thể để trống rồi bấm OK để chấm lại ngay):",
            ""
          );
          if (extra !== null) {
            triggerGeminiGrading(ls, sub, extra.trim());
          }
        }
        return;
      }

      // GV: Bỏ qua bản nháp AI
      const dismissBtn = e.target.closest(".dismiss-ai-btn");
      if (dismissBtn) {
        const sub = window.dataStore.state.submissions.find((s) => s.id === dismissBtn.dataset.subId);
        if (sub) {
          await window.dataStore.saveSubmission({ ...sub, reviewStatus: "dismissed" });
          showToast("Đã ẩn bản chấm nháp của AI.");
        }
        return;
      }

      // Mở tệp Tài liệu / Đề bài đã tải trực tiếp
      const openFileBtn = e.target.closest(".open-direct-file-btn");
      if (openFileBtn) {
        openDirectFile(openFileBtn.dataset.fileId, openFileBtn.dataset.fileName);
        return;
      }

      // GV xóa tệp Tài liệu / Đề bài trực tiếp trên trang sổ
      const delFileBtn = e.target.closest(".delete-direct-file-btn");
      if (delFileBtn) {
        const lid = delFileBtn.dataset.lessonId;
        const bucket = delFileBtn.dataset.bucket;
        const fid = delFileBtn.dataset.fileId;
        const ls = window.dataStore.state.lessons.find((l) => l.id === lid);
        if (ls && confirm("Bạn có chắc muốn xóa tệp này khỏi buổi học?")) {
          const prevAtt = ls.attachments || { docs: [], problems: [] };
          const nextBucketList = (prevAtt[bucket] || []).filter((f) => f.id !== fid);
          await window.dataStore.saveLesson({
            ...ls,
            attachments: { ...prevAtt, [bucket]: nextBucketList },
          });
          await window.dataStore.deleteUploadedFile(fid).catch(() => {});
          showToast("Đã xóa tệp đính kèm.");
        }
        return;
      }

      // Mở nhanh tab Cài đặt Gemini
      if (e.target.closest(".open-gemini-settings-btn")) {
        openSettingsModal("tab-gemini");
        return;
      }
    });

    // Giữ lại ghi chú học sinh đang gõ khi thêm/xóa ảnh
    spreadEl.addEventListener("input", (e) => {
      const noteInp = e.target.closest(".hw-note-input");
      if (noteInp) {
        ui.pendingNotes[noteInp.dataset.lessonId] = noteInp.value;
      }
    });

    // Chọn ảnh nộp bài hoặc tải thẳng tệp Tài liệu / Đề bài ngay trên trang buổi học
    spreadEl.addEventListener("change", async (e) => {
      const directInp = e.target.closest(".direct-file-upload-input");
      if (directInp) {
        const lid = directInp.dataset.lessonId;
        const bucket = directInp.dataset.bucket; // "docs" | "problems"
        const files = Array.from(directInp.files || []);
        directInp.value = "";
        if (!files.length) return;
        const ls = window.dataStore.state.lessons.find((l) => l.id === lid);
        if (!ls) return;

        showToast(`Đang tải ${files.length} tệp lên Cloud...`, "info");
        const uploaded = [];
        for (const f of files) {
          try {
            const meta = await window.dataStore.uploadDirectFile(f);
            uploaded.push(meta);
          } catch (err) {
            showToast(err.message || `Lỗi tải tệp ${f.name}`, "error");
          }
        }
        if (uploaded.length > 0) {
          const prevAtt = ls.attachments || { docs: [], problems: [] };
          const nextList = [...(prevAtt[bucket] || []), ...uploaded];
          await window.dataStore.saveLesson({
            ...ls,
            attachments: { ...prevAtt, [bucket]: nextList },
          });
          showToast(`✅ Đã tải thành công ${uploaded.length} tệp lên buổi học!`, "success");
        }
        return;
      }

      const subDocInp = e.target.closest(".hw-submit-doc-input");
      if (subDocInp) {
        const lid = subDocInp.dataset.lessonId;
        const files = Array.from(subDocInp.files || []);
        subDocInp.value = "";
        if (!files.length) return;
        if (!ui.pendingUploadDocs[lid]) ui.pendingUploadDocs[lid] = [];
        for (const f of files) {
          if (f.size > 8 * 1024 * 1024) {
            showToast(`Tệp "${f.name}" lớn hơn 8 MB, vui lòng nén nhẹ lại.`, "error");
            continue;
          }
          if (ui.pendingUploadDocs[lid].length < 4) {
            ui.pendingUploadDocs[lid].push(f);
          }
        }
        renderBookSpread();
        return;
      }

      const fileInp = e.target.closest(".hw-file-input");
      if (fileInp) {
        const lid = fileInp.dataset.lessonId;
        const files = Array.from(fileInp.files || []);
        if (!files.length) return;
        if (!ui.pendingUploadImages[lid]) ui.pendingUploadImages[lid] = [];
        const remaining = Math.max(0, 6 - ui.pendingUploadImages[lid].length);
        const toProcess = files.slice(0, remaining);
        if (files.length > remaining) {
          showToast("Mỗi lần nộp tối đa 6 ảnh để tối ưu dung lượng Cloud.", "info");
        }
        for (const f of toProcess) {
          try {
            const compressed = await window.compressImageFile(f);
            ui.pendingUploadImages[lid].push(compressed);
          } catch (err) {
            showToast("Không đọc được ảnh: " + f.name, "error");
          }
        }
        fileInp.value = "";
        renderBookSpread();
        return;
      }

      const shareCb = e.target.closest(".share-ai-details-cb");
      if (shareCb) {
        ui.shareAiDetailsChecked[shareCb.dataset.lessonId] = shareCb.checked;
      }
    });

    // Submit form Đánh giá & Bình luận
    spreadEl.addEventListener("submit", async (e) => {
      const evalForm = e.target.closest(".eval-form");
      if (evalForm) {
        e.preventDefault();
        await handleSaveEvaluation(evalForm);
        return;
      }

      const cmtForm = e.target.closest(".comment-form");
      if (cmtForm) {
        e.preventDefault();
        const lid = cmtForm.dataset.lessonId;
        const textInp = cmtForm.querySelector('textarea[name="text"]');
        const text = (textInp?.value || "").trim();
        if (!text) return;
        const ls = window.dataStore.state.lessons.find((l) => l.id === lid);
        if (!ls) return;

        const settings = window.dataStore.state.settings;
        const author =
          ui.role === "teacher"
            ? settings.displayNames?.teacher || "Giáo viên"
            : ui.role === "parent"
            ? settings.displayNames?.parent || "Phụ huynh"
            : settings.studentFullName || "Học sinh";

        const nextComments = [
          ...(ls.comments || []),
          {
            id: generateId("cmt"),
            role: ui.role,
            author,
            text,
            createdAt: new Date().toISOString(),
          },
        ];
        await window.dataStore.saveLesson({ ...ls, comments: nextComments });
        textInp.value = "";
      }
    });

    // 6. Panel Thông báo
    $("notif-toggle-btn").addEventListener("click", openNotifDrawer);
    $("notif-close-btn").addEventListener("click", closeNotifDrawer);
    $("notif-backdrop").addEventListener("click", closeNotifDrawer);

    $("mark-all-read-btn").addEventListener("click", async () => {
      await window.dataStore.markAllNotificationsRead();
      showToast("Đã đánh dấu đọc tất cả thông báo.");
    });

    $("clear-all-notifs-btn").addEventListener("click", async () => {
      const count = (window.dataStore.state.notifications || []).length;
      if (count === 0) {
        showToast("Không có thông báo nào để xóa.");
        return;
      }
      if (confirm(`Bạn có chắc muốn xóa sạch toàn bộ ${count} thông báo trên cả máy tính và điện thoại?`)) {
        await window.dataStore.clearAllNotifications();
        showToast("🗑️ Đã xóa toàn bộ thông báo.", "success");
      }
    });

    $("notif-bg-push-banner").addEventListener("click", (e) => {
      if (e.target.closest(".open-alerts-tab-btn")) {
        closeNotifDrawer();
        openSettingsModal("tab-alerts");
      }
    });

    $("enable-push-btn").addEventListener("click", async () => {
      if (!("Notification" in window)) return;
      const perm = await Notification.requestPermission();
      renderNotificationsDrawer();
      if (perm === "granted") {
        showToast("Đã bật thông báo trên thiết bị này!", "success");
        sendBrowserNotification("Sổ Lớp Học", "Bạn sẽ nhận được thông báo khi có bài nộp hoặc nhận xét mới.");
      }
    });

    $("notif-list").addEventListener("click", async (e) => {
      const delBtn = e.target.closest(".delete-single-notif-btn");
      if (delBtn) {
        e.stopPropagation();
        const nid = delBtn.dataset.notifId;
        if (confirm("Xóa thông báo này?")) {
          await window.dataStore.deleteNotification(nid);
          showToast("🗑️ Đã xóa thông báo.");
        }
        return;
      }

      const item = e.target.closest(".notif-item");
      if (!item) return;
      const nid = item.dataset.notifId;
      const lid = item.dataset.lessonId;
      const mk = item.dataset.month;

      await window.dataStore.markNotificationRead(nid);
      if (mk) {
        ui.selectedMonth = mk;
        if (lid) {
          const monthLessons = getLessonsInMonth(mk);
          const idx = monthLessons.findIndex((l) => l.id === lid);
          if (idx >= 0) ui.spreadIndex = Math.floor(idx / 2);
        }
        renderAll();
      }
      closeNotifDrawer();
    });

    // 7. Modal Thêm/Sửa Buổi học (bao gồm tải tệp Tài liệu, Đề bài & BTVN trực tiếp)
    async function handleModalDirectFileInput(e, bucket) {
      const files = Array.from(e.target.files || []);
      e.target.value = "";
      if (!files.length) return;
      showToast(`Đang tải ${files.length} tệp lên...`, "info");
      let okCount = 0;
      for (const f of files) {
        try {
          const meta = await window.dataStore.uploadDirectFile(f);
          if (bucket === "docs") ui.modalDocFiles.push(meta);
          else if (bucket === "problems") ui.modalProblemFiles.push(meta);
          else ui.modalHwFiles.push(meta);
          okCount++;
        } catch (err) {
          showToast(err.message || `Lỗi tải tệp ${f.name}`, "error");
        }
      }
      renderModalDirectFiles();
      if (okCount > 0) {
        showToast(`✅ Đã đính kèm ${okCount} tệp! Bấm "Lưu buổi học" để hoàn tất.`, "success");
      }
    }

    $("lesson-doc-files-input").addEventListener("change", (e) =>
      handleModalDirectFileInput(e, "docs")
    );
    $("lesson-problem-files-input").addEventListener("change", (e) =>
      handleModalDirectFileInput(e, "problems")
    );
    $("lesson-hw-files-input").addEventListener("change", (e) =>
      handleModalDirectFileInput(e, "homeworks")
    );

    const handleRemoveModalFileClick = (e) => {
      const btn = e.target.closest(".remove-modal-direct-file-btn");
      if (!btn) return;
      const bucket = btn.dataset.bucket;
      const idx = Number(btn.dataset.idx);
      const list =
        bucket === "docs"
          ? ui.modalDocFiles
          : bucket === "problems"
          ? ui.modalProblemFiles
          : ui.modalHwFiles;
      const [removed] = list.splice(idx, 1);
      if (removed?.id) ui.modalPendingDeleteFileIds.push(removed.id);
      renderModalDirectFiles();
    };
    $("modal-doc-files-list").addEventListener("click", handleRemoveModalFileClick);
    $("modal-problem-files-list").addEventListener("click", handleRemoveModalFileClick);
    $("modal-hw-files-list").addEventListener("click", handleRemoveModalFileClick);

    // 7B. Kho Tổng hợp Công thức toàn bộ chương (trên đầu sổ)
    $("formula-toggle-btn").addEventListener("click", () => {
      ui.formulaCollapsed = !ui.formulaCollapsed;
      renderFormulaHub();
    });

    // Tải nhanh 1 chạm ngay trên đầu thẻ Công thức (không cần qua modal)
    $("quick-upload-formula-btn").addEventListener("click", () => {
      $("quick-formula-file-input").value = "";
      $("quick-formula-file-input").click();
    });

    $("quick-formula-file-input").addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = "";
      if (!files.length) return;
      const btn = $("quick-upload-formula-btn");
      btn.disabled = true;
      btn.textContent = "⏳ Đang tải lên...";
      showToast(`Đang tải ${files.length} tệp công thức lên Cloud...`, "info");
      let okCount = 0;
      const added = [];
      for (const f of files) {
        try {
          const meta = await window.dataStore.uploadDirectFile(f);
          added.push({
            id: generateId("fm"),
            chapter: window.dataStore.state.settings.subject || "Tổng hợp cả năm",
            title: f.name.replace(/\.[^.]+$/, "") || f.name,
            note: "",
            file: meta,
            url: "",
            createdAt: new Date().toISOString(),
          });
          okCount++;
        } catch (err) {
          showToast(err.message || `Lỗi tải tệp ${f.name}`, "error");
        }
      }
      if (added.length > 0) {
        try {
          const prevBank = Array.isArray(window.dataStore.state.settings.formulaBank)
            ? window.dataStore.state.settings.formulaBank
            : [];
          await window.dataStore.saveSettings({
            ...window.dataStore.state.settings,
            formulaBank: [...added, ...prevBank],
          });
          ui.formulaCollapsed = false;
          showToast(`📚 Đã tải và ghim ${okCount} tệp công thức lên đầu sổ!`, "success");
        } catch (err) {
          showToast("Lỗi lưu danh sách công thức: " + (err.message || err), "error");
        }
      }
      btn.disabled = false;
      btn.textContent = "📎 Tải file nhanh";
    });

    $("open-formula-modal-btn").addEventListener("click", () => {
      ui.pendingFormulaFile = null;
      $("formula-chapter").value = "Tổng hợp cả năm";
      $("formula-title").value = "";
      $("formula-note").value = "";
      $("formula-url").value = "";
      $("formula-file-input").value = "";
      $("formula-selected-file").textContent =
        "Chưa chọn tệp (bạn có thể chọn tệp từ máy hoặc dán link bên dưới).";
      $("formula-upload-status").textContent = "";
      $("formula-modal").classList.remove("hidden");
    });

    $("formula-pick-file-btn").addEventListener("click", () => {
      $("formula-file-input").value = "";
      $("formula-file-input").click();
    });

    $("formula-chapter-presets").addEventListener("click", (e) => {
      const chip = e.target.closest(".subject-chip");
      if (!chip) return;
      $("formula-chapter").value = chip.dataset.chapter;
    });

    $("formula-file-input").addEventListener("change", (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      if (f.size > 10 * 1024 * 1024) {
        const st = $("formula-upload-status");
        st.className = "test-result-text err";
        st.textContent = `❌ Tệp "${f.name}" nặng ${(f.size / 1024 / 1024).toFixed(
          1
        )} MB (tối đa 10 MB).`;
        e.target.value = "";
        return;
      }
      ui.pendingFormulaFile = f;
      $("formula-selected-file").textContent = `✅ Đã chọn: ${f.name} (${formatFileSize(f.size)})`;
      $("formula-upload-status").textContent = "";
      if (!$("formula-title").value.trim()) {
        $("formula-title").value = f.name.replace(/\.[^.]+$/, "");
      }
    });

    $("formula-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const chapter = $("formula-chapter").value.trim() || "Tổng hợp cả năm";
      const title = $("formula-title").value.trim();
      const note = $("formula-note").value.trim();
      const url = $("formula-url").value.trim();
      const statusEl = $("formula-upload-status");

      if (!ui.pendingFormulaFile && !url) {
        statusEl.className = "test-result-text err";
        statusEl.textContent = "❌ Hãy bấm 'Chọn tệp từ máy' hoặc dán link tài liệu trước khi lưu.";
        return;
      }

      const submitBtn = $("formula-submit-btn");
      submitBtn.disabled = true;
      submitBtn.textContent = "⏳ Đang tải lên...";
      statusEl.className = "test-result-text";
      statusEl.textContent = ui.pendingFormulaFile
        ? "Đang tải tệp lên Cloud Firebase..."
        : "Đang lưu tài liệu...";
      try {
        let uploadedMeta = null;
        if (ui.pendingFormulaFile) {
          uploadedMeta = await window.dataStore.uploadDirectFile(
            ui.pendingFormulaFile,
            (done, total) => {
              statusEl.textContent = `Đang tải lên Cloud (${done}/${total})...`;
            }
          );
        }
        const prevBank = Array.isArray(window.dataStore.state.settings.formulaBank)
          ? window.dataStore.state.settings.formulaBank
          : [];
        const newEntry = {
          id: generateId("fm"),
          chapter,
          title: title || uploadedMeta?.name || "Tài liệu công thức",
          note,
          file: uploadedMeta,
          url: url ? safeUrl(url) : "",
          createdAt: new Date().toISOString(),
        };
        await window.dataStore.saveSettings({
          ...window.dataStore.state.settings,
          formulaBank: [newEntry, ...prevBank],
        });
        ui.formulaCollapsed = false;
        ui.pendingFormulaFile = null;
        $("formula-modal").classList.add("hidden");
        showToast("📚 Đã ghim tệp công thức lên đầu sổ cho học sinh!", "success");
      } catch (err) {
        statusEl.className = "test-result-text err";
        statusEl.textContent = "❌ Lỗi: " + (err.message || "Không thể tải tệp lên.");
        showToast(err.message || "Lỗi khi tải tệp công thức.", "error");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Lưu lên đầu sổ";
      }
    });

    $("formula-hub-list").addEventListener("click", async (e) => {
      const delBtn = e.target.closest(".delete-formula-item-btn");
      if (delBtn) {
        const fid = delBtn.dataset.formulaId;
        const bank = Array.isArray(window.dataStore.state.settings.formulaBank)
          ? window.dataStore.state.settings.formulaBank
          : [];
        const target = bank.find((x) => x.id === fid);
        if (target && confirm(`Xóa tài liệu công thức "${target.title}" khỏi đầu sổ?`)) {
          const nextBank = bank.filter((x) => x.id !== fid);
          await window.dataStore.saveSettings({
            ...window.dataStore.state.settings,
            formulaBank: nextBank,
          });
          if (target.file?.id) {
            window.dataStore.deleteUploadedFile(target.file.id).catch(() => {});
          }
          showToast("Đã xóa tài liệu công thức.");
        }
        return;
      }

      const openBtn = e.target.closest(".open-formula-item-btn");
      if (openBtn) {
        const fileId = openBtn.dataset.fileId;
        const fileName = openBtn.dataset.fileName;
        const url = openBtn.dataset.url;
        if (fileId) {
          openDirectFile(fileId, fileName);
        } else if (url) {
          window.open(safeUrl(url), "_blank", "noopener,noreferrer");
        }
      }
    });

    $("lesson-rubric-images").addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      for (const f of files.slice(0, 4)) {
        try {
          const compressed = await window.compressImageFile(f);
          ui.modalRubricImages.push(compressed);
        } catch (_) {}
      }
      e.target.value = "";
      renderModalRubricThumbs();
    });

    $("rubric-images-preview").addEventListener("click", (e) => {
      const btn = e.target.closest(".remove-rubric-img-btn");
      if (!btn) return;
      ui.modalRubricImages.splice(Number(btn.dataset.idx), 1);
      renderModalRubricThumbs();
    });

    $("lesson-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = $("lesson-id").value || generateId("ls");
      const existing = window.dataStore.state.lessons.find((l) => l.id === id);
      const date = $("lesson-date").value;
      const monthKey = date ? date.slice(0, 7) : ui.selectedMonth;

      const lessonObj = {
        id,
        monthKey,
        title: $("lesson-title").value.trim(),
        type: $("lesson-type").value,
        date,
        time: $("lesson-time").value.trim(),
        mode: $("lesson-mode").value,
        attended: existing ? existing.attended : false,
        content: $("lesson-content").value.trim(),
        links: {
          doc: $("lesson-doc-url").value.trim(),
          classroom: $("lesson-class-url").value.trim(),
          video: $("lesson-video-url").value.trim(),
          problem: $("lesson-problem-url").value.trim(),
        },
        attachments: {
          docs: [...ui.modalDocFiles],
          problems: [...ui.modalProblemFiles],
          homeworks: [...ui.modalHwFiles],
        },
        homework: {
          text: $("lesson-hw-text").value.trim(),
          dueDate: $("lesson-hw-due").value,
          totalTasks: Math.max(0, Number($("lesson-hw-total").value) || 0),
          rubric: $("lesson-ai-rubric").value.trim(),
          rubricImages: [...ui.modalRubricImages],
        },
        evaluation: existing
          ? existing.evaluation
          : {
              approved: false,
              score: "",
              completion: "",
              attitude: 100,
              comment: "",
              sharedAiDetails: null,
              updatedAt: null,
            },
        comments: existing ? existing.comments || [] : [],
      };

      await window.dataStore.saveLesson(lessonObj);
      for (const delFid of ui.modalPendingDeleteFileIds) {
        window.dataStore.deleteUploadedFile(delFid).catch(() => {});
      }
      ui.modalPendingDeleteFileIds = [];
      ui.selectedMonth = monthKey;
      ui.spreadIndex = 0;
      $("lesson-modal").classList.add("hidden");
      showToast(existing ? "Đã cập nhật buổi học!" : "Đã thêm buổi học mới!", "success");
    });

    // 8. Modal Cài đặt lớp học (3 tabs)
    document.querySelectorAll("#settings-modal .modal-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchSettingsTab(btn.dataset.tab));
    });

    $("toggle-gemini-key").addEventListener("click", () => {
      const inp = $("set-gemini-key");
      inp.type = inp.type === "password" ? "text" : "password";
    });

    $("run-reminder-now-btn").addEventListener("click", runDeadlineReminderNow);

    // Tab App & Thông báo PH: Tạo mã kênh ntfy & test gửi thông báo đẩy
    // Tab App & Thông báo PH: Copy mã Apps Script, tạo mã kênh ntfy & test gửi thật qua Trạm
    $("copy-relay-code-btn").addEventListener("click", async () => {
      const code = window.pwaNotify?.RELAY_SCRIPT_TEMPLATE || "";
      try {
        await navigator.clipboard.writeText(code);
        showToast("✅ Đã sao chép mã Google Apps Script! Hãy dán vào script.google.com.", "success");
      } catch (_) {
        showToast("Không sao chép tự động được, hãy mở tệp google-apps-script-relay.gs.", "error");
      }
    });

    $("gen-ntfy-topic-btn").addEventListener("click", () => {
      const shortSlug = (window.dataStore.state.settings.studentShortName || "hocsinh")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]/g, "");
      const rand = Math.random().toString(36).slice(2, 7);
      $("set-ntfy-topic").value = `solophoc-${shortSlug || "lop"}-${rand}`;
    });

    $("test-ntfy-btn").addEventListener("click", async () => {
      const resEl = $("ntfy-test-result");
      const relayUrl = $("set-relay-url").value.trim();
      const topic = $("set-ntfy-topic").value.trim();
      resEl.className = "test-result-text";
      if (!relayUrl) {
        resEl.className = "test-result-text err";
        resEl.textContent = "❌ Cần dán Link Web App Google Apps Script ở mục phía trên trước.";
        return;
      }
      if (!topic) {
        resEl.className = "test-result-text err";
        resEl.textContent = "❌ Hãy nhập hoặc tạo tên kênh ntfy trước.";
        return;
      }
      resEl.textContent = "Đang gửi thông báo thật qua Trạm Google Apps Script tới App ntfy...";
      try {
        await window.pwaNotify.sendNtfyPush({
          relayUrl,
          topic,
          title: "🔔 Sổ Lớp Học · Kết nối điện thoại thành công!",
          message:
            "Điện thoại đã nhận được thông báo đẩy kể cả khi tắt web! Khi học sinh nộp bài, nộp muộn hoặc có học phí mới, máy sẽ đổ chuông ngay.",
          urgent: false,
        });
        resEl.className = "test-result-text ok";
        resEl.textContent = `✅ Đã gửi THẬT thành công tới kênh "${topic}"! Kiểm tra màn hình điện thoại ngay nhé.`;
      } catch (err) {
        resEl.className = "test-result-text err";
        resEl.textContent = `❌ Lỗi: ${err.message}`;
      }
    });

    $("test-tg-btn").addEventListener("click", async () => {
      const resEl = $("tg-test-result");
      const relayUrl = $("set-relay-url").value.trim();
      const token = $("set-tg-token").value.trim();
      const chatId = $("set-tg-chatid").value.trim();
      resEl.className = "test-result-text";
      if (!relayUrl) {
        resEl.className = "test-result-text err";
        resEl.textContent = "❌ Cần dán Link Web App Google Apps Script ở mục phía trên trước.";
        return;
      }
      if (!token || !chatId) {
        resEl.className = "test-result-text err";
        resEl.textContent = "❌ Cần nhập đủ Bot Token và Chat ID.";
        return;
      }
      resEl.textContent = "Đang gửi tin nhắn thử tới Telegram qua Trạm Google Apps Script...";
      try {
        await window.pwaNotify.sendTelegramPush({
          relayUrl,
          botToken: token,
          chatId,
          title: "🔔 Sổ Lớp Học · Kết nối Telegram thành công!",
          message:
            "Nhóm sẽ tự động nhận thông báo ngay lập tức khi học sinh nộp bài, nộp muộn hoặc có thông báo học phí.",
        });
        resEl.className = "test-result-text ok";
        resEl.textContent = "✅ Đã gửi tin nhắn THẬT thành công tới Telegram!";
      } catch (err) {
        resEl.className = "test-result-text err";
        resEl.textContent = `❌ Lỗi: ${err.message}`;
      }
    });

    $("fetch-gemini-models-btn").addEventListener("click", async () => {
      const resEl = $("gemini-test-result");
      const key = $("set-gemini-key").value.trim();
      resEl.className = "test-result-text";
      if (!key) {
        resEl.className = "test-result-text err";
        resEl.textContent = "❌ Hãy dán Gemini API Key trước rồi bấm Tải model.";
        return;
      }
      resEl.textContent = "Đang tải danh sách model khả dụng từ API Key...";
      try {
        const models = await window.geminiGrader.listAvailableModels(key);
        if (!models.length) {
          resEl.className = "test-result-text err";
          resEl.textContent = "Không tìm thấy model phù hợp cho API Key này.";
          return;
        }
        const sel = $("set-gemini-model");
        const prevVal = sel.value;
        sel.innerHTML = models
          .map(
            (m) =>
              `<option value="${escapeHtml(m.id)}">${escapeHtml(m.id)}${
                m.displayName && m.displayName !== m.id ? ` (${escapeHtml(m.displayName)})` : ""
              }</option>`
          )
          .join("");
        if (models.some((m) => m.id === prevVal)) {
          sel.value = prevVal;
        } else {
          sel.value = models[0].id;
        }
        resEl.className = "test-result-text ok";
        resEl.textContent = `✅ Đã tải ${models.length} model khả dụng từ API Key của bạn!`;
      } catch (err) {
        resEl.className = "test-result-text err";
        resEl.textContent = `❌ Lỗi: ${err.message}`;
      }
    });

    $("test-gemini-btn").addEventListener("click", async () => {
      const resEl = $("gemini-test-result");
      resEl.className = "test-result-text";
      resEl.textContent = "Đang kiểm tra kết nối Gemini...";
      try {
        const reply = await window.geminiGrader.testConnection(
          $("set-gemini-key").value,
          $("set-gemini-model").value
        );
        resEl.className = "test-result-text ok";
        resEl.textContent = `✅ Thành công: ${reply}`;
      } catch (err) {
        resEl.className = "test-result-text err";
        resEl.textContent = `❌ Lỗi: ${err.message}`;
      }
    });

    $("connect-firebase-btn").addEventListener("click", async () => {
      const resEl = $("firebase-test-result");
      resEl.className = "test-result-text";
      resEl.textContent = "Đang kết nối tới Firebase Firestore...";
      try {
        const rawText = $("set-firebase-config").value.trim();
        if (!rawText) throw new Error("Hãy dán JSON cấu hình Firebase trước.");
        // Cho phép người dùng dán nguyên đoạn JS object (kể cả key không có ngoặc kép)
        let cfg;
        try {
          cfg = JSON.parse(rawText);
        } catch (_) {
          const normalized = rawText
            .replace(/^[\s\S]*?(\{)/, "{")
            .replace(/;?\s*$/, "")
            .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
            .replace(/'/g, '"')
            .replace(/,\s*}/g, "}");
          cfg = JSON.parse(normalized);
        }
        const classId = $("set-class-id").value.trim() || "lop-my-toan-9";
        const info = await window.dataStore.connectFirebase(cfg, classId);
        updateCloudStatusBanner();
        resEl.className = "test-result-text ok";
        resEl.textContent = info.existed
          ? `✅ Đã đồng bộ dữ liệu từ Cloud lớp "${info.classId}"!`
          : `✅ Đã kết nối & đẩy dữ liệu lên Cloud lớp "${info.classId}"!`;
        showToast("Kết nối Firebase Cloud thành công!", "success");
      } catch (err) {
        resEl.className = "test-result-text err";
        resEl.textContent = `❌ ${err.message}`;
      }
    });

    $("disconnect-firebase-btn").addEventListener("click", () => {
      window.dataStore.disconnectFirebase();
      updateCloudStatusBanner();
      $("firebase-test-result").textContent = "Đã ngắt kết nối Cloud và chuyển về Chế độ Cục bộ.";
      showToast("Đã chuyển về Chế độ Cục bộ (Local).");
    });

    $("export-json-btn").addEventListener("click", () => {
      const blob = new Blob([window.dataStore.exportFullData()], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `so-lop-hoc-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast("Đã tải tệp sao lưu JSON!", "success");
    });

    $("import-json-input").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        await window.dataStore.importFullData(JSON.parse(text));
        showToast("Khôi phục dữ liệu thành công!", "success");
        $("settings-modal").classList.add("hidden");
      } catch (err) {
        showToast("Lỗi nhập sao lưu: " + err.message, "error");
      } finally {
        e.target.value = "";
      }
    });

    $("settings-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const prev = window.dataStore.state.settings;
      const next = {
        ...prev,
        studentShortName: $("set-student-short").value.trim() || "My",
        studentFullName: $("set-student-full").value.trim() || "Học sinh",
        subject: $("set-subject").value.trim() || "",
        passwords: {
          teacher: $("set-pw-teacher").value.trim() || "gv123",
          parent: $("set-pw-parent").value.trim() || "ph123",
          student: $("set-pw-student").value.trim() || "hs123",
        },
        displayNames: {
          teacher: $("set-teacher-name").value.trim() || "Giáo viên",
          parent: $("set-parent-name").value.trim() || "Phụ huynh",
        },
        pricePerLesson: Math.max(0, Number($("set-price-per-lesson").value) || 0),
        alerts: {
          notifyOnSubmit: $("set-alert-submit").checked,
          notifyOnLate: $("set-alert-late").checked,
          notifyOnOverdue: $("set-alert-overdue").checked,
          relayUrl: $("set-relay-url").value.trim(),
          ntfyTopic: $("set-ntfy-topic").value.trim(),
          telegramBotToken: $("set-tg-token").value.trim(),
          telegramChatId: $("set-tg-chatid").value.trim(),
        },
        gemini: {
          apiKey: $("set-gemini-key").value.trim(),
          model: $("set-gemini-model").value || "gemini-helium",
          autoGrade: $("set-gemini-auto").checked,
          customPrompt: $("set-gemini-prompt").value.trim(),
          demoFallback: $("set-gemini-demo-fallback").checked,
        },
      };
      await window.dataStore.saveSettings(next);
      $("settings-modal").classList.add("hidden");
      showToast("Đã lưu cài đặt lớp học!", "success");
    });

    // 9. Đóng các Modal & Lightbox
    document.querySelectorAll(".modal-close").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.dataset.close;
        if (targetId) $(targetId).classList.add("hidden");
      });
    });

    document.querySelectorAll(".modal-overlay").forEach((overlay) => {
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) overlay.classList.add("hidden");
      });
    });

    $("lightbox-download-btn").addEventListener("click", () => {
      const src = $("lightbox-img").src;
      if (src) triggerFileDownload(src, ui.lightboxFileName || "tai-lieu.jpg");
    });

    $("lightbox-rotate-btn").addEventListener("click", () => {
      ui.lightboxRotation = (ui.lightboxRotation + 90) % 360;
      $("lightbox-img").style.transform = `rotate(${ui.lightboxRotation}deg)`;
    });

    $("lightbox-zoom-btn").addEventListener("click", () => {
      ui.lightboxZoomed = !ui.lightboxZoomed;
      $("lightbox-img").classList.toggle("zoomed", ui.lightboxZoomed);
      $("lightbox-zoom-btn").textContent = ui.lightboxZoomed ? "🔎 Thu vừa" : "🔍 Phóng to";
    });

    $("pdf-open-newtab-btn").addEventListener("click", () => {
      if (ui.pdfCurrentBlobUrl) {
        window.open(ui.pdfCurrentBlobUrl, "_blank", "noopener,noreferrer");
      }
    });

    $("pdf-download-btn").addEventListener("click", () => {
      if (ui.pdfCurrentDataUrl) {
        triggerFileDownload(ui.pdfCurrentDataUrl, ui.pdfCurrentFileName || "tai-lieu.pdf");
      }
    });
  }

  // ============ KHỞI ĐỘNG ỨNG DỤNG ============
  async function boot() {
    bindEvents();

    // Khởi tạo PWA (Service Worker & nút cài App lên điện thoại)
    if (window.pwaNotify) {
      window.pwaNotify.init(({ standalone }) => {
        const installBtn = $("install-app-btn");
        if (installBtn) installBtn.classList.toggle("hidden", standalone);
      });
    }

    // Lắng nghe thay đổi từ DataStore (Local hoặc Realtime Firebase)
    window.dataStore.onChange(() => {
      if (!localStorage.getItem(USER_THEME_KEY) && window.dataStore.state.settings.theme) {
        applyTheme(window.dataStore.state.settings.theme, false);
      }
      renderAll();
    });

    // Áp dụng theme ngay lập tức để tránh nháy giao diện
    applyTheme(getActiveThemeConfig(), false);

    // Khởi tạo lưu trữ (tự kết nối Firebase nếu đã có config)
    await window.dataStore.init();

    // Khôi phục phiên đăng nhập nếu có
    const savedRole = loadSavedSession();
    if (savedRole) {
      enterApp(savedRole);
    } else {
      renderLoginScreen();
    }
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
