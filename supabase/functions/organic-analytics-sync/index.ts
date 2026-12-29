import { handler } from "./worker.ts";

Deno.serve(handler({
  ORGANIC_SYNC_WORKER_SECRET: Deno.env.get("ORGANIC_SYNC_WORKER_SECRET") ?? "",
  ZERNIO_READ_ONLY_KEY: Deno.env.get("ZERNIO_READ_ONLY_KEY") ?? "",
  SUPABASE_URL: Deno.env.get("SUPABASE_URL") ?? "",
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
}));
