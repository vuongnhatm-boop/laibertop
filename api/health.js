import { callRpc, handleError, sendJson } from "./_supabase.js";

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "GET, OPTIONS");
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Chỉ hỗ trợ GET." });
    return;
  }

  try {
    const stats = await callRpc("laibertop_stats");
    sendJson(res, 200, {
      ok: true,
      service: "laibertop-api",
      storage: "supabase-postgres",
      timestamp: new Date().toISOString(),
      stats
    });
  } catch (err) {
    handleError(res, err);
  }
}
