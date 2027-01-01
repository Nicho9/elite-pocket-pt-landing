// Test Next child only. Normal runs have no hosted connections.
const { createHash } = process.getBuiltinModule("node:crypto");
const real = global.fetch;
const ownerHash = process.env.ANALYSIS48_OWNER_SHA256;
function ownerMessage(options) {
  if (options?.method !== "POST" || typeof options.body !== "string") return false;
  const message = JSON.parse(options.body);
  // Allow the exact single-recipient SDK shape from analysis/mail.ts. No CC, BCC or batch.
  if (Object.keys(message).sort().join(",") !== "from,html,subject,tags,to" ||
    message.from !== "Elite Pocket PT <hello@elitepocketpt.com>" ||
    typeof message.to !== "string" || createHash("sha256").update(message.to).digest("hex") !== ownerHash ||
    !Array.isArray(message.tags) || message.tags.length !== 2) return false;
  const id = message.tags.find(t => t.name === "analysis48_id")?.value;
  const kind = message.tags.find(t => t.name === "analysis48_kind")?.value;
  return typeof id === "string" && /^[a-f0-9-]{36}$/.test(id) &&
    new Headers(options.headers).get("idempotency-key") === "assessment48/" + id &&
    ["access", "confirmation", "report"].includes(kind) &&
    (kind !== "access" || message.html.includes('href="' + process.env.NEXT_PUBLIC_SITE_URL + '/48-hour-analysis/diary#access='));
}
global.fetch = async (input, options) => {
  const url = new URL(input.url || input);
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost") {
    if (ownerHash && url.origin !== process.env.SB_URL) throw Error("Unexpected local request");
    return real(input, ownerHash ? { ...options, redirect: "error" } : options);
  }
  if (ownerHash && url.href === "https://api.resend.com/emails" && ownerMessage(options)) {
    return real(url, { ...options, redirect: "error" });
  }
  if (url.hostname !== "api.openai.com") throw Error("External request blocked");
  if (!ownerHash && url.pathname === "/v1/audio/transcriptions") {
    const form = options.body;
    const wav = Buffer.from(await form.get("file").arrayBuffer());
    if (form.get("model") !== "gpt-4o-mini-transcribe" || wav.toString("ascii", 0, 4) !== "RIFF" ||
      wav.readUInt32LE(24) !== 16000 || wav.readUInt32LE(40) !== wav.length - 44 ||
      wav.length > 1920044 || wav.readUInt16LE(22) !== 1) throw Error("Unexpected recording");
    return Response.json({ text: "two eggs" });
  }
  const req = JSON.parse(options?.body || await input.text());
  if (req.store !== false) throw Error("Missing privacy setting");
  const format = req.text?.format;
  const voice = format?.type === "json_object" && req.input?.[0]?.content?.startsWith("Return ONLY JSON.");
  if (req.model !== "gpt-6.3-astra" || url.pathname !== "/v1/responses") throw Error("Unexpected analysis model");
  if (ownerHash) {
    const allowed = voice || ["analyze_food_photo_preview", "external_workout_text_analysis",
      "food_search_results", "coach_mike_48"].includes(format?.name);
    if (!allowed || !process.env.OPENAI_API_KEY || url.protocol !== "https:" || url.port) throw Error("Owner analysis unavailable");
    return real(input, {...options,redirect:"error"});
  }
  const food = {
    food_name: "Eggs",
    portion: "2 eggs",
    portion_grams: 100,
    protein_g: 13,
    carbs_g: 1,
    fats_g: 10,
    fiber_g: 0,
    calories: 146,
  };
  const name = format.name;
  let raw;
  if (voice) raw = { items: [food] };
  else if (name === "coach_mike_48") {
    if (format.strict !== true || req.max_output_tokens !== 1400) {
      throw Error("Unexpected coaching request");
    }
    const payload = req.input[1].content;
    if (
      /avery|example.test|barbell|squats|rolled oats|egg|apple|restrictions|email|transcript|notes|image_url/i
        .test(payload)
    ) {
      throw Error("Private field included in coaching request");
    }
    const e = JSON.parse(payload);
    const meal = e.days[0].meals[0], session = e.days.flatMap((d) => d.sessions)[0];
    const ref = meal.foods[0].ref;
    raw = {
      focus: "For " +
        ({ "muscle-gain": "muscle gain", "fat-loss": "fat loss", maintain: "maintenance", performance: "performance" })[
          e.goal
        ] + ", use " + ref + " at " + meal.meal.toLowerCase() +
        " as a familiar starting point. Compare how that meal fits around the rest of the day.",
      reasoning: session
        ? "Consider how you felt after " + session.ref +
          ". Carbohydrate helps restore fuel after a demanding session and protein supports muscle repair."
        : "Only meals are recorded here. Compare how satisfied you feel between meals before changing your routine.",
      third:"Repeat a typical meal on your next busy day and compare how you feel afterwards.",
      first: "Next time you have " + ref + ", make a note of your appetite before the following meal.",
      second: session
        ? "After a session like " + session.ref +
          ", record the meal that follows and how recovered you feel when you next train."
        : "On your next active day, record a typical session and how your energy feels afterwards.",
    };
    // The second, restricted test profile exercises rejection of a fabricated value.
    if (process.env.ANALYSIS_TEST_BAD_DRAFT === "1" && e.goal === "performance") {
      raw.first = "Cut your calories by 1200 kcal.";
    }
  } else if (name === "analyze_food_photo_preview") {
    if (!req.input[1].content[1].image_url.startsWith("data:image/jpeg;base64,")) throw Error();
    raw = {
      meal_name: "Eggs",
      ingredients: [{ ...food, portion_size: "2 eggs", confidence: 0.9, label_micronutrients: [] }],
    };
  } else if (name === "food_search_results") raw = { results: [{ ...food, food_name: "Edamame" }] };
  else {
    raw = {
      workout_title: "Barbell strength",
      workout_type: "strength",
      blocks: [{
        block_type: "strength",
        rounds: 3,
        exercises: [{ detected_name: "Squats", reps: 8, load_value: 50, load_unit: "kg" }],
      }],
    };}
  return Response.json({
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(raw) }] }],
  });
};
