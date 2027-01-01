import {
  callRpc,
  handleError,
  isValidUuid,
  readJsonBody,
  readPinHeaderOrBody,
  sanitizePayload,
  sendJson
} from "../_supabase.js";

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "GET, POST, OPTIONS");
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    if (req.method === "GET") {
      const url = new URL(req.url || "/api/reports", "http://localhost");
      const search = (url.searchParams.get("search") || "").trim().slice(0, 80);
      const lop = (url.searchParams.get("lop") || "").trim().slice(0, 40);
      const limitRaw = Number.parseInt(url.searchParams.get("limit") || "50", 10);
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(limitRaw, 100)) : 50;

      const [items, stats] = await Promise.all([
        callRpc("laibertop_list_reports", {
          p_search: search,
          p_lop: lop,
          p_limit: limit
        }),
        callRpc("laibertop_stats")
      ]);

      sendJson(res, 200, {
        ok: true,
        items: Array.isArray(items) ? items : [],
        stats
      });
      return;
    }

    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const payload = sanitizePayload(body.payload ?? {});
      const id = body.id ? String(body.id).trim() : null;
      if (id && !isValidUuid(id)) {
        sendJson(res, 400, { ok: false, error: "INVALID_ID", message: "Mã phiếu không hợp lệ." });
        return;
      }

      const lop = String(body.lop ?? payload.lop ?? "").trim().slice(0, 40);
      const tuan = String(body.tuan ?? payload.tuan ?? "").trim().slice(0, 20);
      const title = String(body.title ?? "").trim().slice(0, 120);
      const pin = readPinHeaderOrBody(req, body);
      const hasNewPin = Object.prototype.hasOwnProperty.call(body, "newPin");
      const newPin = hasNewPin ? String(body.newPin ?? "").trim() : null;

      const saved = await callRpc("laibertop_save_report", {
        p_id: id,
        p_lop: lop,
        p_tuan: tuan,
        p_title: title,
        p_payload: payload,
        p_pin: pin,
        p_new_pin: newPin
      });

      sendJson(res, id ? 200 : 201, {
        ok: true,
        report: saved
      });
      return;
    }

    res.setHeader("Allow", "GET, POST, OPTIONS");
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Phương thức không được hỗ trợ." });
  } catch (err) {
    if (err instanceof SyntaxError) {
      sendJson(res, 400, { ok: false, error: "INVALID_JSON", message: "JSON gửi lên không hợp lệ." });
      return;
    }
    handleError(res, err);
  }
}
