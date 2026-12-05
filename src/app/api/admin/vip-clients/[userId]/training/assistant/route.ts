import { handleProgrammingAssistant } from "@/lib/vipCoaching/programmingServer";
export const runtime = "nodejs";
export const maxDuration = 90;
export async function POST(request: Request, context: { params: Promise<{ userId: string }> }) {
  return handleProgrammingAssistant(request, (await context.params).userId);
}
