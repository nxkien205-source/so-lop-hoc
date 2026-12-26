/**
 * QUẢN LÝ ỨNG DỤNG PWA & THÔNG BÁO ĐẨY ĐA KÊNH CHO PHỤ HUYNH / GIÁO VIÊN
 * 1. Đăng ký Service Worker + cài đặt thành ứng dụng trên điện thoại/máy tính.
 * 2. Hiển thị thông báo hệ thống qua Service Worker.
 * 3. Đẩy cảnh báo tức thì về màn hình khóa điện thoại (kể cả khi TẮT WEB) qua:
 *    - Ứng dụng ntfy (dùng query params + text/plain để tránh CORS preflight từ trình duyệt).
 *    - Telegram Bot (tự fallback simple form URLSearchParams không bị chặn preflight).
 */

(function () {
  let deferredInstallPrompt = null;
  let swRegistration = null;

  function isRunningStandalone() {
    return (
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      window.navigator.standalone === true
    );
  }

  function isIosDevice() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent || "");
  }

  function isSecureOriginForSw() {
    return (
      location.protocol === "https:" ||
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1"
    );
  }

  async function initPwa(onInstallStateChange) {
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      onInstallStateChange?.({ canNativeInstall: true, standalone: isRunningStandalone() });
    });

    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      onInstallStateChange?.({ canNativeInstall: false, standalone: true });
    });

    if ("serviceWorker" in navigator && isSecureOriginForSw()) {
      try {
        swRegistration = await navigator.serviceWorker.register("./sw.js");
      } catch (err) {
        console.warn("Không thể đăng ký Service Worker:", err);
      }
    }

    onInstallStateChange?.({
      canNativeInstall: Boolean(deferredInstallPrompt),
      standalone: isRunningStandalone(),
    });
  }

  async function triggerNativeInstall() {
    if (!deferredInstallPrompt) return { outcome: "unavailable" };
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice.outcome === "accepted") {
      deferredInstallPrompt = null;
    }
    return choice;
  }

  async function showDeviceNotification(title, body, tag = "so-lop-hoc") {
    if (!("Notification" in window) || Notification.permission !== "granted") {
      return false;
    }
    try {
      if (swRegistration && swRegistration.showNotification) {
        await swRegistration.showNotification(title, {
          body,
          icon: "./icons/icon.svg",
          badge: "./icons/icon.svg",
          tag,
          renotify: true,
        });
        return true;
      }
      new Notification(title, { body, icon: "./icons/icon.svg", tag });
      return true;
    } catch (err) {
      console.warn("Không gửi được thông báo thiết bị:", err);
      return false;
    }
  }

  /**
   * Gửi đẩy tin tới App ntfy trên điện thoại (kể cả khi tắt web/khóa màn hình).
   * Dùng POST https://ntfy.sh/<topic>?title=...&priority=...&tags=... với body text/plain
   * để trình duyệt gửi Simple CORS Request (không bị chặn preflight OPTIONS).
   */
  async function sendNtfyPush({ topic, title, message, urgent = false }) {
    const cleanTopic = String(topic || "")
      .trim()
      .replace(/^https?:\/\/ntfy\.sh\//i, "")
      .replace(/[^a-zA-Z0-9_-]/g, "");
    if (!cleanTopic) return { skipped: true };

    const params = new URLSearchParams();
    params.set("title", title || "So Lop Hoc");
    params.set("priority", urgent ? "high" : "default");
    params.set("tags", urgent ? "warning,bell" : "books,white_check_mark");
    if (typeof location !== "undefined" && /^https?:/i.test(location.href)) {
      params.set("click", location.href);
    }

    const url = `https://ntfy.sh/${encodeURIComponent(cleanTopic)}?${params.toString()}`;
    const textBody = String(message || title || "Thông báo mới từ Sổ Lớp Học");

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain; charset=utf-8" },
        body: textBody,
      });
      if (!res.ok) {
        throw new Error(`ntfy trả về lỗi HTTP ${res.status}`);
      }
      return { ok: true, topic: cleanTopic, verified: true };
    } catch (firstErr) {
      // Fallback sang mode no-cors (simple request vẫn đi thẳng tới máy chủ ntfy)
      await fetch(url, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain; charset=utf-8" },
        body: textBody,
      });
      return { ok: true, topic: cleanTopic, verified: false, note: firstErr.message };
    }
  }

  /**
   * Gửi đẩy tin tới Telegram Bot (nhóm Phụ huynh & Giáo viên).
   * Dùng application/x-www-form-urlencoded (simple request) để tránh CORS preflight.
   */
  async function sendTelegramPush({ botToken, chatId, title, message }) {
    const token = String(botToken || "").trim();
    const chat = String(chatId || "").trim();
    if (!token || !chat) return { skipped: true };

    const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
    const formBody = new URLSearchParams({
      chat_id: chat,
      text: `${title}\n\n${message}`,
    });

    try {
      const res = await fetch(url, {
        method: "POST",
        body: formBody,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        throw new Error(data.description || `Telegram lỗi HTTP ${res.status}`);
      }
      return { ok: true, verified: true };
    } catch (err) {
      // Nếu chỉ bị chặn đọc response do CORS (TypeError), vẫn gửi được qua no-cors form POST
      if (err instanceof TypeError) {
        await fetch(url, {
          method: "POST",
          mode: "no-cors",
          body: formBody,
        });
        return { ok: true, verified: false };
      }
      throw err;
    }
  }

  /**
   * Điều phối gửi cảnh báo ra tất cả kênh ngoài đã cấu hình (ntfy + Telegram + Thiết bị)
   */
  async function dispatchExternalAlert({ alertsCfg, title, message, urgent = false, tag = "so-lop-hoc" }) {
    const results = [];

    // 1. Thông báo trên thiết bị hiện tại (khi đang mở web/PWA)
    showDeviceNotification(title, message, tag);

    if (!alertsCfg) return results;

    // 2. Đẩy thẳng về điện thoại qua App ntfy (kể cả khi tắt màn hình)
    if ((alertsCfg.ntfyTopic || "").trim()) {
      try {
        const r = await sendNtfyPush({
          topic: alertsCfg.ntfyTopic,
          title,
          message,
          urgent,
        });
        results.push({ channel: "ntfy", ok: true, ...r });
      } catch (err) {
        console.warn("Lỗi đẩy ntfy:", err);
        results.push({ channel: "ntfy", ok: false, error: err.message });
      }
    }

    // 3. Đẩy sang nhóm Telegram
    if ((alertsCfg.telegramBotToken || "").trim() && (alertsCfg.telegramChatId || "").trim()) {
      try {
        const r = await sendTelegramPush({
          botToken: alertsCfg.telegramBotToken,
          chatId: alertsCfg.telegramChatId,
          title,
          message,
        });
        results.push({ channel: "telegram", ok: true, ...r });
      } catch (err) {
        console.warn("Lỗi đẩy Telegram:", err);
        results.push({ channel: "telegram", ok: false, error: err.message });
      }
    }

    return results;
  }

  window.pwaNotify = {
    init: initPwa,
    triggerNativeInstall,
    canNativeInstall: () => Boolean(deferredInstallPrompt),
    isStandalone: isRunningStandalone,
    isIos: isIosDevice,
    isSecureOrigin: isSecureOriginForSw,
    showDeviceNotification,
    sendNtfyPush,
    sendTelegramPush,
    dispatchExternalAlert,
  };
})();
