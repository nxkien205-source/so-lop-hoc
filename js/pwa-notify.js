/**
 * QUẢN LÝ ỨNG DỤNG PWA & THÔNG BÁO ĐẨY ĐA KÊNH CHO PHỤ HUYNH / GIÁO VIÊN
 * 1. Đăng ký Service Worker + cài đặt thành ứng dụng PWA trên điện thoại/máy tính.
 * 2. Hiển thị thông báo hệ thống qua Service Worker khi đang mở web/PWA.
 * 3. Đẩy cảnh báo THẬT về màn hình khóa điện thoại (kể cả khi TẮT WEB) qua
 *    Trạm chuyển tiếp Google Apps Script (miễn phí, server-to-server không bị 403/CORS)
 *    -> tự động bắn sang App ntfy (iPhone/Android) & Telegram Bot.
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
   * Gửi thông báo qua Trạm chuyển tiếp Google Apps Script (text/plain Simple Request -> 0% CORS).
   */
  async function sendViaRelay({
    relayUrl,
    ntfyTopic = "",
    telegramBotToken = "",
    telegramChatId = "",
    title,
    message,
    urgent = false,
  }) {
    const cleanRelay = String(relayUrl || "").trim();
    if (!cleanRelay) {
      throw new Error(
        "Chưa nhập Link Trạm chuyển tiếp Google Apps Script (bắt buộc để vượt lỗi chặn 403/CORS từ trình duyệt)."
      );
    }

    const payload = {
      ntfyTopic: String(ntfyTopic || "").trim(),
      telegramBotToken: String(telegramBotToken || "").trim(),
      telegramChatId: String(telegramChatId || "").trim(),
      title: title || "Sổ Lớp Học",
      message: message || title || "Thông báo mới từ Sổ Lớp Học",
      urgent: Boolean(urgent),
      clickUrl:
        typeof location !== "undefined" && /^https?:/i.test(location.href)
          ? location.href
          : "",
    };

    const res = await fetch(cleanRelay, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "follow",
    });

    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (_) {
      throw new Error(
        `Trạm trả về phản hồi không hợp lệ (HTTP ${res.status}). Hãy kiểm tra đã chọn "Who has access: Anyone" khi Deploy Apps Script chưa.`
      );
    }

    if (!res.ok || !parsed.ok) {
      const firstErr =
        parsed.error ||
        (parsed.results || [])
          .filter((r) => !r.ok)
          .map((r) => `${r.channel}: HTTP ${r.status} ${r.detail || ""}`)
          .join("; ") ||
        "Trạm chuyển tiếp không gửi được tin nhắn.";
      throw new Error(firstErr);
    }

    return parsed;
  }

  async function sendNtfyPush({ relayUrl, topic, title, message, urgent = false }) {
    const cleanTopic = String(topic || "").trim();
    if (!cleanTopic) throw new Error("Chưa nhập tên kênh ntfy.");
    return sendViaRelay({
      relayUrl,
      ntfyTopic: cleanTopic,
      title,
      message,
      urgent,
    });
  }

  async function sendTelegramPush({ relayUrl, botToken, chatId, title, message }) {
    if (!String(botToken || "").trim() || !String(chatId || "").trim()) {
      throw new Error("Cần nhập đầy đủ cả Telegram Bot Token và Chat ID.");
    }
    return sendViaRelay({
      relayUrl,
      telegramBotToken: botToken,
      telegramChatId: chatId,
      title,
      message,
      urgent: false,
    });
  }

  /**
   * Điều phối gửi cảnh báo ra thiết bị hiện tại + Trạm chuyển tiếp đẩy về điện thoại khi tắt web
   */
  async function dispatchExternalAlert({ alertsCfg, title, message, urgent = false, tag = "so-lop-hoc" }) {
    const results = [];

    // 1. Thông báo trên thiết bị hiện tại (khi đang mở web/PWA)
    showDeviceNotification(title, message, tag);

    if (!alertsCfg) return results;
    const relayUrl = (alertsCfg.relayUrl || "").trim();
    const ntfyTopic = (alertsCfg.ntfyTopic || "").trim();
    const tgToken = (alertsCfg.telegramBotToken || "").trim();
    const tgChat = (alertsCfg.telegramChatId || "").trim();

    if (!relayUrl || (!ntfyTopic && !(tgToken && tgChat))) {
      return results;
    }

    try {
      const resp = await sendViaRelay({
        relayUrl,
        ntfyTopic,
        telegramBotToken: tgToken,
        telegramChatId: tgChat,
        title,
        message,
        urgent,
      });
      return resp.results || [{ ok: true }];
    } catch (err) {
      console.warn("Lỗi đẩy thông báo qua Trạm chuyển tiếp:", err);
      return [{ channel: "relay", ok: false, error: err.message }];
    }
  }

  // Mã mẫu Google Apps Script để giáo viên sao chép 1 chạm ngay trong mục Cài đặt
  const RELAY_SCRIPT_TEMPLATE = `function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, service: "So Lop Hoc Push Relay" }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var data = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : "{}");
    var title = String(data.title || "Sổ Lớp Học");
    var message = String(data.message || "");
    var urgent = Boolean(data.urgent);
    var clickUrl = String(data.clickUrl || "");
    var results = [];

    var topic = String(data.ntfyTopic || "").trim().replace(/^https?:\\/\\/ntfy\\.sh\\//i, "").replace(/[^a-zA-Z0-9_-]/g, "");
    if (topic) {
      var ntfyPayload = {
        topic: topic,
        title: title,
        message: message || title,
        priority: urgent ? 4 : 3,
        tags: urgent ? ["warning", "bell"] : ["books", "white_check_mark"]
      };
      if (clickUrl) ntfyPayload.click = clickUrl;
      var ntfyRes = UrlFetchApp.fetch("https://ntfy.sh", {
        method: "post",
        contentType: "application/json; charset=utf-8",
        payload: JSON.stringify(ntfyPayload),
        muteHttpExceptions: true
      });
      var ntfyCode = ntfyRes.getResponseCode();
      results.push({ channel: "ntfy", ok: ntfyCode >= 200 && ntfyCode < 300, status: ntfyCode });
    }

    var botToken = String(data.telegramBotToken || "").trim();
    var chatId = String(data.telegramChatId || "").trim();
    if (botToken && chatId) {
      var tgRes = UrlFetchApp.fetch("https://api.telegram.org/bot" + encodeURIComponent(botToken) + "/sendMessage", {
        method: "post",
        contentType: "application/json; charset=utf-8",
        payload: JSON.stringify({ chat_id: chatId, text: title + "\\n\\n" + message }),
        muteHttpExceptions: true
      });
      var tgCode = tgRes.getResponseCode();
      results.push({ channel: "telegram", ok: tgCode >= 200 && tgCode < 300, status: tgCode });
    }

    var anyOk = results.some(function (r) { return r.ok; });
    return ContentService.createTextOutput(JSON.stringify({ ok: results.length > 0 && anyOk, results: results }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;

  window.pwaNotify = {
    init: initPwa,
    triggerNativeInstall,
    canNativeInstall: () => Boolean(deferredInstallPrompt),
    isStandalone: isRunningStandalone,
    isIos: isIosDevice,
    isSecureOrigin: isSecureOriginForSw,
    showDeviceNotification,
    sendViaRelay,
    sendNtfyPush,
    sendTelegramPush,
    dispatchExternalAlert,
    RELAY_SCRIPT_TEMPLATE,
  };
})();
