const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ALLOWED_FIELD_KEYS = new Set([
  "lop",
  "tuan",
  "dtd_tb",
  "tong_nghi",
  "tong_cp",
  "tong_kp",
  "ck_cp",
  "ck_kp",
  "th_cp",
  "th_kp",
  "bd_cp",
  "bd_kp",
  "ty_le_cc",
  "dtd_cc",
  "ck_tot",
  "ck_kha",
  "ck_tb",
  "ck_yeu",
  "ck_kem",
  "ck_ghichu",
  "th_tot",
  "th_kha",
  "th_tb",
  "th_yeu",
  "th_kem",
  "th_ghichu",
  "hn_tot",
  "hn_kha",
  "hn_tb",
  "hn_yeu",
  "hn_kem",
  "hn_ghichu",
  "pd_tot",
  "pd_kha",
  "pd_tb",
  "pd_yeu",
  "pd_kem",
  "pd_ghichu",
  "sum_tot",
  "sum_kha",
  "sum_tb",
  "sum_yeu",
  "sum_kem",
  "sum_ghichu",
  "dtd_gio_tot",
  "dtd_gio_kha",
  "dtd_gio_tb",
  "dtd_gio_yeu",
  "dtd_gio_kem",
  "dtd_gio_ghichu",
  "dtd_nn",
  "dtd_ht",
  "hd_ngoai_khoa",
  "hd_diem_1",
  "hd_diem_2",
  "hd_diem_3",
  "hd_diem_4",
  "hd_diem_5",
  "hd_diem_6",
  "hd_diem_7",
  "hd_diem_8",
  "hd_diem_9",
  "hd_diem_10",
  "hd_diem_11",
  "hd_diem_12",
  "hd_ten_11",
  "hd_ten_12",
  "dtd_ng",
  "dtd_c",
  "dt_chi_tiet",
  "tong_dt_text",
  "dt",
  "dp_chi_tiet",
  "tong_dp_text",
  "dp",
  "dtd_t",
  "ds_tuyen_duong",
  "chi_tieu_ht",
  "chi_tieu_nt",
  "bp_ht",
  "bp_khac",
  "de_nghi",
  "ten_bt",
  "ten_lt",
  "ten_gvcn"
]);

export function isValidUuid(id) {
  return typeof id === "string" && UUID_RE.test(id.trim());
}

export function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (!url || !key) {
    const err = new Error("Backend chưa được cấu hình biến môi trường SUPABASE_URL / SUPABASE_ANON_KEY.");
    err.status = 500;
    err.code = "MISSING_CONFIG";
    throw err;
  }
  return { url, key };
}

export async function callRpc(fnName, args = {}) {
  const { url, key } = getSupabaseConfig();
  const response = await fetch(`${url}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/json",
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: "application/json"
    },
    body: JSON.stringify(args)
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }

  if (!response.ok) {
    const rawMsg = String(data?.message || data?.error || text || "RPC_ERROR");
    const err = new Error(rawMsg);
    err.raw = data;
    if (rawMsg.includes("INVALID_PIN_LENGTH")) {
      err.status = 400;
      err.code = "INVALID_PIN_LENGTH";
      err.publicMessage = "Mã PIN bảo vệ phải có độ dài từ 4 đến 32 ký tự.";
    } else if (rawMsg.includes("INVALID_PIN")) {
      err.status = 403;
      err.code = "INVALID_PIN";
      err.publicMessage = "Mã PIN không đúng. Không thể sửa hoặc xóa phiếu đã khóa.";
    } else if (rawMsg.includes("PAYLOAD_TOO_LARGE")) {
      err.status = 413;
      err.code = "PAYLOAD_TOO_LARGE";
      err.publicMessage = "Dữ liệu phiếu quá lớn (tối đa 64 KB).";
    } else if (rawMsg.includes("INVALID_PAYLOAD")) {
      err.status = 400;
      err.code = "INVALID_PAYLOAD";
      err.publicMessage = "Dữ liệu gửi lên không hợp lệ.";
    } else {
      err.status = 502;
      err.code = "DATABASE_ERROR";
      err.publicMessage = "Không thể kết nối cơ sở dữ liệu máy chủ.";
    }
    throw err;
  }

  return data;
}

export function sanitizePayload(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    const err = new Error("INVALID_PAYLOAD");
    err.status = 400;
    err.code = "INVALID_PAYLOAD";
    err.publicMessage = "Dữ liệu phiếu không hợp lệ.";
    throw err;
  }

  const clean = {};
  for (const [k, v] of Object.entries(input)) {
    if (!ALLOWED_FIELD_KEYS.has(k)) continue;
    if (v !== null && v !== undefined && typeof v === "object") continue;
    const str = v == null ? "" : String(v);
    const maxLen = ["hd_ngoai_khoa", "ds_tuyen_duong", "bp_ht", "bp_khac", "chi_tieu_ht", "chi_tieu_nt", "de_nghi"].includes(k)
      ? 2000
      : 200;
    clean[k] = str.slice(0, maxLen);
  }
  return clean;
}

export async function readJsonBody(req) {
  let parsed = null;
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") {
      if (Buffer.byteLength(req.body, "utf8") > 128 * 1024) {
        const err = new Error("PAYLOAD_TOO_LARGE");
        err.status = 413;
        err.code = "PAYLOAD_TOO_LARGE";
        err.publicMessage = "Nội dung gửi lên vượt quá giới hạn 128 KB.";
        throw err;
      }
      parsed = req.body ? JSON.parse(req.body) : {};
    } else {
      const size = Buffer.byteLength(JSON.stringify(req.body), "utf8");
      if (size > 128 * 1024) {
        const err = new Error("PAYLOAD_TOO_LARGE");
        err.status = 413;
        err.code = "PAYLOAD_TOO_LARGE";
        err.publicMessage = "Nội dung gửi lên vượt quá giới hạn 128 KB.";
        throw err;
      }
      parsed = req.body;
    }
  } else {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > 128 * 1024) {
        const err = new Error("PAYLOAD_TOO_LARGE");
        err.status = 413;
        err.code = "PAYLOAD_TOO_LARGE";
        err.publicMessage = "Nội dung gửi lên vượt quá giới hạn 128 KB.";
        throw err;
      }
      chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks).toString("utf8");
    parsed = raw ? JSON.parse(raw) : {};
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    const err = new Error("INVALID_JSON");
    err.status = 400;
    err.code = "INVALID_JSON";
    err.publicMessage = "Nội dung JSON gửi lên phải là một object hợp lệ.";
    throw err;
  }
  return parsed;
}

export function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export function handleError(res, err) {
  const status = err?.status || 500;
  const code = err?.code || "INTERNAL_ERROR";
  const message = err?.publicMessage || (status < 500 ? err?.message : "Lỗi máy chủ nội bộ.");
  if (status >= 500) {
    console.error("[laibertop-api]", code, err?.message || err);
  }
  sendJson(res, status, { ok: false, error: code, message });
}

export function readPinHeaderOrBody(req, body) {
  const headerPin = req.headers?.["x-report-pin"];
  if (typeof headerPin === "string" && headerPin.trim() !== "") {
    return headerPin.trim();
  }
  if (body && typeof body.pin === "string") {
    return body.pin.trim();
  }
  return null;
}
