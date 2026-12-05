import "server-only";
import { searchProgrammingLibrary } from "./programmingLibrary";
import { authorize, checkId, getClient, HttpError, json } from "./server";
import { validateDocument, type TrainingDocument } from "./training";

export async function handleVipTraining(request: Request, userId: string, action: "read" | "save" | "exercises") {
  try {
    const { db, actorId } = await authorize(request);
    checkId(userId);
    await getClient(db, userId);
    if (action === "exercises") {
      const query = (new URL(request.url).searchParams.get("q") || "").trim();
      if (query.length < 2 || query.length > 100) throw new HttpError(400, "Enter between 2 and 100 characters.");
      const kind = new URL(request.url).searchParams.get("program_type") || "strength_conditioning";
      if (!["strength_conditioning", "bodybuilding", "functional_longevity", "fat_loss"].includes(kind)) throw new HttpError(400, "Unsupported programme style.");
      if (["strength_conditioning", "bodybuilding"].includes(kind || "")) return json({items: await searchProgrammingLibrary(db, query)});
      const {data,error}=await db.rpc("vip_training_library_v2",{p_client_id:userId,p_query:query});
      if(error) {
        console.error("VIP exercise search failed", {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint
        });
        throw new HttpError(503,
          `VIP exercise search failed (${error.code || "unknown"}).`);
      }
      return json({items:data});
    }
    let rpc = "vip_training_document_v2";
    let params: Record<string, unknown> = { p_client_id: userId };
    if (action === "save") {
      const origin = request.headers.get("origin");
      if (origin && origin !== new URL(request.url).origin) throw new HttpError(403, "Request origin is not allowed.");
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") throw new HttpError(415, "Send a JSON request.");
      const text = await request.text();
      if (text.length > 12000000) throw new HttpError(413, "Programme is too large.");
      let body;
      try { body = JSON.parse(text); } catch { throw new HttpError(400, "Invalid JSON request."); }
      if (!body || typeof body !== "object" || typeof body.version !== "string" || !/^[a-f0-9]{32}$/.test(body.version) || typeof body.replace !== "boolean"
        || !body.document?.profile || !body.document?.enrollment || !Array.isArray(body.document.exercises) || !Array.isArray(body.document.conditioning) || !Array.isArray(body.document.enrollment.training_days)) throw new HttpError(400, "Invalid programme document.");
      let validation: string | null;
      try { validation = validateDocument(body.document as TrainingDocument); } catch { throw new HttpError(400, "Invalid programme document."); }
      if (validation) throw new HttpError(400, validation);
      rpc = "vip_training_save_v2";
      params = { ...params, p_actor_id: actorId, p_expected_version: body.version, p_document: body.document, p_replace: body.replace };
    }
    const { data, error } = await db.rpc(rpc, params);
    if (error) {
      if (action === "read" && ["PGRST202","42883"].includes(error.code || "")) {
        const legacy=await db.rpc("vip_training_document_v1",params);
        if(!legacy.error) return json({programme:legacy.data});
      }
      if (error.code === "40001") throw new HttpError(409, "The programme or workout activity changed. Your draft is kept. Reload the current programme before saving again.");
      if (error.code === "42501" && error.message === "Release and fresh protocol 3 client receipt required") throw new HttpError(409, "Assignment is locked. The compatible mobile release must be enabled and this client must open Training in that build. Your draft is kept.");
      if (error.code === "42501") throw new HttpError(403, "This client or programme is no longer available for coaching.");
      if (error.code === "22023") throw new HttpError(400, "The prescription does not match a supported mobile logging contract. Check exercise identity, load units, quantities and conditioning structure.");
      if ([ "22P02", "22007", "23505", "23514"].includes(error.code || "")) throw new HttpError(400, "Check the programme settings, prescriptions and locked sessions before saving.");
      throw new HttpError(503, "Training editing is unavailable. Install the incremental Stage 3 publishing migration before saving.");
    }
    return json({ programme: data });
  } catch (error) {
    return error instanceof HttpError ? json({ error: error.message }, error.status)
      : json({ error: "Training editing is temporarily unavailable. Your draft has been kept." }, 503);
  }
}
