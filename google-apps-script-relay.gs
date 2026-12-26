/**
 * TRẠM CHUYỂN TIẾP THÔNG BÁO MIỄN PHÍ CHO "SỔ LỚP HỌC" (Google Apps Script)
 * --------------------------------------------------------------------------
 * Cách triển khai (mất 1 phút, miễn phí 100%):
 * 1. Vào https://script.google.com -> bấm "New project" (Dự án mới).
 * 2. Xóa hết code mẫu, dán toàn bộ đoạn code này vào -> bấm Lưu (Ctrl+S).
 * 3. Bấm "Deploy" (Triển khai) -> "New deployment" (Tùy chọn triển khai mới).
 * 4. Chọn loại: "Web app" (Ứng dụng web):
 *    - Execute as (Thực thi dưới tên): Me (Tôi)
 *    - Who has access (Ai có quyền truy cập): Anyone (Bất kỳ ai)
 * 5. Bấm "Deploy", cấp quyền cho tài khoản Google của bạn -> Copy URL Web app
 *    (dạng https://script.google.com/macros/s/.../exec) dán vào mục
 *    "Cài đặt lớp học -> tab App & Thông báo PH" trên web Sổ Lớp Học!
 */

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, service: "So Lop Hoc Push Relay" })
  ).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    var data = JSON.parse(raw);
    var title = String(data.title || "Sổ Lớp Học");
    var message = String(data.message || "");
    var urgent = Boolean(data.urgent);
    var clickUrl = String(data.clickUrl || "");
    var results = [];

    // 1. Gửi đẩy sang ứng dụng ntfy (đổ chuông ngay trên màn hình khóa iPhone & Android)
    var topic = String(data.ntfyTopic || "")
      .trim()
      .replace(/^https?:\/\/ntfy\.sh\//i, "")
      .replace(/[^a-zA-Z0-9_-]/g, "");

    if (topic) {
      var ntfyPayload = {
        topic: topic,
        title: title,
        message: message || title,
        priority: urgent ? 4 : 3,
        tags: urgent ? ["warning", "bell"] : ["books", "white_check_mark"],
      };
      if (clickUrl) ntfyPayload.click = clickUrl;

      var ntfyRes = UrlFetchApp.fetch("https://ntfy.sh", {
        method: "post",
        contentType: "application/json; charset=utf-8",
        payload: JSON.stringify(ntfyPayload),
        muteHttpExceptions: true,
      });
      var ntfyCode = ntfyRes.getResponseCode();
      results.push({
        channel: "ntfy",
        ok: ntfyCode >= 200 && ntfyCode < 300,
        status: ntfyCode,
        detail: ntfyCode >= 200 && ntfyCode < 300 ? "sent" : ntfyRes.getContentText().slice(0, 200),
      });
    }

    // 2. Gửi đẩy sang Telegram Bot (nhóm Phụ huynh & Giáo viên)
    var botToken = String(data.telegramBotToken || "").trim();
    var chatId = String(data.telegramChatId || "").trim();
    if (botToken && chatId) {
      var tgUrl = "https://api.telegram.org/bot" + encodeURIComponent(botToken) + "/sendMessage";
      var tgRes = UrlFetchApp.fetch(tgUrl, {
        method: "post",
        contentType: "application/json; charset=utf-8",
        payload: JSON.stringify({
          chat_id: chatId,
          text: title + "\n\n" + message,
        }),
        muteHttpExceptions: true,
      });
      var tgCode = tgRes.getResponseCode();
      results.push({
        channel: "telegram",
        ok: tgCode >= 200 && tgCode < 300,
        status: tgCode,
        detail: tgCode >= 200 && tgCode < 300 ? "sent" : tgRes.getContentText().slice(0, 200),
      });
    }

    var anyOk = results.some(function (r) { return r.ok; });
    return ContentService.createTextOutput(
      JSON.stringify({
        ok: results.length > 0 && anyOk,
        results: results,
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err && err.message ? err.message : err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
