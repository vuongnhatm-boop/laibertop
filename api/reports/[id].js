import {
  callRpc,
  handleError,
  isValidUuid,
  readJsonBody,
  readPinHeaderOrBody,
  sanitizePayload,
  sendJson
} from "../_supabase.js";

function extractId(req) {
  if (req.query?.id) return String(req.query.id).trim();
  const url = new URL(req.url || "/", "http://localhost");
  const parts = url.pathname.split("/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "GET, PUT, DELETE, OPTIONS");
    res.statusCode = 204;
    res.end();
    return;
  }

  const id = extractId(req);
  if (!isValidUuid(id)) {
    sendJson(res, 400, { ok: false, error: "INVALID_ID", message: "Mã phiếu không hợp lệ." });
    return;
  }

  try {
    if (req.method === "GET") {
      const report = await callRpc("laibertop_get_report", { p_id: id });
      if (!report) {
        sendJson(res, 404, { ok: false, error: "NOT_FOUND", message: "Không tìm thấy phiếu trên máy chủ." });
        return;
      }
      sendJson(res, 200, { ok: true, report });
      return;
    }

    if (req.method === "PUT") {
      const body = await readJsonBody(req);
      const payload = sanitizePayload(body.payload ?? {});
      const lop = String(body.lop ?? payload.lop ?? "").trim().slice(0, 40);
      const tuan = String(body.tuan ?? payload.tuan ?? "").trim().slice(0, 20);
      const title = String(body.title ?? "").trim().slice(0, 120);
      const pin = readPinHeaderOrBody(req, body);
      const hasNewPin = Object.prototype.hasOwnProperty.call(body, "newPin");
      const newPin = hasNewPin ? String(body.newPin ?? "").trim() : null;

      const existing = await callRpc("laibertop_get_report", { p_id: id });
      if (!existing) {
        sendJson(res, 404, { ok: false, error: "NOT_FOUND", message: "Không tìm thấy phiếu cần cập nhật." });
        return;
      }

      const saved = await callRpc("laibertop_save_report", {
        p_id: id,
        p_lop: lop,
        p_tuan: tuan,
        p_title: title,
        p_payload: payload,
        p_pin: pin,
        p_new_pin: newPin
      });

      sendJson(res, 200, { ok: true, report: saved });
      return;
    }

    if (req.method === "DELETE") {
      let body = {};
      try {
        body = await readJsonBody(req);
      } catch {
        body = {};
      }
      const pin = readPinHeaderOrBody(req, body);
      const result = await callRpc("laibertop_delete_report", {
        p_id: id,
        p_pin: pin
      });
      if (!result?.deleted) {
        sendJson(res, 404, { ok: false, error: "NOT_FOUND", message: "Không tìm thấy phiếu cần xóa." });
        return;
      }
      sendJson(res, 200, { ok: true, deleted: true, id });
      return;
    }

    res.setHeader("Allow", "GET, PUT, DELETE, OPTIONS");
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Phương thức không được hỗ trợ." });
  } catch (err) {
    if (err instanceof SyntaxError) {
      sendJson(res, 400, { ok: false, error: "INVALID_JSON", message: "JSON gửi lên không hợp lệ." });
      return;
    }
    handleError(res, err);
  }
}
