/**
 * Dữ liệu mẫu khởi tạo sát với Sổ Lớp Học của bạn (Toán 9 · Phạm Hoàng My)
 */

window.createSeedData = function createSeedData() {
  return {
    settings: {
      studentShortName: "My",
      studentFullName: "Phạm Hoàng My",
      subject: "Toán 9",
      passwords: {
        teacher: "gv123",
        parent: "ph123",
        student: "hs123",
      },
      displayNames: {
        teacher: "Giáo viên",
        parent: "Phụ huynh",
      },
      pricePerLesson: 200000,
      theme: {
        preset: "classic",
        customAccent: "",
        paper: "lined",
        fxEnabled: true,
      },
      alerts: {
        notifyOnSubmit: true,
        notifyOnLate: true,
        notifyOnOverdue: true,
        relayUrl: "",
        ntfyTopic: "",
        telegramBotToken: "",
        telegramChatId: "",
      },
      gemini: {
        apiKey: "",
        model: "gemini-helium",
        autoGrade: true,
        customPrompt:
          "Chấm chi tiết từng bước giải Toán, chú ý điều kiện và kết luận. Lời nhận xét nhẹ nhàng, khích lệ học sinh tiến bộ.",
        demoFallback: true,
      },
      settledMonths: {},
      monthlyExtras: {},
      formulaBank: [],
    },

    lessons: [
      // ====== THÁNG 12/2026 (4 buổi) ======
      {
        id: "ls-2026-12-12",
        monthKey: "2026-12",
        title: "ÔN TẬP CHUYÊN ĐỀ VECTƠ",
        type: "official",
        date: "2026-12-12",
        time: "15:00–17:00",
        mode: "Online",
        attended: true,
        content:
          "A. HỆ THỐNG KIẾN THỨC (75 phút)\n" +
          "1. Khái niệm vectơ, hai vectơ bằng nhau, cùng phương và cùng hướng (20 phút).\n" +
          "2. Tổng, hiệu hai vectơ, tích của vectơ với một số và biểu diễn vectơ (25 phút).\n" +
          "3. Tọa độ vectơ, tọa độ điểm và các phép toán vectơ trong mặt phẳng (30 phút).\n" +
          "B. LUYỆN TẬP TỔNG HỢP (30 phút)\n" +
          "Tìm tọa độ, tính tích vô hướng, xác định góc hoặc chứng minh vuông góc.\n" +
          "C. KIỂM TRA NHANH VÀ CHỮA BÀI (15 phút)\n" +
          "Phân biệt điều kiện cùng phương và vuông góc. Chữa các lỗi tính toán thường gặp.",
        links: {
          doc: "https://drive.google.com/",
          classroom: "https://meet.google.com/",
          video: "",
          problem: "https://drive.google.com/",
        },
        homework: {
          text:
            "Bài 1: Cho A(1; -2), B(3; 2), C(-1; 4). Tính tọa độ vectơ AB, AC và tích vô hướng AB·AC.\n" +
            "Bài 2: Tìm m để hai vectơ u = (2; m - 1) và v = (3; -6) vuông góc với nhau.\n" +
            "Bài 3: Tính góc giữa hai vectơ a = (1; 2) và b = (3; -1).",
          dueDate: "2026-12-15T21:00",
          totalTasks: 3,
          rubric:
            "Bài 1 (4đ): AB = (2; 4), AC = (-2; 6), AB·AC = 2(-2) + 4(6) = 20.\n" +
            "Bài 2 (3đ): Điều kiện vuông góc u·v = 0 => 2·3 + (m-1)(-6) = 0 => 6 - 6m + 6 = 0 => m = 2.\n" +
            "Bài 3 (3đ): a·b = 1·3 + 2(-1) = 1; |a| = căn 5, |b| = căn 10 => cos(a,b) = 1 / (5 căn 2) = căn 2 / 10 => góc ≈ 81.87 độ.",
          rubricImages: [],
        },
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
      },
      {
        id: "ls-2026-12-09",
        monthKey: "2026-12",
        title: "BÀI 11. TÍCH VÔ HƯỚNG CỦA HAI VECTƠ (tiếp theo)",
        type: "official",
        date: "2026-12-09",
        time: "20:00–22:00",
        mode: "Online",
        attended: true,
        content:
          "A. CHỮA BÀI VÀ ÔN KIẾN THỨC (15 phút)\n" +
          "Chữa các câu còn vướng trong phần trắc nghiệm và câu 1–5 phần đúng/sai. Nhắc lại công thức tích vô hướng và điều kiện vuông góc.\n" +
          "B. PHÂN LOẠI VÀ PHƯƠNG PHÁP GIẢI BÀI TẬP\n" +
          "Dạng 2: Biểu thức tọa độ của tích vô hướng (50 phút). Tính tích vô hướng, xác định góc và dùng điều kiện vuông góc để tìm tọa độ hoặc tham số.\n" +
          "Dạng 3: Toán thực tế (40 phút). Tính công của lực từ độ lớn lực, độ dịch chuyển và góc. Luyện bài tìm góc khi biết tích vô hướng và độ dài hai vectơ.\n" +
          "C. LUYỆN TẬP (15 phút)\n" +
          "Làm một câu tọa độ và một câu thực tế, chữa cách xác định góc và đổi đơn vị.",
        links: {
          doc: "https://drive.google.com/",
          classroom: "https://meet.google.com/",
          video: "",
          problem: "https://drive.google.com/",
        },
        homework: {
          text: "Hoàn thành phiếu bài tập Dạng 2 (câu 1–6) và Dạng 3 toán thực tế tính công của lực (câu 7–8).",
          dueDate: "2026-12-11T21:00",
          totalTasks: 8,
          rubric:
            "Câu 1–6: Áp dụng đúng công thức x1*x2 + y1*y2. Câu 7: A = F·d·cos(alpha), lưu ý đổi đơn vị sang mét và Jun.",
          rubricImages: [],
        },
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
      },
      {
        id: "ls-2026-12-05",
        monthKey: "2026-12",
        title: "BÀI 11. TÍCH VÔ HƯỚNG CỦA HAI VECTƠ",
        type: "official",
        date: "2026-12-05",
        time: "15:00–17:00",
        mode: "Online",
        attended: true,
        content:
          "A. LÝ THUYẾT TRỌNG TÂM (40 phút)\n" +
          "1. Góc giữa hai vectơ và cách dựng chung gốc.\n" +
          "2. Định nghĩa tích vô hướng a·b = |a|·|b|·cos(a, b) và các tính chất.\n" +
          "B. BÀI TẬP ÁP DỤNG (65 phút)\n" +
          "Tính tích vô hướng trong tam giác đều, tam giác vuông và hình vuông.\n" +
          "C. TỔNG KẾT & GIAO BÀI (15 phút)",
        links: {
          doc: "https://drive.google.com/",
          classroom: "https://meet.google.com/",
          video: "https://drive.google.com/",
          problem: "https://drive.google.com/",
        },
        homework: {
          text: "Làm bài 1–10 phần trắc nghiệm và 2 bài tự luận tính tích vô hướng trong tam giác vuông ABC vuông tại A.",
          dueDate: "2026-12-08T21:00",
          totalTasks: 12,
          rubric:
            "Trắc nghiệm 10 câu (6đ), Tự luận 2 câu (4đ): chú ý xác định đúng góc giữa BA và BC là góc B, còn giữa AB và BC là 180° - B.",
          rubricImages: [],
        },
        evaluation: {
          approved: false,
          score: "",
          completion: "",
          attitude: 95,
          comment: "",
          sharedAiDetails: null,
          updatedAt: null,
        },
        comments: [
          {
            id: "cmt-1",
            role: "student",
            author: "Phạm Hoàng My",
            text: "Cô/thầy ơi con vừa nộp lại Lần 2 bài tự luận câu 2 rồi ạ!",
            createdAt: "2026-12-10T21:59:00",
          },
        ],
      },
      {
        id: "ls-2026-12-02",
        monthKey: "2026-12",
        title: "BÀI 10. VECTƠ TRONG MẶT PHẲNG TỌA ĐỘ (Buổi 2)",
        type: "official",
        date: "2026-12-02",
        time: "20:00–22:00",
        mode: "Online",
        attended: true,
        content:
          "A. CHỮA BTVN BUỔI 1 (20 phút)\n" +
          "B. TỌA ĐỘ TRUNG ĐIỂM & TRỌNG TÂM TAM GIÁC (55 phút)\n" +
          "Áp dụng công thức tìm đỉnh thứ 4 của hình bình hành và xét 3 điểm thẳng hàng.\n" +
          "C. LUYỆN TẬP NHANH (45 phút)",
        links: {
          doc: "https://drive.google.com/",
          classroom: "https://meet.google.com/",
          video: "https://drive.google.com/",
          problem: "https://drive.google.com/",
        },
        homework: {
          text: "Hoàn thành 10 câu tự luận cơ bản về tọa độ trung điểm và trọng tâm.",
          dueDate: "2026-12-04T21:00",
          rubric: "",
          rubricImages: [],
        },
        evaluation: {
          approved: true,
          score: 9,
          completion: "9/10",
          attitude: 100,
          comment:
            "My nắm rất vững công thức tọa độ trung điểm và trọng tâm, trình bày mạch lạc. Chỉ cần chú ý kiểm tra lại dấu trừ khi tính tọa độ vectơ ở câu cuối.",
          sharedAiDetails: null,
          updatedAt: "2026-12-05T10:15:00",
        },
        comments: [],
      },

      // ====== THÁNG 11/2026 (2 buổi mẫu) ======
      {
        id: "ls-2026-11-28",
        monthKey: "2026-11",
        title: "BÀI 10. VECTƠ TRONG MẶT PHẲNG TỌA ĐỘ (Buổi 1)",
        type: "official",
        date: "2026-11-28",
        time: "15:00–17:00",
        mode: "Online",
        attended: true,
        content:
          "A. HỆ TRỤC TỌA ĐỘ Oxy (35 phút)\n" +
          "B. TỌA ĐỘ CỦA VECTƠ VÀ CỦA ĐIỂM (50 phút)\n" +
          "C. CÁC PHÉP TOÁN CỘNG, TRỪ, NHÂN VECTƠ THEO TỌA ĐỘ (35 phút)",
        links: { doc: "https://drive.google.com/", classroom: "https://meet.google.com/", video: "", problem: "" },
        homework: {
          text: "Làm bài 1 đến bài 8 phiếu Bài 10 (Buổi 1).",
          dueDate: "2026-12-01T21:00",
          rubric: "",
          rubricImages: [],
        },
        evaluation: {
          approved: true,
          score: 8.5,
          completion: "8/8",
          attitude: 95,
          comment: "Hoàn thành đủ bài, hiểu bài nhanh. Cần nộp đúng hạn hơn nhé con.",
          sharedAiDetails: null,
          updatedAt: "2026-12-04T09:00:00",
        },
        comments: [],
      },
      {
        id: "ls-2026-11-26",
        monthKey: "2026-11",
        title: "BÀI 9. TÍCH CỦA MỘT VECTƠ VỚI MỘT SỐ",
        type: "official",
        date: "2026-11-26",
        time: "20:00–22:00",
        mode: "Online",
        attended: true,
        content:
          "A. ĐỊNH NGHĨA & TÍNH CHẤT PHÉP NHÂN VECTƠ VỚI MỘT SỐ\n" +
          "B. ĐIỀU KIỆN HAI VECTƠ CÙNG PHƯƠNG & 3 ĐIỂM THẲNG HÀNG\n" +
          "C. BIỂU DIỄN MỘT VECTƠ THEO HAI VECTƠ KHÔNG CÙNG PHƯƠNG",
        links: { doc: "https://drive.google.com/", classroom: "https://meet.google.com/", video: "", problem: "" },
        homework: {
          text: "Làm bài tập chứng minh 3 điểm thẳng hàng (câu 1–6).",
          dueDate: "2026-11-28T14:00",
          rubric: "",
          rubricImages: [],
        },
        evaluation: {
          approved: true,
          score: 8.8,
          completion: "6/6",
          attitude: 100,
          comment: "Tư duy phân tích vectơ tốt, chủ động hỏi lại chỗ chưa hiểu.",
          sharedAiDetails: null,
          updatedAt: "2026-11-29T18:00:00",
        },
        comments: [],
      },

      // ====== THÁNG 10/2026 (1 buổi mẫu) ======
      {
        id: "ls-2026-10-18",
        monthKey: "2026-10",
        title: "BÀI 7. TỔNG VÀ HIỆU CỦA HAI VECTƠ",
        type: "official",
        date: "2026-10-18",
        time: "15:00–17:00",
        mode: "Online",
        attended: true,
        content:
          "A. QUY TẮC BA ĐIỂM & QUY TẮC HÌNH BÌNH HÀNH\n" +
          "B. HIỆU HAI VECTƠ & QUY TẮC TRỪ\n" +
          "C. BÀI TẬP CHỨNG MINH ĐẲNG THỨC VECTƠ",
        links: { doc: "https://drive.google.com/", classroom: "https://meet.google.com/", video: "", problem: "" },
        homework: { text: "Chứng minh 5 đẳng thức vectơ trong phiếu bài tập.", dueDate: "", rubric: "", rubricImages: [] },
        evaluation: {
          approved: true,
          score: 9.2,
          completion: "5/5",
          attitude: 100,
          comment: "Làm bài rất chắc tay, nắm rõ quy tắc chèn điểm.",
          sharedAiDetails: null,
          updatedAt: "2026-10-20T19:00:00",
        },
        comments: [],
      },

      // ====== THÁNG 9/2026 (1 buổi mẫu) ======
      {
        id: "ls-2026-09-20",
        monthKey: "2026-09",
        title: "BÀI 1. KHÁI NIỆM VECTƠ & CÁC ĐỊNH NGHĨA CƠ BẢN",
        type: "official",
        date: "2026-09-20",
        time: "15:00–17:00",
        mode: "Online",
        attended: true,
        content:
          "A. GIỚI THIỆU CHƯƠNG TRÌNH & PHƯƠNG PHÁP HỌC\n" +
          "B. KHÁI NIỆM VECTƠ, GIÁ, PHƯƠNG, HƯỚNG, ĐỘ DÀI VECTƠ\n" +
          "C. HAI VECTƠ BẰNG NHAU & VECTƠ KHÔNG",
        links: { doc: "https://drive.google.com/", classroom: "https://meet.google.com/", video: "", problem: "" },
        homework: { text: "Ôn lại định nghĩa và làm 10 câu nhận biết trên phiếu.", dueDate: "", rubric: "", rubricImages: [] },
        evaluation: {
          approved: true,
          score: 9.5,
          completion: "10/10",
          attitude: 100,
          comment: "Khởi đầu rất tốt, tiếp thu nhanh và ghi chép cẩn thận.",
          sharedAiDetails: null,
          updatedAt: "2026-09-22T20:00:00",
        },
        comments: [],
      },
    ],

    // Danh sách bài học sinh đã nộp (mỗi lần nộp là 1 bản ghi)
    submissions: [
      {
        id: "sub-demo-1",
        lessonId: "ls-2026-12-05",
        attempt: 1,
        studentName: "Phạm Hoàng My",
        submittedAt: "2026-12-06T23:30:07",
        progressDay: "2026-12-06",
        doneCount: 9,
        totalTasks: 12,
        progressPercent: 75,
        isLate: false,
        note: "Con nộp phần trắc nghiệm câu 1–10 và câu 1 tự luận trước ạ.",
        images: [],
        aiStatus: "done", // idle | grading | done | error
        reviewStatus: "pending", // pending | approved | dismissed
        aiResult: {
          isDemo: true,
          model: "gemini-helium",
          gradedAt: "2026-12-06T23:30:14",
          suggestedScore: 8.5,
          completionRatio: "11/12",
          handwritingNote: "Bài trình bày rõ ràng, các bước biến đổi mạch lạc.",
          summary:
            "Học sinh làm tốt toàn bộ 10 câu trắc nghiệm và câu 1 tự luận. Riêng câu 2 tự luận có nhầm góc giữa hai vectơ AB và BC (cần xác định là 180° − góc B thay vì góc B).",
          items: [
            {
              question: "Phần Trắc nghiệm (Câu 1–10)",
              status: "correct",
              feedback: "Đúng 9/10 câu, chỉ nhầm dấu ở câu 8 khi áp dụng cos(120°) = -1/2.",
              correction: "Câu 8: cos(120°) = -1/2 nên tích vô hướng mang dấu âm.",
            },
            {
              question: "Tự luận Câu 1",
              status: "correct",
              feedback: "Tính chính xác tích vô hướng AB·AC = 0 do tam giác vuông tại A.",
              correction: "",
            },
            {
              question: "Tự luận Câu 2",
              status: "partial",
              feedback: "Đặt đúng độ dài cạnh nhưng nhầm góc (AB, BC) bằng góc B.",
              correction: "Đổi AB = -BA để đưa về chung gốc B: AB·BC = -BA·BC = -|BA|·|BC|·cos(B).",
            },
          ],
        },
      },
      {
        id: "sub-demo-2",
        lessonId: "ls-2026-12-05",
        attempt: 2,
        studentName: "Phạm Hoàng My",
        submittedAt: "2026-12-10T21:58:04",
        progressDay: "2026-12-10",
        doneCount: 12,
        totalTasks: 12,
        progressPercent: 100,
        isLate: true,
        note: "Con đã sửa lại góc (AB, BC) ở câu 2 tự luận: AB·BC = -BA·BC = -a·c·cos(B) ạ.",
        images: [],
        aiStatus: "done",
        reviewStatus: "pending",
        aiResult: {
          isDemo: true,
          model: "gemini-helium",
          gradedAt: "2026-12-10T21:58:12",
          suggestedScore: 9.5,
          completionRatio: "12/12",
          handwritingNote: "Trình bày đầy đủ, sửa đúng trọng tâm lỗi sai của Lần 1.",
          summary:
            "Ở lần nộp lại này, học sinh đã khắc phục hoàn toàn lỗi xác định góc giữa hai vectơ không chung gốc và hoàn thành trọn vẹn 12/12 câu.",
          items: [
            {
              question: "Tự luận Câu 2 (Nộp lại)",
              status: "correct",
              feedback: "Đưa về chung gốc B chuẩn xác, kết quả cuối cùng đúng.",
              correction: "",
            },
          ],
        },
      },
    ],

    notifications: [
      {
        id: "ntf-1",
        lessonId: "ls-2026-12-05",
        monthKey: "2026-12",
        kind: "late",
        recipients: ["teacher", "parent"],
        message: "⚠️ Phạm Hoàng My đã nộp bài muộn Lần 2 — buổi 5/12/2026 · BÀI 11. TÍCH VÔ HƯỚNG CỦA HAI VECTƠ (nộp muộn)",
        createdAt: "2026-12-10T21:58:04",
        read: false,
      },
      {
        id: "ntf-2",
        lessonId: "ls-2026-12-05",
        monthKey: "2026-12",
        kind: "submitted",
        recipients: ["teacher", "parent"],
        message: "✅ Phạm Hoàng My đã nộp bài Lần 1 — buổi 5/12/2026 · BÀI 11. TÍCH VÔ HƯỚNG CỦA HAI VECTƠ (đúng hạn)",
        createdAt: "2026-12-06T23:30:07",
        read: false,
      },
      {
        id: "ntf-3",
        lessonId: "ls-2026-11-28",
        monthKey: "2026-11",
        kind: "late",
        recipients: ["teacher", "parent"],
        message: "⚠️ Phạm Hoàng My đã nộp bài muộn — buổi 28/11/2026 · BÀI 10. VECTƠ TRONG MẶT PHẲNG TỌA ĐỘ (Buổi 1) (nộp muộn)",
        createdAt: "2026-12-03T20:52:42",
        read: true,
      },
      {
        id: "ntf-4",
        lessonId: "ls-2026-11-26",
        monthKey: "2026-11",
        kind: "late",
        recipients: ["teacher", "parent"],
        message: "⚠️ Phạm Hoàng My đã nộp bài muộn — buổi 26/11/2026 · BÀI 9. TÍCH CỦA MỘT VECTƠ VỚI MỘT SỐ (nộp muộn)",
        createdAt: "2026-12-03T20:49:17",
        read: true,
      },
    ],
  };
};
