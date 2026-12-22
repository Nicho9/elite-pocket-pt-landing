import { handle, submit } from "@/lib/vipCoaching/intakeServer";
export const POST = (request: Request) => handle(() => submit(request, false));
