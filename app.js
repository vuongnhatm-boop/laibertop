(() => {
  const DRAFT_KEY = "laibertop_draft_v2";
  const ACTIVE_META_KEY = "laibertop_active_meta_v2";

  const form = document.getElementById("reportForm");
  const autoCalcToggle = document.getElementById("autoCalcToggle");
  const fillZerosBtn = document.getElementById("fillZerosBtn");
  const sampleBtn = document.getElementById("sampleBtn");
  const clearBtn = document.getElementById("clearBtn");
  const copyLinkBtn = document.getElementById("copyLinkBtn");
  const exportJsonBtn = document.getElementById("exportJsonBtn");
  const importJsonInput = document.getElementById("importJsonInput");
  const printBtn = document.getElementById("printBtn");
  const calcAvgBtn = document.getElementById("calcAvgBtn");
  const statusText = document.getElementById("statusText");
  const currentDocBadge = document.getElementById("currentDocBadge");
  const warningSummary = document.getElementById("warningSummary");

  // Cloud status & drawer
  const cloudStatusPill = document.getElementById("cloudStatusPill");
  const cloudStatusLabel = document.getElementById("cloudStatusLabel");
  const serverCountBadge = document.getElementById("serverCountBadge");
  const openDrawerBtn = document.getElementById("openDrawerBtn");
  const closeDrawerBtn = document.getElementById("closeDrawerBtn");
  const drawerBackdrop = document.getElementById("drawerBackdrop");
  const cloudDrawer = document.getElementById("cloudDrawer");
  const searchInput = document.getElementById("searchInput");
  const filterClassInput = document.getElementById("filterClassInput");
  const refreshListBtn = document.getElementById("refreshListBtn");
  const reportsList = document.getElementById("reportsList");
  const statTotalReports = document.getElementById("statTotalReports");
  const statTotalClasses = document.getElementById("statTotalClasses");
  const statAvgScore = document.getElementById("statAvgScore");

  // Save modal
  const saveServerBtn = document.getElementById("saveServerBtn");
  const saveModal = document.getElementById("saveModal");
  const saveTitleInput = document.getElementById("saveTitleInput");
  const saveModeGroup = document.getElementById("saveModeGroup");
  const currentPinGroup = document.getElementById("currentPinGroup");
  const saveCurrentPin = document.getElementById("saveCurrentPin");
  const saveNewPin = document.getElementById("saveNewPin");
  const saveNewPinLabel = document.getElementById("saveNewPinLabel");
  const saveModalError = document.getElementById("saveModalError");
  const confirmSaveBtn = document.getElementById("confirmSaveBtn");

  // Confirm modal
  const confirmModal = document.getElementById("confirmModal");
  const confirmModalTitle = document.getElementById("confirmModalTitle");
  const confirmModalMessage = document.getElementById("confirmModalMessage");
  const confirmPinGroup = document.getElementById("confirmPinGroup");
  const confirmPinInput = document.getElementById("confirmPinInput");
  const confirmModalError = document.getElementById("confirmModalError");
  const confirmActionBtn = document.getElementById("confirmActionBtn");

  const toastEl = document.getElementById("toast");

  let activeReport = null; // { id, title, is_locked, lop, tuan }
  let serverOnline = false;
  const focusStack = [];
  let toastTimer = null;
  let pendingConfirmHandler = null;
  let searchDebounce = null;
  let listFetchSeq = 0;
  let listAbortCtrl = null;

  const getFields = () => Array.from(form.querySelectorAll("input[name], textarea[name]"));

  function showToast(message, type = "info") {
    toastEl.textContent = message;
    toastEl.className = "toast no-print";
    if (type === "error") toastEl.classList.add("is-error");
    if (type === "success") toastEl.classList.add("is-success");
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3400);
  }

  function setStatus(message) {
    statusText.textContent = message;
  }

  function setCloudState(online, label) {
    serverOnline = online;
    cloudStatusPill.classList.toggle("is-online", online);
    cloudStatusPill.classList.toggle("is-offline", !online);
    cloudStatusLabel.textContent = label;
  }

  function updateDocBadge() {
    if (activeReport && activeReport.id) {
      currentDocBadge.textContent = activeReport.is_locked
        ? `🔒 Đã lưu: ${activeReport.title}`
        : `☁ Đã lưu: ${activeReport.title}`;
      currentDocBadge.classList.toggle("is-locked", Boolean(activeReport.is_locked));
    } else {
      currentDocBadge.textContent = "Bản nháp mới";
      currentDocBadge.classList.remove("is-locked");
    }
    try {
      localStorage.setItem(ACTIVE_META_KEY, JSON.stringify(activeReport));
    } catch (_) {
      // ignore
    }
  }

  function parseNum(value) {
    if (value == null) return null;
    const cleaned = String(value).trim().replace(",", ".");
    if (cleaned === "") return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }

  function formatNum(num, maxDecimals = 2) {
    if (num == null || num === "" || !Number.isFinite(Number(num))) return "";
    const rounded = Math.round(Number(num) * Math.pow(10, maxDecimals)) / Math.pow(10, maxDecimals);
    return String(rounded).replace(".", ",");
  }

  function formatDateTime(iso) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
      });
    } catch {
      return iso;
    }
  }

  function serializeForm() {
    const data = {};
    for (const el of getFields()) {
      data[el.name] = el.value;
    }
    return data;
  }

  function applyFormData(data) {
    if (!data || typeof data !== "object") return;
    for (const el of getFields()) {
      el.value = Object.prototype.hasOwnProperty.call(data, el.name) ? data[el.name] ?? "" : "";
    }
    validateLimits();
    saveDraft();
  }

  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(serializeForm()));
    } catch (_) {
      // ignore quota
    }
  }

  function loadDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) applyFormData(JSON.parse(raw));
      const metaRaw = localStorage.getItem(ACTIVE_META_KEY);
      if (metaRaw) {
        const meta = JSON.parse(metaRaw);
        if (meta && meta.id) activeReport = meta;
      }
    } catch (_) {
      // ignore
    }
    updateDocBadge();
  }

  function updateUrlParam(id) {
    try {
      const url = new URL(window.location.href);
      if (id) {
        url.searchParams.set("id", id);
      } else {
        url.searchParams.delete("id");
      }
      window.history.replaceState({}, "", url.toString());
    } catch (_) {
      // ignore on file://
    }
  }

  // ================= VALIDATION & AUTO-CALC =================
  function validateLimits() {
    const warnings = [];
    for (const el of form.querySelectorAll("[data-max]")) {
      const maxVal = Number(el.dataset.max);
      const val = parseNum(el.value);
      if (val !== null && val > maxVal) {
        el.classList.add("over-limit");
        el.setAttribute("aria-invalid", "true");
        warnings.push(`${el.dataset.label || el.name} (${formatNum(val)} > ${formatNum(maxVal)})`);
      } else {
        el.classList.remove("over-limit");
        el.removeAttribute("aria-invalid");
      }
    }
    warningSummary.textContent = warnings.length
      ? `Vượt điểm tối đa: ${warnings.join(", ")}`
      : "";
  }

  function runAutoCalc(changedEl = null) {
    const isAuto = autoCalcToggle.checked;
    form.querySelectorAll(".auto-target").forEach((el) => {
      el.classList.toggle("auto-active", isAuto);
    });
    if (!isAuto) return;

    if (!changedEl || changedEl.classList.contains("cc-part")) {
      const cpFields = Array.from(form.querySelectorAll('.cc-part[data-type="cp"]'));
      const kpFields = Array.from(form.querySelectorAll('.cc-part[data-type="kp"]'));
      const cpNums = cpFields.map((f) => parseNum(f.value)).filter((n) => n !== null);
      const kpNums = kpFields.map((f) => parseNum(f.value)).filter((n) => n !== null);

      if (cpNums.length > 0 || kpNums.length > 0) {
        const sumCP = cpNums.reduce((a, b) => a + b, 0);
        const sumKP = kpNums.reduce((a, b) => a + b, 0);
        form.elements["tong_cp"].value = cpNums.length > 0 ? formatNum(sumCP) : "";
        form.elements["tong_kp"].value = kpNums.length > 0 ? formatNum(sumKP) : "";
        form.elements["tong_nghi"].value = formatNum(sumCP + sumKP);
      } else if (changedEl) {
        form.elements["tong_cp"].value = "";
        form.elements["tong_kp"].value = "";
        form.elements["tong_nghi"].value = "";
      }
    }

    const cols = ["tot", "kha", "tb", "yeu", "kem"];
    for (const col of cols) {
      if (!changedEl || changedEl.classList.contains(`nn-col-${col}`)) {
        const inputs = Array.from(form.querySelectorAll(`.nn-col-${col}`));
        const nums = inputs.map((f) => parseNum(f.value)).filter((n) => n !== null);
        if (nums.length > 0) {
          form.elements[`sum_${col}`].value = formatNum(nums.reduce((a, b) => a + b, 0));
        } else if (changedEl) {
          form.elements[`sum_${col}`].value = "";
        }
      }
    }

    if (changedEl && changedEl.name === "tong_dt_text") {
      form.elements["dt"].value = changedEl.value;
    }
    if (changedEl && changedEl.name === "tong_dp_text") {
      form.elements["dp"].value = changedEl.value;
    }

    const shouldCalcTotal =
      !changedEl ||
      ["dtd_c", "dt", "dp", "tong_dt_text", "tong_dp_text"].includes(changedEl.name);

    if (shouldCalcTotal) {
      const dtdC = parseNum(form.elements["dtd_c"].value);
      const dt = parseNum(form.elements["dt"].value) ?? 0;
      const dp = parseNum(form.elements["dp"].value) ?? 0;
      if (dtdC !== null) {
        form.elements["dtd_t"].value = formatNum(dtdC + dt - dp);
      } else if (changedEl && changedEl.name === "dtd_c") {
        form.elements["dtd_t"].value = "";
      }
    }
  }

  // ================= MODAL & DRAWER HELPERS =================
  function getActiveDialog() {
    if (!confirmModal.hidden) return confirmModal;
    if (!saveModal.hidden) return saveModal;
    if (cloudDrawer.classList.contains("is-open")) return cloudDrawer;
    return null;
  }

  function pushFocus() {
    if (document.activeElement && typeof document.activeElement.focus === "function") {
      focusStack.push(document.activeElement);
    }
  }

  function popFocus() {
    const prev = focusStack.pop();
    if (prev && typeof prev.focus === "function" && document.contains(prev)) {
      prev.focus();
    }
  }

  function openModal(modalEl, focusSelector = null) {
    pushFocus();
    modalEl.hidden = false;
    if (focusSelector) {
      const target = modalEl.querySelector(focusSelector);
      if (target) setTimeout(() => target.focus(), 20);
    }
  }

  function closeModal(modalEl) {
    modalEl.hidden = true;
    popFocus();
  }

  function openConfirm({ title, message, confirmText = "Xác nhận", requirePin = false, danger = true, onConfirm }) {
    confirmModalTitle.textContent = title;
    confirmModalMessage.textContent = message;
    confirmActionBtn.textContent = confirmText;
    confirmActionBtn.className = danger ? "btn btn-danger" : "btn btn-primary";
    confirmPinGroup.hidden = !requirePin;
    confirmPinInput.value = "";
    confirmModalError.hidden = true;
    confirmModalError.textContent = "";
    pendingConfirmHandler = onConfirm;
    openModal(confirmModal, requirePin ? "#confirmPinInput" : '[data-close-modal="confirmModal"]');
  }

  function openDrawer() {
    pushFocus();
    drawerBackdrop.hidden = false;
    cloudDrawer.removeAttribute("inert");
    cloudDrawer.classList.add("is-open");
    cloudDrawer.setAttribute("aria-hidden", "false");
    openDrawerBtn.setAttribute("aria-expanded", "true");
    fetchReportsList();
    setTimeout(() => searchInput.focus(), 80);
  }

  function closeDrawer() {
    drawerBackdrop.hidden = true;
    cloudDrawer.setAttribute("inert", "");
    cloudDrawer.classList.remove("is-open");
    cloudDrawer.setAttribute("aria-hidden", "true");
    openDrawerBtn.setAttribute("aria-expanded", "false");
    popFocus();
  }

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-close-modal");
      const target = document.getElementById(id);
      if (target) closeModal(target);
    });
  });

  [saveModal, confirmModal].forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal(modal);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!saveModal.hidden) closeModal(saveModal);
      else if (!confirmModal.hidden) closeModal(confirmModal);
      else if (cloudDrawer.classList.contains("is-open")) closeDrawer();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      if (!saveModal.hidden && document.activeElement?.tagName === "INPUT" && document.activeElement.type !== "radio") {
        e.preventDefault();
        confirmSaveBtn.click();
        return;
      }
      if (!confirmModal.hidden && document.activeElement === confirmPinInput) {
        e.preventDefault();
        confirmActionBtn.click();
        return;
      }
    }
    if (e.key === "Tab") {
      const activeDialog = getActiveDialog();
      if (!activeDialog) return;
      const focusable = Array.from(
        activeDialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
      ).filter((el) => el.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  // ================= API CLIENT =================
  async function apiRequest(path, options = {}) {
    const res = await fetch(path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const err = new Error(data?.message || `Lỗi máy chủ (${res.status})`);
      err.status = res.status;
      err.code = data?.error;
      throw err;
    }
    return data;
  }

  function applyStats(stats) {
    if (!stats) return;
    const total = Number(stats.total_reports ?? 0);
    serverCountBadge.textContent = String(total);
    statTotalReports.textContent = String(total);
    statTotalClasses.textContent = String(stats.total_classes ?? 0);
    statAvgScore.textContent = stats.avg_dtd_t != null ? formatNum(stats.avg_dtd_t, 2) : "—";
  }

  async function checkHealth() {
    if (window.location.protocol === "file:") {
      setCloudState(false, "Chế độ tệp cục bộ");
      return;
    }
    try {
      const data = await apiRequest("/api/health");
      setCloudState(true, "Máy chủ trực tuyến");
      applyStats(data.stats);
    } catch (_) {
      setCloudState(false, "Ngoại tuyến (nháp cục bộ)");
    }
  }

  async function fetchReportsList() {
    if (window.location.protocol === "file:") {
      reportsList.innerHTML =
        '<div class="empty-state">Đang mở trực tiếp file cục bộ nên không có backend.<br>Hãy dùng bản deployed trên Vercel để lưu trữ máy chủ.</div>';
      return;
    }

    const seq = ++listFetchSeq;
    if (listAbortCtrl) listAbortCtrl.abort();
    listAbortCtrl = new AbortController();

    reportsList.innerHTML = '<div class="empty-state">Đang tải dữ liệu từ máy chủ...</div>';
    try {
      const q = new URLSearchParams();
      if (searchInput.value.trim()) q.set("search", searchInput.value.trim());
      if (filterClassInput.value.trim()) q.set("lop", filterClassInput.value.trim());
      const data = await apiRequest(`/api/reports?${q.toString()}`, {
        signal: listAbortCtrl.signal
      });
      if (seq !== listFetchSeq) return;
      setCloudState(true, "Máy chủ trực tuyến");
      applyStats(data.stats);
      renderReportsList(data.items || []);
    } catch (err) {
      if (err?.name === "AbortError" || seq !== listFetchSeq) return;
      reportsList.innerHTML = `<div class="empty-state">Không tải được danh sách: ${escapeHtml(err.message)}</div>`;
      setCloudState(false, "Ngoại tuyến");
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function renderReportsList(items) {
    if (!items.length) {
      reportsList.innerHTML =
        '<div class="empty-state">Chưa có phiếu nào khớp bộ lọc trên máy chủ.<br>Điền phiếu rồi bấm <strong>Lưu máy chủ</strong> để tạo bản lưu đầu tiên!</div>';
      return;
    }

    reportsList.innerHTML = "";
    for (const item of items) {
      const card = document.createElement("article");
      card.className = "report-card";
      card.setAttribute("role", "listitem");
      if (activeReport && activeReport.id === item.id) {
        card.classList.add("is-active");
      }

      const top = document.createElement("div");
      top.className = "rc-top";
      const title = document.createElement("h3");
      title.className = "rc-title";
      title.textContent = item.title || `Tuần ${item.tuan || "?"} - ${item.lop || "Chưa rõ lớp"}`;
      top.appendChild(title);
      if (item.is_locked) {
        const lock = document.createElement("span");
        lock.className = "rc-lock";
        lock.textContent = "🔒 Khóa PIN";
        top.appendChild(lock);
      }

      const meta = document.createElement("div");
      meta.className = "rc-meta";
      meta.textContent = `Lớp: ${item.lop || "—"} · Tuần: ${item.tuan || "—"} · Cập nhật: ${formatDateTime(item.updated_at)}`;

      const scores = document.createElement("div");
      scores.className = "rc-scores";
      const addChip = (label, value, strong = false) => {
        if (value == null) return;
        const c = document.createElement("span");
        c.className = strong ? "score-chip strong" : "score-chip";
        c.textContent = `${label}: ${formatNum(value, 2)}`;
        scores.appendChild(c);
      };
      addChip("HT", item.dtd_ht);
      addChip("NG", item.dtd_ng);
      addChip("ĐTĐ_C", item.dtd_c);
      addChip("ĐTĐ_T", item.dtd_t, true);

      const actions = document.createElement("div");
      actions.className = "rc-actions";

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "btn btn-primary rc-btn";
      openBtn.textContent = "Mở phiếu";
      openBtn.addEventListener("click", () => loadReportById(item.id));

      const nextWeekBtn = document.createElement("button");
      nextWeekBtn.type = "button";
      nextWeekBtn.className = "btn btn-secondary rc-btn";
      nextWeekBtn.textContent = "Nhân bản tuần sau";
      nextWeekBtn.addEventListener("click", () => duplicateNextWeek(item.id));

      const shareBtn = document.createElement("button");
      shareBtn.type = "button";
      shareBtn.className = "btn btn-secondary rc-btn";
      shareBtn.textContent = "Link";
      shareBtn.addEventListener("click", () => copyShareLink(item.id));

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger rc-btn";
      delBtn.textContent = "Xóa";
      delBtn.addEventListener("click", () => requestDeleteReport(item));

      actions.append(openBtn, nextWeekBtn, shareBtn, delBtn);
      card.append(top, meta, scores, actions);
      reportsList.appendChild(card);
    }
  }

  async function loadReportById(id, silent = false) {
    try {
      const data = await apiRequest(`/api/reports/${encodeURIComponent(id)}`);
      const rep = data.report;
      if (!rep) throw new Error("Không tìm thấy phiếu.");
      activeReport = {
        id: rep.id,
        title: rep.title,
        is_locked: Boolean(rep.is_locked),
        lop: rep.lop,
        tuan: rep.tuan
      };
      applyFormData(rep.payload || {});
      runAutoCalc(null);
      saveDraft();
      updateDocBadge();
      updateUrlParam(rep.id);
      if (cloudDrawer.classList.contains("is-open")) closeDrawer();
      setStatus(`Đã tải "${rep.title}" từ máy chủ.`);
      if (!silent) showToast(`Đã mở phiếu "${rep.title}"`, "success");
    } catch (err) {
      setStatus(`Không thể tải phiếu: ${err.message}`);
      if (!silent) showToast(err.message, "error");
    }
  }

  async function duplicateNextWeek(id) {
    try {
      const data = await apiRequest(`/api/reports/${encodeURIComponent(id)}`);
      const rep = data.report;
      const p = rep.payload || {};
      const nextTuanNum = parseNum(p.tuan);
      const nextTuan = nextTuanNum !== null ? String(Math.round(nextTuanNum) + 1) : "";
      const cloned = {
        lop: p.lop || "",
        tuan: nextTuan,
        hd_ten_11: p.hd_ten_11 || "",
        hd_ten_12: p.hd_ten_12 || "",
        chi_tieu_ht: p.chi_tieu_ht || "",
        chi_tieu_nt: p.chi_tieu_nt || "",
        ten_bt: p.ten_bt || "",
        ten_lt: p.ten_lt || "",
        ten_gvcn: p.ten_gvcn || ""
      };
      activeReport = null;
      updateUrlParam(null);
      applyFormData(cloned);
      updateDocBadge();
      closeDrawer();
      setStatus(`Đã tạo nháp tuần ${nextTuan || "mới"} từ "${rep.title}". Nhớ bấm Lưu máy chủ khi xong!`);
      showToast("Đã nhân bản sang tuần tiếp theo", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function requestDeleteReport(item) {
    openConfirm({
      title: "Xóa phiếu khỏi máy chủ?",
      message: `Phiếu "${item.title}" sẽ bị xóa vĩnh viễn khỏi cơ sở dữ liệu máy chủ. Hành động này không thể hoàn tác.`,
      confirmText: "Xóa vĩnh viễn",
      requirePin: Boolean(item.is_locked),
      danger: true,
      onConfirm: async (pin) => {
        const headers = pin ? { "x-report-pin": pin } : {};
        await apiRequest(`/api/reports/${encodeURIComponent(item.id)}`, {
          method: "DELETE",
          headers
        });
        if (activeReport && activeReport.id === item.id) {
          activeReport = null;
          updateUrlParam(null);
          updateDocBadge();
        }
        await fetchReportsList();
        setStatus(`Đã xóa phiếu "${item.title}" khỏi máy chủ.`);
        showToast("Đã xóa phiếu thành công", "success");
      }
    });
  }

  async function copyShareLink(idOverride = null) {
    const id = idOverride || activeReport?.id;
    if (!id) {
      showToast("Hãy bấm Lưu máy chủ trước để lấy link chia sẻ!", "error");
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("id", id);
    const shareUrl = url.toString();
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Đã sao chép link chia sẻ phiếu!", "success");
      setStatus(`Link chia sẻ: ${shareUrl}`);
    } catch {
      showToast(`Link phiếu: ${shareUrl}`);
    }
  }

  // ================= SAVE MODAL FLOW =================
  function syncSaveModalMode() {
    const mode = document.querySelector('input[name="saveMode"]:checked')?.value || "update";
    const updatingLocked = Boolean(activeReport?.id && activeReport?.is_locked && mode === "update");
    currentPinGroup.hidden = !updatingLocked;
    saveNewPinLabel.textContent =
      mode === "update" && activeReport?.is_locked
        ? "Đổi mã PIN (để trống nếu muốn giữ PIN cũ)"
        : "Mã PIN bảo vệ sửa/xóa (tuỳ chọn, 4–32 ký tự)";
  }

  saveServerBtn.addEventListener("click", () => {
    if (window.location.protocol === "file:") {
      showToast("Mở bản web trên Vercel để lưu lên máy chủ.", "error");
      return;
    }
    const lop = form.elements["lop"].value.trim() || "Chưa rõ lớp";
    const tuan = form.elements["tuan"].value.trim() || "?";
    saveTitleInput.value = activeReport?.title || `Tuần ${tuan} - ${lop}`;
    saveModeGroup.hidden = !activeReport?.id;
    const updateRadio = document.querySelector('input[name="saveMode"][value="update"]');
    if (updateRadio) updateRadio.checked = true;
    saveCurrentPin.value = "";
    saveNewPin.value = "";
    saveModalError.hidden = true;
    syncSaveModalMode();
    openModal(saveModal, "#saveTitleInput");
  });

  document.querySelectorAll('input[name="saveMode"]').forEach((r) => {
    r.addEventListener("change", syncSaveModalMode);
  });

  confirmSaveBtn.addEventListener("click", async () => {
    const mode = activeReport?.id
      ? document.querySelector('input[name="saveMode"]:checked')?.value || "update"
      : "create";
    const title = saveTitleInput.value.trim();
    const payload = serializeForm();
    const currentPin = saveCurrentPin.value.trim();
    const newPin = saveNewPin.value.trim();

    if (newPin && (newPin.length < 4 || newPin.length > 32)) {
      saveModalError.textContent = "Mã PIN phải có từ 4 đến 32 ký tự.";
      saveModalError.hidden = false;
      return;
    }

    if (mode === "update" && activeReport?.is_locked && !currentPin) {
      saveModalError.textContent = "Vui lòng nhập mã PIN hiện tại để cập nhật phiếu đã khóa.";
      saveModalError.hidden = false;
      return;
    }

    saveModalError.hidden = true;
    confirmSaveBtn.disabled = true;
    confirmSaveBtn.textContent = "Đang lưu...";

    try {
      const body = {
        lop: payload.lop || "",
        tuan: payload.tuan || "",
        title,
        payload
      };
      if (mode === "update" && activeReport?.id) {
        body.id = activeReport.id;
        if (currentPin) body.pin = currentPin;
        if (newPin) body.newPin = newPin;
      } else if (newPin) {
        body.newPin = newPin;
      }

      const method = mode === "update" && activeReport?.id ? "PUT" : "POST";
      const url = mode === "update" && activeReport?.id
        ? `/api/reports/${encodeURIComponent(activeReport.id)}`
        : "/api/reports";

      const res = await apiRequest(url, {
        method,
        body: JSON.stringify(body)
      });

      const saved = res.report;
      activeReport = {
        id: saved.id,
        title: saved.title,
        is_locked: Boolean(saved.is_locked),
        lop: saved.lop,
        tuan: saved.tuan
      };
      updateDocBadge();
      updateUrlParam(saved.id);
      setCloudState(true, "Máy chủ trực tuyến");
      closeModal(saveModal);
      setStatus(`Đã lưu "${saved.title}" lên máy chủ lúc ${formatDateTime(saved.updated_at)}.`);
      showToast(`Đã lưu "${saved.title}" lên máy chủ!`, "success");
      checkHealth();
    } catch (err) {
      saveModalError.textContent = err.message || "Lưu thất bại.";
      saveModalError.hidden = false;
    } finally {
      confirmSaveBtn.disabled = false;
      confirmSaveBtn.textContent = "Lưu lên máy chủ";
    }
  });

  // Confirm modal submit
  confirmActionBtn.addEventListener("click", async () => {
    if (!pendingConfirmHandler) return;
    const pin = confirmPinInput.value.trim();
    if (!confirmPinGroup.hidden && !pin) {
      confirmModalError.textContent = "Vui lòng nhập mã PIN để tiếp tục.";
      confirmModalError.hidden = false;
      return;
    }
    confirmActionBtn.disabled = true;
    confirmModalError.hidden = true;
    try {
      await pendingConfirmHandler(pin);
      pendingConfirmHandler = null;
      closeModal(confirmModal);
    } catch (err) {
      confirmModalError.textContent = err.message || "Không thể thực hiện.";
      confirmModalError.hidden = false;
    } finally {
      confirmActionBtn.disabled = false;
    }
  });

  // ================= FORM EVENTS =================
  form.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    runAutoCalc(target);
    validateLimits();
    saveDraft();
  });

  autoCalcToggle.addEventListener("change", () => {
    runAutoCalc(null);
    validateLimits();
    saveDraft();
    setStatus(autoCalcToggle.checked ? "Đã bật tự động tính tổng." : "Đã tắt tự động tính — tự nhập mọi ô.");
  });

  calcAvgBtn.addEventListener("click", () => {
    const scores = Array.from(form.querySelectorAll(".hd-score"))
      .map((el) => parseNum(el.value))
      .filter((n) => n !== null);
    if (scores.length === 0) {
      showToast("Chưa có điểm hoạt động nào ở mục 2b để tính trung bình.", "error");
      return;
    }
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    form.elements["dtd_ng"].value = formatNum(avg, 2);
    validateLimits();
    saveDraft();
    setStatus(`Đã tính trung bình ${scores.length} hoạt động: ĐTĐ_NG = ${formatNum(avg, 2)}.`);
    showToast(`ĐTĐ_NG = ${formatNum(avg, 2)}`, "success");
  });

  fillZerosBtn.addEventListener("click", () => {
    let count = 0;
    for (const el of form.querySelectorAll(".num-field")) {
      if (el.value.trim() === "") {
        el.value = "0";
        count += 1;
      }
    }
    runAutoCalc(null);
    validateLimits();
    saveDraft();
    const msg = count > 0 ? `Đã điền số 0 vào ${count} ô trống.` : "Không còn ô số nào bị trống.";
    setStatus(msg);
    showToast(msg, "success");
  });

  sampleBtn.addEventListener("click", () => {
    const sample = {
      lop: "11A2",
      tuan: "16",
      dtd_tb: "3",
      tong_nghi: "0",
      tong_cp: "0",
      tong_kp: "0",
      ck_cp: "0",
      ck_kp: "0",
      th_cp: "0",
      th_kp: "0",
      bd_cp: "0",
      bd_kp: "0",
      ty_le_cc: "100%",
      dtd_cc: "10",
      hd_ten_11: "Trồng rau",
      hd_ten_12: "Thời sự",
      chi_tieu_ht: "≥ 8,7",
      chi_tieu_nt: "≥ 9,5",
      bp_ht: "GVCN thường xuyên trao đổi với GV bộ môn để nắm bắt tình hình học tập của lớp.",
      bp_khac: "GVCN thường xuyên kiểm tra các HĐ: VSLH; NVPỞ; VSAU; NSVN; VSKV.",
      de_nghi: "Không",
      ten_lt: "Vương Nhật Minh",
      ten_gvcn: "Nông Thúy"
    };
    activeReport = null;
    updateUrlParam(null);
    applyFormData(sample);
    runAutoCalc(null);
    updateDocBadge();
    setStatus("Đã điền dữ liệu mẫu từ ảnh chụp Tuần 16 – Lớp 11A2.");
    showToast("Đã nạp dữ liệu mẫu Tuần 16", "success");
  });

  clearBtn.addEventListener("click", () => {
    openConfirm({
      title: "Xóa trắng toàn bộ phiếu?",
      message: "Toàn bộ nội dung đang hiển thị trên trình duyệt sẽ bị xóa (không xóa bản đã lưu trên máy chủ).",
      confirmText: "Xóa trắng",
      danger: true,
      onConfirm: async () => {
        form.reset();
        activeReport = null;
        updateUrlParam(null);
        updateDocBadge();
        validateLimits();
        saveDraft();
        setStatus("Đã xóa trắng toàn bộ phiếu.");
        showToast("Đã xóa trắng phiếu");
      }
    });
  });

  copyLinkBtn.addEventListener("click", () => copyShareLink());

  exportJsonBtn.addEventListener("click", () => {
    const data = serializeForm();
    const lop = (data.lop || "lop").replace(/[^a-zA-Z0-9_-]/g, "");
    const tuan = (data.tuan || "tuan").replace(/[^a-zA-Z0-9_-]/g, "");
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `laibertop-tuan-${tuan}-${lop}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Đã tải xuống file JSON sao lưu", "success");
  });

  importJsonInput.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 256 * 1024) {
      showToast("File JSON quá lớn (tối đa 256 KB).", "error");
      importJsonInput.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("INVALID_JSON_OBJECT");
        }
        activeReport = null;
        updateUrlParam(null);
        applyFormData(parsed);
        runAutoCalc(null);
        saveDraft();
        updateDocBadge();
        showToast(`Đã nhập dữ liệu từ "${file.name}"`, "success");
      } catch {
        showToast("File JSON không hợp lệ hoặc sai định dạng phiếu.", "error");
      }
      importJsonInput.value = "";
    };
    reader.readAsText(file, "utf-8");
  });

  printBtn.addEventListener("click", () => window.print());

  // Drawer controls
  openDrawerBtn.addEventListener("click", openDrawer);
  closeDrawerBtn.addEventListener("click", closeDrawer);
  drawerBackdrop.addEventListener("click", closeDrawer);
  refreshListBtn.addEventListener("click", fetchReportsList);

  const scheduleSearch = () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(fetchReportsList, 250);
  };
  searchInput.addEventListener("input", scheduleSearch);
  filterClassInput.addEventListener("input", scheduleSearch);

  // ================= INIT =================
  loadDraft();
  runAutoCalc(null);
  validateLimits();

  const initialId = new URLSearchParams(window.location.search).get("id");
  if (initialId && window.location.protocol !== "file:") {
    loadReportById(initialId, false);
  }
  window.addEventListener("online", checkHealth);
  window.addEventListener("offline", () => setCloudState(false, "Ngoại tuyến (nháp cục bộ)"));
  checkHealth();
})();
