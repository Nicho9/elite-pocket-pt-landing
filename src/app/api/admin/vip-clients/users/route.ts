import { handleVipCoaching } from "@/lib/vipCoaching/server";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => handleVipCoaching(request, "search");
