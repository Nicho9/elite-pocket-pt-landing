import { handleVipCoaching } from "@/lib/vipCoaching/server";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => handleVipCoaching(request, "list");
export const POST = (request: Request) => handleVipCoaching(request, "add");
