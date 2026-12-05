import { handleVipCoaching } from "@/lib/vipCoaching/server";
export const GET = (request: Request) => handleVipCoaching(request, "access");
