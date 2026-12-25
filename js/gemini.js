/**
 * MODULE CHẤM BÀI TỰ ĐỘNG BẰNG GEMINI AI (Phương án 2A)
 * - Gọi trực tiếp REST API chính thức của Google Gemini từ trình duyệt.
 * - Hỗ trợ Multimodal (đọc ảnh chụp vở viết tay, công thức Toán, ảnh đề/đáp án mẫu).
 * - Trả về bản chấm nháp có cấu trúc JSON rõ ràng để Giáo viên kiểm duyệt trước khi công bố.
 */

(function () {
  function extractBase64Parts(dataUrl) {
    const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || "");
    if (!match) return null;
    return { mimeType: match[1], data: match[2] };
  }

  function safeParseGeminiJson(rawText) {
    if (!rawText) throw new Error("Gemini không trả về nội dung.");
    let cleaned = rawText.trim();
    // Bóc bỏ markdown code fence nếu có
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    try {
      return JSON.parse(cleaned);
    } catch (_) {
      // Thử tìm khối JSON đầu tiên
      const firstBrace = cleaned.indexOf("{");
      const lastBrace = cleaned.lastIndexOf("}");
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      }
      throw new Error("Không đọc được định dạng JSON từ phản hồi của Gemini.");
    }
  }

  function normalizeGradeResult(parsed, modelName, isDemo = false) {
    let score = Number(parsed.suggestedScore);
    if (Number.isNaN(score)) score = 0;
    score = Math.max(0, Math.min(10, Math.round(score * 4) / 4)); // làm tròn 0.25

    const items = Array.isArray(parsed.items)
      ? parsed.items.map((it, i) => {
          const st = ["correct", "partial", "wrong"].includes(it.status)
            ? it.status
            : "partial";
          return {
            question: String(it.question || `Câu ${i + 1}`),
            status: st,
            feedback: String(it.feedback || ""),
            correction: String(it.correction || ""),
          };
        })
      : [];

    return {
      isDemo,
      model: modelName,
      gradedAt: new Date().toISOString(),
      suggestedScore: score,
      completionRatio: String(parsed.completionRatio || ""),
      handwritingNote: String(parsed.handwritingNote || ""),
      summary: String(parsed.summary || ""),
      items,
    };
  }

  /**
   * Tự động tải danh sách model generateContent khả dụng từ API Key của người dùng
   */
  async function listAvailableModels(apiKey) {
    const key = (apiKey || "").trim();
    if (!key) throw new Error("Vui lòng nhập Gemini API Key trước.");

    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
      key
    )}&pageSize=100`;
    const res = await fetch(url);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Lỗi tải danh sách model (HTTP ${res.status})`);
    }

    const models = (data.models || [])
      .filter((m) => {
        const methods = m.supportedGenerationMethods || [];
        const id = (m.name || "").replace(/^models\//, "").toLowerCase();
        if (!methods.includes("generateContent")) return false;
        if (!id.startsWith("gemini-")) return false;
        if (/(embedding|tts|image|live|audio|veo|aqa|robotics)/.test(id)) return false;
        return true;
      })
      .map((m) => ({
        id: (m.name || "").replace(/^models\//, ""),
        displayName: m.displayName || (m.name || "").replace(/^models\//, ""),
      }));

    // Sắp xếp ưu tiên Helium, Neon, Hydrogen, Carbon, 3.8 lên trên
    const rank = (id) => {
      if (id === "gemini-helium") return 1;
      if (id === "gemini-4-hydrogen") return 2;
      if (id === "gemini-4-neon") return 3;
      if (id === "gemini-4-carbon") return 4;
      if (id.includes("helium")) return 5;
      if (id.includes("neon")) return 6;
      if (id.includes("hydrogen")) return 7;
      if (id.includes("carbon")) return 8;
      if (id.includes("gemini-3")) return 9;
      if (id.includes("gemini-2.5")) return 10;
      return 20;
    };
    models.sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
    return models;
  }

  /**
   * Kiểm tra kết nối API Key trong mục Cài đặt
   */
  async function testGeminiConnection(apiKey, model = "gemini-helium") {
    const key = (apiKey || "").trim();
    if (!key) throw new Error("Vui lòng nhập Gemini API Key trước.");

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(key)}`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: "Trả lời ngắn đúng 1 câu bằng tiếng Việt: Kết nối thành công." }] }],
        generationConfig: { maxOutputTokens: 40, temperature: 0 },
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `Lỗi HTTP ${res.status}`;
      throw new Error(msg);
    }
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || "OK";
    return reply.trim();
  }

  /**
   * Gọi Gemini AI chấm bài làm của học sinh (trả về bản nháp chờ giáo viên duyệt)
   */
  async function gradeSubmissionWithGemini({ lesson, submission, settings, extraInstruction = "" }) {
    const geminiCfg = settings?.gemini || {};
    const apiKey = (geminiCfg.apiKey || "").trim();
    const model = geminiCfg.model || "gemini-helium";

    // Nếu chưa có API Key và bật chế độ Demo -> chạy mô phỏng để user trải nghiệm trọn luồng
    if (!apiKey) {
      if (geminiCfg.demoFallback !== false) {
        return await runDemoGrading({ lesson, submission, model });
      }
      throw new Error("Chưa nhập Gemini API Key trong Cài đặt lớp học.");
    }

    const parts = [];

    const promptLines = [
      "Bạn là trợ lý chấm bài chuyên nghiệp cho gia sư dạy kèm tại Việt Nam.",
      `Môn học: ${settings?.subject || "Toán"}. Học sinh: ${settings?.studentFullName || "Học sinh"}.`,
      `Tiêu đề buổi học: ${lesson.title || ""}`,
      lesson.content ? `Nội dung buổi học:\n${lesson.content}` : "",
      lesson.homework?.text ? `Đề bài tập về nhà:\n${lesson.homework.text}` : "",
      lesson.homework?.rubric
        ? `Đáp án mẫu / Biểu điểm của giáo viên (ưu tiên bám sát tuyệt đối):\n${lesson.homework.rubric}`
        : "Giáo viên chưa nhập đáp án mẫu: hãy tự giải kiểm chứng thật cẩn thận từng bước trước khi chấm.",
      geminiCfg.customPrompt ? `Phong cách chấm riêng của giáo viên: ${geminiCfg.customPrompt}` : "",
      extraInstruction ? `Lưu ý thêm cho lần chấm lại này: ${extraInstruction}` : "",
      submission.note ? `Lời giải / Ghi chú học sinh nhập kèm:\n${submission.note}` : "",
      "",
      "YÊU CẦU ĐẦU RA:",
      "- Trả về DUY NHẤT một đối tượng JSON hợp lệ (không thêm chữ thừa ngoài JSON) theo đúng cấu trúc sau:",
      `{
  "suggestedScore": 8.5,
  "completionRatio": "8/10",
  "handwritingNote": "Nhận xét ngắn về chữ viết/trình bày (nếu có ảnh) hoặc độ rõ ràng của bài làm.",
  "summary": "Nhận xét tổng quan ngắn gọn (2-4 câu) bằng tiếng Việt, thân thiện, có tính sư phạm để giáo viên có thể dùng nhận xét học sinh.",
  "items": [
    {
      "question": "Tên câu/bài (VD: Bài 1, Câu 2a...)",
      "status": "correct | partial | wrong",
      "feedback": "Nhận xét cụ thể học sinh làm đúng/sai ở bước nào.",
      "correction": "Cách sửa hoặc đáp số đúng ngắn gọn (để trống nếu đã làm đúng hoàn toàn)."
    }
  ]
}`,
      "- Nếu ảnh bị mờ hoặc khó đọc một chỗ nào đó, hãy ghi rõ trong handwritingNote/feedback để giáo viên kiểm tra lại, tuyệt đối không bịa ra phép tính học sinh không viết.",
    ].filter(Boolean);

    parts.push({ text: promptLines.join("\n\n") });

    // Đính kèm ảnh đề bài / đáp án mẫu của GV (nếu có)
    const rubricImgs = lesson.homework?.rubricImages || [];
    if (rubricImgs.length > 0) {
      parts.push({ text: "Dưới đây là ảnh ĐỀ BÀI / ĐÁP ÁN MẪU do giáo viên cung cấp:" });
      rubricImgs.forEach((img) => {
        const b64 = extractBase64Parts(img.dataUrl);
        if (b64) {
          parts.push({ inline_data: { mime_type: b64.mimeType, data: b64.data } });
        }
      });
    }

    // Đính kèm ảnh bài làm viết tay của học sinh
    const studentImgs = submission.images || [];
    if (studentImgs.length > 0) {
      parts.push({ text: "Dưới đây là ảnh BÀI LÀM CỦA HỌC SINH cần chấm:" });
      studentImgs.forEach((img) => {
        const b64 = extractBase64Parts(img.dataUrl);
        if (b64) {
          parts.push({ inline_data: { mime_type: b64.mimeType, data: b64.data } });
        }
      });
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = data?.error?.message || `Lỗi gọi Gemini API (HTTP ${res.status})`;
      throw new Error(errMsg);
    }

    const textOut = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = safeParseGeminiJson(textOut);
    return normalizeGradeResult(parsed, model, false);
  }

  /**
   * Chế độ mô phỏng khi chưa nhập API Key để dễ test giao diện duyệt bài
   */
  async function runDemoGrading({ lesson, submission, model }) {
    await new Promise((r) => setTimeout(r, 1200));
    const imgCount = (submission.images || []).length;
    const hasText = Boolean((submission.note || "").trim());

    return normalizeGradeResult(
      {
        suggestedScore: 8.5,
        completionRatio: imgCount > 0 ? `${Math.min(imgCount * 3, 9)}/10` : "2/3",
        handwritingNote:
          imgCount > 0
            ? `[Chế độ Demo — Chưa có API Key] Đã nhận ${imgCount} ảnh bài làm. Nhập Gemini API Key trong Cài đặt để AI đọc ảnh viết tay thật.`
            : "[Chế độ Demo — Chưa có API Key] Đã nhận bài làm dạng chữ. Nhập Gemini API Key trong Cài đặt để chấm thực tế.",
        summary: `Bản chấm mô phỏng cho "${lesson.title}": Học sinh có ý thức hoàn thành bài${
          hasText ? " và có ghi chú rõ ràng" : ""
        }. Cần kiểm tra kỹ dấu khi biến đổi tọa độ và ghi đầy đủ kết luận ở câu cuối.`,
        items: [
          {
            question: "Phần 1 · Áp dụng công thức cơ bản",
            status: "correct",
            feedback: "Nắm chắc công thức và thay số đúng quy trình.",
            correction: "",
          },
          {
            question: "Phần 2 · Biến đổi & tính toán",
            status: "partial",
            feedback: "Hướng giải đúng nhưng cần rà soát lại dấu ở bước rút gọn cuối cùng.",
            correction: "Kiểm tra lại phép nhân hai số âm và viết rõ bước trung gian.",
          },
        ],
      },
      `${model} (Demo)`,
      true
    );
  }

  window.geminiGrader = {
    listAvailableModels,
    testConnection: testGeminiConnection,
    gradeSubmission: gradeSubmissionWithGemini,
  };
})();
