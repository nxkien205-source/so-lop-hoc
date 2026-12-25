# Sổ Lớp Học · Nhật Ký Gia Sư, App Phụ Huynh & Chấm Bài AI

Ứng dụng web & PWA (HTML/CSS/JS thuần, không cần bước build) mô phỏng cuốn sổ mở 2 trang dành cho **Giáo viên**, **Phụ huynh** và **Học sinh**, hỗ trợ:

- 🎨 **Kho 24 giao diện & hiệu ứng trang trí nền**:
  - **6 Cơ bản**: Giấy cổ điển, Xanh học thuật, Hồng phấn, Tím dịu mắt, Nắng thu ấm, Tối ban đêm.
  - **6 Lễ hội & Ngày lễ Việt Nam**: 🎄 Giáng Sinh (tuyết rơi nhẹ), 🧧 Tết Nguyên Đán (hoa mai/đào), 🥮 Tết Trung Thu (đêm trăng sao), 🇻🇳 Quốc Khánh 2/9 & 30/4, 💐 Nhà Giáo VN 20/11, 🪷 Ngày 8/3 & 20/10.
  - **12 Cung Hoàng Đạo**: Đủ 12 cung từ ♈ Bạch Dương đến ♓ Song Ngư (tự động đổi linh vật trên thanh tiêu đề và màu thanh trạng thái điện thoại).
  - Tự chọn màu chủ đạo bất kỳ, 4 kiểu nền giấy (kẻ ngang, chấm bi, ô ly, trơn) và nút bật/tắt hiệu ứng nền.
- 🔔 **Thông báo thông minh cho Giáo viên & Phụ huynh**:
  - Tự động báo ngay cho **Giáo viên & Phụ huynh** khi học sinh **nộp bài đúng hạn** hoặc **nộp bài muộn** (ghi rõ muộn bao nhiêu phút/giờ/ngày).
  - **Thanh cảnh báo bài tập quá hạn chưa nộp** ngay đầu trang + tự động kiểm tra bài chưa nộp mỗi ngày khi mở App.
  - Bộ lọc thông báo theo nhóm (*Tất cả*, *Nộp bài*, *⚠️ Muộn / Chưa nộp*, *Điểm & Học phí*).
- 📲 **Cài thành App trên điện thoại (PWA) + Thông báo đẩy khi tắt màn hình**:
  - Có sẵn `manifest.webmanifest`, `sw.js` (Service Worker) và nút **📲 Cài App** để Phụ huynh cài thành ứng dụng ngay trên màn hình chính iPhone / Android.
  - Hỗ trợ đẩy cảnh báo tức thì về điện thoại Phụ huynh & Giáo viên kể cả khi đóng app qua **Ứng dụng ntfy (miễn phí, không cần tạo tài khoản)** hoặc **Telegram Bot**.
- ✨ **Chấm bài tự động bằng Gemini AI (2A)** theo cơ chế **Chờ giáo viên duyệt**.
- ☁️ **Đồng bộ Cloud Firebase Firestore miễn phí (1B)** kèm **Chế độ Cục bộ (Local Mode)** chạy thử ngay.

---

## 1. Tài khoản mặc định để dùng thử
- **Giáo viên**: `gv123`
- **Phụ huynh**: `ph123`
- **Học sinh**: `hs123`

---

## 2. Hướng dẫn cài App & nhận thông báo trên điện thoại cho Phụ huynh
1. Đẩy thư mục `so-lop-hoc` lên **GitHub Pages** (hoặc HTTPS) để kích hoạt đầy đủ tính năng cài App PWA & Service Worker.
2. **Cách cài App Sổ Lớp Học**:
   - **Android (Chrome)**: Mở link web → bấm nút **📲 Cài App** trên góc phải (hoặc menu `⋮` → *Cài đặt ứng dụng*).
   - **iPhone (Safari)**: Mở link web bằng Safari → bấm nút **Chia sẻ (⬆️)** → chọn **Thêm vào MH chính**.
3. **Nhận thông báo rung điện thoại kể cả khi đã TẮT App (qua App ntfy miễn phí)**:
   - Giáo viên vào **⚙️ Cài đặt lớp học → tab 📲 App & Thông báo PH** → bấm **🎲 Tạo mã kênh** → bấm **Lưu cài đặt** (và có thể bấm **📨 Gửi thông báo thử**).
   - Phụ huynh & Giáo viên tải ứng dụng **ntfy** (miễn phí trên App Store / CH Play, không cần đăng ký), bấm dấu **`+`** và nhập đúng tên kênh đó. Từ lúc đó, mỗi khi học sinh nộp bài, nộp bài muộn hoặc quá hạn chưa nộp, điện thoại Phụ huynh và Giáo viên sẽ đổ chuông thông báo ngay lập tức!

---

## 3. Cấu hình Gemini API Key (2A) & Cloud Firebase (1B)
- **Gemini AI**: Lấy key miễn phí tại [Google AI Studio](https://aistudio.google.com/apikey) → dán vào **⚙️ Cài đặt lớp học → tab ✨ Gemini AI**.
- **Cloud Firebase**: Tạo dự án miễn phí tại [Firebase Console](https://console.firebase.google.com) → bật **Firestore Database** → dán `firebaseConfig` vào **tab ☁️ Cloud Firebase** (hoặc dán thẳng vào `js/firebase-config.js` trước khi đẩy lên GitHub Pages).
