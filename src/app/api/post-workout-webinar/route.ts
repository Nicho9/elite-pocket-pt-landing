import { loadPublishedPostWorkoutWebinar, postWorkoutJson, requirePostWorkoutRegistration } from "../../../lib/postWorkoutWebinarAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const available = await loadPublishedPostWorkoutWebinar();
    if (available.response) return available.response;
    const denied = await requirePostWorkoutRegistration(request);
    if (denied) return denied;
    const { client, webinar } = available;
    const sections = await client.from("vip_webinar_sections").select("*").eq("webinar_id", webinar.id);
    if (sections.error) return postWorkoutJson({ error: "Webinar content could not be loaded. Please try again." }, 503);
    const sectionIds = (sections.data || []).map((section) => section.id).filter((id): id is string => typeof id === "string");
    const [content, quizzes] = await Promise.all([
      sectionIds.length ? client.from("vip_webinar_section_content").select("*").in("section_id", sectionIds) : { data: [], error: null },
      sectionIds.length ? client.from("vip_webinar_quiz_questions").select("*").in("section_id", sectionIds) : { data: [], error: null },
    ]);
    if (content.error || quizzes.error) return postWorkoutJson({ error: "Webinar content could not be loaded. Please try again." }, 503);
    return postWorkoutJson({
      tracking: true, webinar, sections: sections.data || [],
      contentBlocks: content.data || [], quizQuestions: quizzes.data || [],
    });
  } catch {
    return postWorkoutJson({ error: "Webinar content could not be loaded. Please try again." }, 503);
  }
}
