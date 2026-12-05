import { handleVipTraining } from "@/lib/vipCoaching/trainingServer";
type Context = { params: Promise<{ userId: string }> };
export async function GET(request: Request, context: Context) { return handleVipTraining(request, (await context.params).userId, "read"); }
export async function PUT(request: Request, context: Context) { return handleVipTraining(request, (await context.params).userId, "save"); }
