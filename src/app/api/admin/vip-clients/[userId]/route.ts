import { handleVipCoaching } from "@/lib/vipCoaching/server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ userId: string }> };
export async function GET(request: Request, context: Context) {
  return handleVipCoaching(request, "get", (await context.params).userId);
}
export async function DELETE(request: Request, context: Context) {
  return handleVipCoaching(request, "remove", (await context.params).userId);
}
