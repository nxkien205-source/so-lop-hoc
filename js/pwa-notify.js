/**
 * QUẢN LÝ ỨNG DỤNG PWA & THÔNG BÁO ĐẨY ĐA KÊNH CHO PHỤ HUYNH / GIÁO VIÊN
 * 1. Đăng ký Service Worker + cài đặt thành ứng dụng trên điện thoại/máy tính.
 * 2. Hiển thị thông báo hệ thống qua Service Worker (hoạt động mượt trên app PWA).
 * 3. Đẩy cảnh báo tức thì ra ngoài trình duyệt (kể cả khi tắt màn hình) qua:
 *    - Ứng dụng ntfy (miễn phí 100% trên Android & iPhone, chỉ cần nhập tên kênh).
 *    - Telegram Bot (gửi thẳng vào nhóm Phụ huynh + Giáo viên).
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

  /**
   * Hiển thị thông báo ngay trên thiết bị (ưu tiên Service Worker để tương thích tốt trên mobile PWA)
   */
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
   * Gửi đẩy tin tới App ntfy (miễn phí trên iPhone/Android, rung ngay kể cả khi tắt app)
   */
  async function sendNtfyPush({ topic, title, message, urgent = false }) {
    const cleanTopic = String(topic || "")
      .trim()
      .replace(/^https?:\/\/ntfy\.sh\//i, "")
      .replace(/[^a-zA-Z0-9_-]/g, "");
    if (!cleanTopic) return { skipped: true };

    const res = await fetch("https://ntfy.sh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topic: cleanTopic,
        title: title || "Sổ Lớp Học",
        message: message || "",
        priority: urgent ? 4 : 3,
        tags: urgent ? ["warning", "bell"] : ["books", "white_check_mark"],
      }),
    });

    if (!res.ok) {
      throw new Error(`ntfy trả về lỗi HTTP ${res.status}`);
    }
    return { ok: true, topic: cleanTopic };
  }

  /**
   * Gửi đẩy tin tới Telegram Bot (nhóm Phụ huynh & Giáo viên)
   */
  async function sendTelegramPush({ botToken, chatId, title, message }) {
    const token = String(botToken || "").trim();
    const chat = String(chatId || "").trim();
    if (!token || !chat) return { skipped: true };

    const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chat,
        text: `${title}\n\n${message}`,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error(data.description || `Telegram lỗi HTTP ${res.status}`);
    }
    return { ok: true };
  }

  /**
   * Điều phối gửi cảnh báo ra tất cả kênh ngoài đã cấu hình (ntfy + Telegram + Thiết bị)
   */
  async function dispatchExternalAlert({ alertsCfg, title, message, urgent = false, tag = "so-lop-hoc" }) {
    const results = [];

    // 1. Thông báo trên thiết bị hiện tại
    showDeviceNotification(title, message, tag);

    if (!alertsCfg) return results;

    // 2. Đẩy sang ứng dụng ntfy (điện thoại Phụ huynh & Giáo viên)
    if ((alertsCfg.ntfyTopic || "").trim()) {
      try {
        await sendNtfyPush({
          topic: alertsCfg.ntfyTopic,
          title,
          message,
          urgent,
        });
        results.push({ channel: "ntfy", ok: true });
      } catch (err) {
        console.warn("Lỗi đẩy ntfy:", err);
        results.push({ channel: "ntfy", ok: false, error: err.message });
      }
    }

    // 3. Đẩy sang Telegram Bot
    if ((alertsCfg.telegramBotToken || "").trim() && (alertsCfg.telegramChatId || "").trim()) {
      try {
        await sendTelegramPush({
          botToken: alertsCfg.telegramBotToken,
          chatId: alertsCfg.telegramChatId,
          title,
          message,
        });
        results.push({ channel: "telegram", ok: true });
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
