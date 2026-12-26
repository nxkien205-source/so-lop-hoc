/**
 * TẦNG LƯU TRỮ DỮ LIỆU 2 CHẾ ĐỘ:
 *  - Local Mode (localStorage): Chạy ngay lập tức trên máy không cần cấu hình.
 *  - Cloud Mode (Firebase Firestore - 1B): Đồng bộ thời gian thực giữa
 *    Giáo viên, Phụ huynh và Học sinh trên nhiều thiết bị (Miễn phí 100%).
 *
 * Cấu trúc Firestore tối ưu cho gói Spark miễn phí (không cần Firebase Storage):
 *  - classes/{classId}                         -> { settings }
 *  - classes/{classId}/lessons/{lessonId}      -> từng buổi học
 *  - classes/{classId}/submissions/{subId}     -> từng lần nộp bài (kèm ảnh đã nén)
 *  - classes/{classId}/notifications/{notifId} -> từng thông báo
 */

(function () {
  const LOCAL_DATA_KEY = "soLopHoc_data_v1";
  const LOCAL_CLOUD_CFG_KEY = "soLopHoc_firebase_cfg_v1";

  class DataStore {
    constructor() {
      this.mode = "local"; // "local" | "cloud"
      this.classId = window.DEFAULT_CLASS_ID || "lop-my-toan-9";
      this.firebaseConfig = null;
      this.db = null;
      this.unsubscribers = [];
      this.onChangeCallbacks = [];
      this.state = this._loadLocal();
    }

    onChange(cb) {
      this.onChangeCallbacks.push(cb);
    }

    _emit() {
      this.onChangeCallbacks.forEach((cb) => {
        try {
          cb(this.state, this.mode);
        } catch (err) {
          console.error("DataStore listener error:", err);
        }
      });
    }

    _loadLocal() {
      try {
        const raw = localStorage.getItem(LOCAL_DATA_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.settings && Array.isArray(parsed.lessons)) {
            return {
              settings: parsed.settings,
              lessons: parsed.lessons || [],
              submissions: parsed.submissions || [],
              notifications: parsed.notifications || [],
            };
          }
        }
      } catch (e) {
        console.warn("Không đọc được dữ liệu local, dùng dữ liệu mẫu:", e);
      }
      const seed = window.createSeedData();
      this._saveLocal(seed);
      return seed;
    }

    _saveLocal(data = this.state) {
      try {
        localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
      } catch (e) {
        console.warn("LocalStorage đầy hoặc lỗi ghi:", e);
        // Nếu đang ở chế độ Cloud Firebase thì không để bộ nhớ đệm local chặn việc lưu lên Cloud
        if (this.mode !== "cloud") {
          throw new Error(
            "Bộ nhớ trình duyệt gần đầy (do nhiều ảnh). Hãy kết nối Firebase Cloud hoặc giảm số ảnh đính kèm."
          );
        }
      }
    }

    getSavedCloudConfig() {
      if (window.DEFAULT_FIREBASE_CONFIG) {
        return {
          classId: window.DEFAULT_CLASS_ID || "lop-my-toan-9",
          config: window.DEFAULT_FIREBASE_CONFIG,
          source: "file",
        };
      }
      try {
        const raw = localStorage.getItem(LOCAL_CLOUD_CFG_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.config && parsed.config.projectId) {
            return {
              classId: parsed.classId || "lop-my-toan-9",
              config: parsed.config,
              source: "localStorage",
            };
          }
        }
      } catch (e) {
        console.warn("Lỗi đọc cấu hình Firebase:", e);
      }
      return null;
    }

    async init() {
      const saved = this.getSavedCloudConfig();
      if (saved && saved.config && typeof window.firebase !== "undefined") {
        try {
          await this.connectFirebase(saved.config, saved.classId, { silentUpload: false });
        } catch (err) {
          console.warn("Không kết nối được Firebase lúc khởi động, tạm chạy Local:", err);
          this.mode = "local";
        }
      }
      this._emit();
    }

    async connectFirebase(configObj, classId, opts = {}) {
      if (typeof window.firebase === "undefined") {
        throw new Error("Chưa tải được Firebase SDK (kiểm tra kết nối internet).");
      }
      if (!configObj || !configObj.apiKey || !configObj.projectId) {
        throw new Error("Cấu hình Firebase thiếu apiKey hoặc projectId.");
      }

      const cleanClassId = (classId || "lop-my-toan-9")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-_]/g, "-");

      // Hủy các listener cũ nếu có
      this._clearListeners();

      // Khởi tạo Firebase app riêng theo projectId
      const appName = "so-lop-hoc-" + configObj.projectId;
      let fbApp = window.firebase.apps.find((a) => a.name === appName);
      if (!fbApp) {
        fbApp = window.firebase.initializeApp(configObj, appName);
      }
      const db = fbApp.firestore();

      // Kiểm tra quyền truy cập Firestore
      const classRef = db.collection("classes").doc(cleanClassId);
      const classSnap = await classRef.get();

      this.db = db;
      this.classId = cleanClassId;
      this.firebaseConfig = configObj;
      this.mode = "cloud";

      // Lưu cấu hình Firebase vào máy để lần sau tự kết nối
      try {
        localStorage.setItem(
          LOCAL_CLOUD_CFG_KEY,
          JSON.stringify({ classId: cleanClassId, config: configObj })
        );
      } catch (_) {}

      // Nếu trên Cloud chưa có lớp này -> đẩy dữ liệu hiện tại lên làm bản gốc
      if (!classSnap.exists) {
        await this._uploadFullStateToCloud(classRef, this.state);
      } else if (opts.forcePushLocal) {
        await this._uploadFullStateToCloud(classRef, this.state);
      }

      // Đăng ký lắng nghe Realtime (onSnapshot)
      this._attachCloudListeners(classRef);
      this._emit();
      return { existed: classSnap.exists, classId: cleanClassId };
    }

    async _uploadFullStateToCloud(classRef, data) {
      const batch = this.db.batch();
      batch.set(classRef, {
        settings: data.settings,
        updatedAt: new Date().toISOString(),
      });
      (data.lessons || []).forEach((lesson) => {
        batch.set(classRef.collection("lessons").doc(lesson.id), lesson);
      });
      (data.submissions || []).forEach((sub) => {
        batch.set(classRef.collection("submissions").doc(sub.id), sub);
      });
      (data.notifications || []).forEach((ntf) => {
        batch.set(classRef.collection("notifications").doc(ntf.id), ntf);
      });
      await batch.commit();
    }

    _attachCloudListeners(classRef) {
      const u1 = classRef.onSnapshot(
        (doc) => {
          if (doc.exists && doc.data().settings) {
            this.state.settings = this._mergeSettings(doc.data().settings);
            this._saveLocal();
            this._emit();
          }
        },
        (err) => console.error("Firestore settings sync error:", err)
      );

      const u2 = classRef.collection("lessons").onSnapshot(
        (snap) => {
          const list = [];
          snap.forEach((d) => list.push(d.data()));
          this.state.lessons = list;
          this._saveLocal();
          this._emit();
        },
        (err) => console.error("Firestore lessons sync error:", err)
      );

      const u3 = classRef.collection("submissions").onSnapshot(
        (snap) => {
          const list = [];
          snap.forEach((d) => list.push(d.data()));
          this.state.submissions = list;
          this._saveLocal();
          this._emit();
        },
        (err) => console.error("Firestore submissions sync error:", err)
      );

      const u4 = classRef.collection("notifications").onSnapshot(
        (snap) => {
          const list = [];
          snap.forEach((d) => list.push(d.data()));
          list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
          this.state.notifications = list;
          this._saveLocal();
          this._emit();
        },
        (err) => console.error("Firestore notifications sync error:", err)
      );

      this.unsubscribers = [u1, u2, u3, u4];
    }

    _clearListeners() {
      this.unsubscribers.forEach((u) => {
        try {
          u();
        } catch (_) {}
      });
      this.unsubscribers = [];
    }

    disconnectFirebase() {
      this._clearListeners();
      this.db = null;
      this.mode = "local";
      localStorage.removeItem(LOCAL_CLOUD_CFG_KEY);
      this._emit();
    }

    _mergeSettings(incoming) {
      const fallback = window.createSeedData().settings;
      return {
        ...fallback,
        ...incoming,
        passwords: { ...fallback.passwords, ...(incoming.passwords || {}) },
        displayNames: { ...fallback.displayNames, ...(incoming.displayNames || {}) },
        theme: { ...fallback.theme, ...(incoming.theme || {}) },
        alerts: { ...fallback.alerts, ...(incoming.alerts || {}) },
        gemini: { ...fallback.gemini, ...(incoming.gemini || {}) },
        settledMonths: { ...(incoming.settledMonths || {}) },
        monthlyExtras: { ...(incoming.monthlyExtras || {}) },
        formulaBank: Array.isArray(incoming.formulaBank) ? incoming.formulaBank : [],
      };
    }

    _classRef() {
      return this.db.collection("classes").doc(this.classId);
    }

    // ============ CRUD OPERATIONS ============
    async saveSettings(newSettings) {
      this.state.settings = this._mergeSettings(newSettings);
      this._saveLocal();
      if (this.mode === "cloud" && this.db) {
        await this._classRef().set(
          { settings: this.state.settings, updatedAt: new Date().toISOString() },
          { merge: true }
        );
      }
      this._emit();
    }

    async saveLesson(lesson) {
      const idx = this.state.lessons.findIndex((l) => l.id === lesson.id);
      if (idx >= 0) {
        this.state.lessons[idx] = lesson;
      } else {
        this.state.lessons.push(lesson);
      }
      this._saveLocal();
      if (this.mode === "cloud" && this.db) {
        await this._classRef().collection("lessons").doc(lesson.id).set(lesson);
      }
      this._emit();
    }

    async deleteLesson(lessonId) {
      const targetLesson = this.state.lessons.find((l) => l.id === lessonId);
      const fileIdsToClean = [
        ...(targetLesson?.attachments?.docs || []).map((f) => f.id),
        ...(targetLesson?.attachments?.problems || []).map((f) => f.id),
        ...(targetLesson?.attachments?.homeworks || []).map((f) => f.id),
      ];
      this.state.lessons = this.state.lessons.filter((l) => l.id !== lessonId);
      const removedSubs = this.state.submissions.filter((s) => s.lessonId === lessonId);
      this.state.submissions = this.state.submissions.filter((s) => s.lessonId !== lessonId);
      this._saveLocal();

      if (this.mode === "cloud" && this.db) {
        const ref = this._classRef();
        const batch = this.db.batch();
        batch.delete(ref.collection("lessons").doc(lessonId));
        removedSubs.forEach((s) => batch.delete(ref.collection("submissions").doc(s.id)));
        await batch.commit();
      }
      // Dọn các tệp tài liệu/đề bài gắn với buổi học đã xóa
      for (const fid of fileIdsToClean) {
        this.deleteUploadedFile(fid).catch(() => {});
      }
      this._emit();
    }

    async saveSubmission(submission) {
      const idx = this.state.submissions.findIndex((s) => s.id === submission.id);
      if (idx >= 0) {
        this.state.submissions[idx] = submission;
      } else {
        this.state.submissions.push(submission);
      }
      this._saveLocal();
      if (this.mode === "cloud" && this.db) {
        await this._classRef().collection("submissions").doc(submission.id).set(submission);
      }
      this._emit();
    }

    async addNotification(notif) {
      this.state.notifications.unshift(notif);
      // Giữ tối đa 80 thông báo mới nhất
      if (this.state.notifications.length > 80) {
        this.state.notifications = this.state.notifications.slice(0, 80);
      }
      this._saveLocal();
      if (this.mode === "cloud" && this.db) {
        await this._classRef().collection("notifications").doc(notif.id).set(notif);
      }
      this._emit();
    }

    async markNotificationRead(notifId) {
      const target = this.state.notifications.find((n) => n.id === notifId);
      if (!target || target.read) return;
      target.read = true;
      this._saveLocal();
      if (this.mode === "cloud" && this.db) {
        await this._classRef().collection("notifications").doc(notifId).update({ read: true });
      }
      this._emit();
    }

    async markAllNotificationsRead() {
      const unread = this.state.notifications.filter((n) => !n.read);
      if (!unread.length) return;
      unread.forEach((n) => (n.read = true));
      this._saveLocal();
      if (this.mode === "cloud" && this.db) {
        const ref = this._classRef();
        const batch = this.db.batch();
        unread.forEach((n) => batch.update(ref.collection("notifications").doc(n.id), { read: true }));
        await batch.commit();
      }
      this._emit();
    }

    async deleteNotification(notifId) {
      this.state.notifications = this.state.notifications.filter((n) => n.id !== notifId);
      this._saveLocal();
      if (this.mode === "cloud" && this.db) {
        await this._classRef().collection("notifications").doc(notifId).delete();
      }
      this._emit();
    }

    async clearAllNotifications() {
      const existing = [...this.state.notifications];
      this.state.notifications = [];
      this._saveLocal();
      if (this.mode === "cloud" && this.db && existing.length > 0) {
        const ref = this._classRef();
        // Chia batch tối đa 400 doc/lần theo giới hạn Firestore
        for (let i = 0; i < existing.length; i += 400) {
          const batch = this.db.batch();
          existing.slice(i, i + 400).forEach((n) => {
            batch.delete(ref.collection("notifications").doc(n.id));
          });
          await batch.commit();
        }
      }
      this._emit();
    }

    async importFullData(jsonData) {
      if (!jsonData || !jsonData.settings || !Array.isArray(jsonData.lessons)) {
        throw new Error("Tệp JSON không đúng định dạng Sổ Lớp Học.");
      }
      this.state = {
        settings: this._mergeSettings(jsonData.settings),
        lessons: jsonData.lessons,
        submissions: jsonData.submissions || [],
        notifications: jsonData.notifications || [],
      };
      this._saveLocal();
      if (this.mode === "cloud" && this.db) {
        await this._uploadFullStateToCloud(this._classRef(), this.state);
      }
      this._emit();
    }

    exportFullData() {
      return JSON.stringify(this.state, null, 2);
    }

    // ============ KHO LƯU TỆP TRỰC TIẾP (TÀI LIỆU & ĐỀ BÀI) ============
    // Lưu chia mảnh (~600KB/doc) vào Firestore subcollection `classes/{classId}/files/{fileId}`
    // kèm bộ nhớ đệm IndexedDB để tải siêu nhanh và chạy được cả ở Local Mode.
    _openFileIdb() {
      return new Promise((resolve, reject) => {
        if (!("indexedDB" in window)) {
          resolve(null);
          return;
        }
        const req = indexedDB.open("soLopHoc_files_db_v1", 1);
        req.onupgradeneeded = (e) => {
          const idb = e.target.result;
          if (!idb.objectStoreNames.contains("files")) {
            idb.createObjectStore("files", { keyPath: "id" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }

    async _putFileIdb(record) {
      const idb = await this._openFileIdb().catch(() => null);
      if (!idb) return;
      return new Promise((resolve) => {
        const tx = idb.transaction("files", "readwrite");
        tx.objectStore("files").put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }

    async _getFileIdb(fileId) {
      const idb = await this._openFileIdb().catch(() => null);
      if (!idb) return null;
      return new Promise((resolve) => {
        const tx = idb.transaction("files", "readonly");
        const req = tx.objectStore("files").get(fileId);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    }

    async _deleteFileIdb(fileId) {
      const idb = await this._openFileIdb().catch(() => null);
      if (!idb) return;
      return new Promise((resolve) => {
        const tx = idb.transaction("files", "readwrite");
        tx.objectStore("files").delete(fileId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }

    async uploadDirectFile(file, onProgress = null) {
      const MAX_BYTES = 10 * 1024 * 1024; // 10 MB tối đa mỗi tệp
      if (!file) throw new Error("Không có tệp được chọn.");
      if (file.size > MAX_BYTES) {
        throw new Error(
          `Tệp "${file.name}" nặng ${(file.size / 1024 / 1024).toFixed(
            1
          )} MB (vượt quá giới hạn 10 MB). Với tệp quá lớn hãy nén nhẹ hoặc dùng link Drive.`
        );
      }

      let mimeType = file.type || "application/octet-stream";
      let dataUrl = "";
      let finalSize = file.size;

      // Nếu là ảnh lớn > 900KB -> nén nhẹ thông minh giữ nguyên độ nét
      if (/^image\/(jpeg|jpg|png|webp)$/i.test(mimeType) && file.size > 900 * 1024) {
        const compressed = await window.compressImageFile(file, 1800, 0.84);
        dataUrl = compressed.dataUrl;
        mimeType = compressed.mimeType;
        finalSize = Math.round((dataUrl.length * 3) / 4);
      } else {
        dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error("Không đọc được tệp từ máy."));
          reader.readAsDataURL(file);
        });
      }

      const fileId = `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const uploadedAt = new Date().toISOString();
      const meta = {
        id: fileId,
        name: file.name || "tai-lieu",
        size: finalSize,
        mimeType,
        uploadedAt,
      };

      // Lưu cache cục bộ (IndexedDB)
      await this._putFileIdb({ ...meta, dataUrl });

      // Nếu đang kết nối Firebase Cloud -> tách thành từng mảnh <= 500KB để lưu an toàn vào Firestore miễn phí
      if (this.mode === "cloud" && this.db) {
        const CHUNK_SIZE = 500000;
        const chunks = [];
        for (let offset = 0; offset < dataUrl.length; offset += CHUNK_SIZE) {
          chunks.push(dataUrl.slice(offset, offset + CHUNK_SIZE));
        }

        const fileDocRef = this._classRef().collection("files").doc(fileId);
        await fileDocRef.set({
          ...meta,
          chunkCount: chunks.length,
        });

        for (let i = 0; i < chunks.length; i++) {
          if (typeof onProgress === "function") onProgress(i + 1, chunks.length);
          await fileDocRef.collection("chunks").doc(`c_${i}`).set({
            index: i,
            data: chunks[i],
          });
        }
      }

      return meta;
    }

    async downloadDirectFile(fileId) {
      // 1. Ưu tiên đọc từ cache cục bộ IndexedDB (mở tức thì không tốn lượt đọc Cloud)
      const cached = await this._getFileIdb(fileId);
      if (cached && cached.dataUrl) {
        return cached;
      }

      // 2. Nếu chưa có trên máy này (VD: Học sinh/Phụ huynh mở trên điện thoại) -> tải từ Firestore
      if (this.mode === "cloud" && this.db) {
        const fileDocRef = this._classRef().collection("files").doc(fileId);
        const headerSnap = await fileDocRef.get();
        if (!headerSnap.exists) {
          throw new Error("Không tìm thấy tệp trên Cloud (có thể giáo viên đã xóa).");
        }
        const meta = headerSnap.data();
        const chunksSnap = await fileDocRef.collection("chunks").get();
        const parts = [];
        chunksSnap.forEach((doc) => {
          const d = doc.data();
          parts[Number(d.index) || 0] = d.data || "";
        });
        const dataUrl = parts.join("");
        if (!dataUrl) throw new Error("Dữ liệu tệp bị trống hoặc chưa tải xong.");

        const fullRecord = {
          id: fileId,
          name: meta.name || "tai-lieu",
          size: meta.size || 0,
          mimeType: meta.mimeType || "application/octet-stream",
          uploadedAt: meta.uploadedAt || "",
          dataUrl,
        };
        // Lưu cache lại để lần mở sau không cần tải lại
        await this._putFileIdb(fullRecord);
        return fullRecord;
      }

      throw new Error(
        "Tệp này được lưu cục bộ trên máy khác. Hãy kết nối Cloud Firebase để đồng bộ tệp giữa các thiết bị."
      );
    }

    async deleteUploadedFile(fileId) {
      await this._deleteFileIdb(fileId);
      if (this.mode === "cloud" && this.db) {
        const fileDocRef = this._classRef().collection("files").doc(fileId);
        const chunksSnap = await fileDocRef.collection("chunks").get();
        const batch = this.db.batch();
        chunksSnap.forEach((doc) => batch.delete(doc.ref));
        batch.delete(fileDocRef);
        await batch.commit();
      }
    }
  }

  /**
   * Nén ảnh bài làm thông minh bằng Canvas:
   * Đủ sắc nét (max 1400px) để Gemini đọc chữ viết tay & công thức Toán chuẩn xác,
   * đồng thời dung lượng nhẹ (~90-160KB) để lưu thoải mái vào Firestore/localStorage.
   */
  window.compressImageFile = function compressImageFile(file, maxDim = 1400, quality = 0.78) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error("Ảnh không hợp lệ."));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          resolve({
            name: file.name || "bai-lam.jpg",
            mimeType: "image/jpeg",
            dataUrl,
          });
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  };

  window.dataStore = new DataStore();
})();
