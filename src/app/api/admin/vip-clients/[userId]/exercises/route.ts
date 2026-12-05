import { handleVipTraining } from "@/lib/vipCoaching/trainingServer";
export async function GET(request: Request, context: { params: Promise<{ userId: string }> }) { return handleVipTraining(request, (await context.params).userId, "exercises"); }
