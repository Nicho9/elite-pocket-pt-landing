import json
import http.server
import subprocess
from pathlib import Path

PG = Path("/opt/homebrew/opt/postgresql@17/bin/psql")
SOCKET = "/tmp/eppt-marketing.JuoFHx"

ALLOWED = {
    "marketing_create_session_v1",
    "marketing_revoke_session_v1",
    "marketing_session_valid_v1",
    "marketing_rate_limit_v1",
    "marketing_resolve_link_v1",
    "marketing_record_touch_v1",
    "marketing_record_referral_v1",
    "marketing_record_utm_v1",
    "marketing_acquisition_status_v1",
    "marketing_count_campaign_request_v1",
    "marketing_create_campaign_v2",
    "marketing_list_campaigns_v1",
    "marketing_acquisition_report_v1",
    "marketing_commercial_report_v1",
    "marketing_operational_health_v1",
    "marketing_scheduler_health_v1",
    "marketing_record_registration_v1",
    "marketing_acquisition_funnel_v1",
    "marketing_record_store_click_v1",
    "marketing_record_utm_v2",
    "marketing_record_referral_v2",
    "marketing_record_touch_v2",

}

def literal(value):
    if value is None:
        return "NULL"
    if type(value) is int:
        return str(value)
    if isinstance(value, dict):
        encoded = json.dumps(value)
        return "'" + encoded.replace("'", "''") + "'::jsonb"
    if not isinstance(value, str):
        raise ValueError("Invalid argument")
    return "'" + value.replace("'", "''") + "'"

class Handler(http.server.BaseHTTPRequestHandler):
    def reply(self, body, status=200):
        raw = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def end_headers(self):
        self.send_header(
            "Access-Control-Allow-Origin",
            "http://localhost:43100"
        )
        self.send_header(
            "Access-Control-Allow-Headers",
            "authorization, apikey, x-client-info, content-type, accept, x-supabase-api-version, prefer"
        )
        self.send_header(
            "Access-Control-Allow-Methods",
            "GET, POST, OPTIONS"
        )
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        from urllib.parse import urlparse

        path = urlparse(self.path).path
        token = self.headers.get("Authorization", "")

        users = {
            "Bearer fixture-admin": (
                "11111111-1111-4111-8111-111111111111",
                "admin"
            ),
            "Bearer fixture-member": (
                "22222222-2222-4222-8222-222222222222",
                "user"
            ),
        }

        account = users.get(token)

        if not account:
            return self.reply({"message": "Invalid session"}, 401)

        uid, role = account

        if path == "/auth/v1/user":
            return self.reply({
                "id": uid,
                "email": role + "@example.invalid",
                "aud": "authenticated",
                "role": "authenticated",
                "app_metadata": {},
                "user_metadata": {},
                "created_at": "2026-01-01T00:00:00Z"
            })

        if path == "/rest/v1/User":
            if "application/vnd.pgrst.object" in self.headers.get("Accept", ""):
                return self.reply({"role": role})
            return self.reply([{"role": role}])

        return self.reply({"message": "Unsupported route"}, 404)

    def do_POST(self):
        try:
            if self.headers.get("Authorization") != "Bearer synthetic-service-role":
                return self.reply({"message": "Forbidden"}, 403)

            prefix = "/rest/v1/rpc/"

            if not self.path.startswith(prefix):
                return self.reply({"message": "Unsupported route"}, 404)

            name = self.path[len(prefix):]

            if name not in ALLOWED:
                return self.reply({"message": "Unsupported RPC"}, 404)

            length = int(self.headers.get("Content-Length", "0"))

            if length > 8192:
                return self.reply({"message": "Payload too large"}, 413)

            payload = json.loads(self.rfile.read(length) or b"{}")

            import re
            if not isinstance(payload, dict) or not all(
                re.fullmatch(r"p_[a-z_]+", key)
                for key in payload
            ):
                return self.reply({"message": "Invalid arguments"}, 400)

            args = ",".join(
                key + "=>" + literal(value)
                for key, value in payload.items()
            )

            query = (
                "SET standard_conforming_strings=on;"
                "SET ROLE service_role;"
                "SELECT coalesce(to_jsonb(public."
                + name + "(" + args + ")),'null'::jsonb);"
            )

            result = subprocess.run(
                [
                    str(PG), "-XqAt",
                    "-h", SOCKET,
                    "-p", "55439",
                    "-U", "postgres",
                    "-d", "eppt_marketing_release_1796710462",
                    "-v", "ON_ERROR_STOP=1",
                    "-c", query,
                ],
                capture_output=True,
                text=True,
                timeout=15,
            )

            if result.returncode:
                return self.reply({"message": "Fixture RPC failed"}, 400)

            self.reply(json.loads(result.stdout))

        except Exception:
            self.reply({"message": "Fixture request failed"}, 500)

if __name__ == "__main__":
    server = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 43101), Handler
    )
    print("Marketing fixture ready on port 43101", flush=True)
    server.serve_forever()
