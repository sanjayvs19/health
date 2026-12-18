"""End-to-end smoke test for a running HealthSnap server (standard library only).

    python smoke_test.py                         # http://localhost:8000
    python smoke_test.py https://your-app.onrender.com

It creates a throw-away account, exercises the main flows, then deletes the account.
Run it after every deploy: a non-zero exit code means something is broken.
"""
import json
import sys
import time
import urllib.error
import urllib.request
import uuid

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000").rstrip("/")
failures = []

# Windows consoles default to a legacy code page; never crash while printing a response body.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def call(method, path, body=None, token=None, raw=None, headers=None):
    """Returns (status, parsed_json_or_text, response_headers)."""
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    hdrs = dict(headers or {})
    if body is not None:
        hdrs["Content-Type"] = "application/json"
    if token:
        hdrs["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=hdrs)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            status, text, rh = resp.status, resp.read().decode("utf-8", "replace"), resp.headers
    except urllib.error.HTTPError as err:
        status, text, rh = err.code, err.read().decode("utf-8", "replace"), err.headers
    try:
        return status, json.loads(text), rh
    except ValueError:
        return status, text, rh


def check(name, ok, detail=""):
    print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"  -> {detail}" if detail and not ok else ""))
    if not ok:
        failures.append(name)


def wait_until_up(timeout=120):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            if call("GET", "/api/health")[0] == 200:
                return True
        except Exception:
            pass
        print("  ...waiting for the server (free hosts take up to a minute to wake up)")
        time.sleep(5)
    return False


def main():
    print(f"Smoke test against {BASE}")
    if not wait_until_up():
        print("FAIL: server did not come up")
        return 1

    status, body, _ = call("GET", "/")
    served_site = isinstance(body, str) and "<div id=\"root\">" in body
    check("GET / returns the website (or the API banner)", status == 200 and (served_site or isinstance(body, dict)))
    print(f"        (website served by this server: {served_site})")
    status, body, _ = call("GET", "/api/does-not-exist")
    check("unknown /api path is a JSON 404, not the website", status == 404 and isinstance(body, dict), f"{status} {str(body)[:60]}")
    if served_site:
        status, body, _ = call("GET", "/some/deep/link")
        check("deep link falls back to index.html", status == 200 and "<div id=\"root\">" in str(body))

    email = f"smoke-{uuid.uuid4().hex[:10]}@example.com"
    password = "Sm0ke-test-pw"

    status, body, _ = call("POST", "/api/auth/signup", {"full_name": "Smoke Test", "email": email, "password": password})
    check("signup", status == 201 and "access_token" in body, f"{status} {body}")
    if status != 201:
        return 1
    token = body["access_token"]

    status, body, _ = call("POST", "/api/auth/login", {"email": email, "password": password})
    check("login", status == 200 and "access_token" in body, f"{status} {body}")
    status, _, _ = call("POST", "/api/auth/login", {"email": email, "password": "wrong-password"})
    check("wrong password is rejected", status == 401)
    status, _, _ = call("GET", "/api/auth/me")
    check("no token is rejected", status == 401)

    # --- profile update actually persists (used to 500 / silently do nothing) ---
    status, body, _ = call("PUT", "/api/users/me", {"full_name": "Smoke Renamed", "goals": ["Improve sleep"]}, token)
    check("PUT /users/me", status == 200, f"{status} {body}")
    status, body, _ = call("GET", "/api/auth/me", token=token)
    check("profile change persisted", status == 200 and body.get("full_name") == "Smoke Renamed" and body.get("goals") == ["Improve sleep"], str(body))

    # --- self-report routes (used to be shadowed by /wellness/{record_id}) ---
    status, body, _ = call("GET", "/api/wellness/self-report", token=token)
    check("GET /wellness/self-report", status == 200 and body == [], f"{status} {body}")
    status, body, _ = call("POST", "/api/wellness/self-report", {"feeling": "Good", "symptoms": "none", "severity": "Mild"}, token)
    check("POST /wellness/self-report", status == 201, f"{status} {body}")
    status, body, _ = call("GET", "/api/wellness/self-report", token=token)
    check("self-report is listed", status == 200 and len(body) == 1, f"{status} {body}")

    # --- no invented data for a brand-new account ---
    status, body, _ = call("GET", "/api/activity", token=token)
    check("GET /activity has no fabricated record", status == 200 and body.get("current") is None and all(d["steps"] == 0 for d in body.get("weeklyData", [])), str(body)[:200])
    status, body, _ = call("GET", "/api/sleep", token=token)
    check("GET /sleep has no fabricated record", status == 200 and body.get("current") is None, str(body)[:200])
    status, body, _ = call("GET", "/api/dashboard", token=token)
    check("dashboard is empty for a new account", status == 200 and body.get("activity") is None and body.get("sleep") is None and body.get("foodLogs") == [], str(body)[:300])

    status, _, _ = call("POST", "/api/activity", {"steps": 4321, "goal": 8000, "active_minutes": 30}, token)
    check("log activity", status == 201)
    status, body, _ = call("GET", "/api/dashboard", token=token)
    weekly = (body.get("activity") or {}).get("weeklyData", [])
    check("dashboard weekly chart uses the logged steps", status == 200 and len(weekly) == 7 and weekly[-1]["steps"] == 4321 and sum(d["steps"] for d in weekly[:-1]) == 0, str(weekly))

    status, body, _ = call("POST", "/api/ai/analyze", token=token)
    check("AI insights endpoint", status == 200 and all("0." not in p.get("correlation", "") for p in body.get("patterns", [])), str(body)[:200])

    # --- honest 'AI' features ---
    boundary = "----smoke"
    # A real model refuses a 1x1 image, so send a small colour gradient (not food -> 422).
    import struct, zlib
    size = 128
    rows = b"".join(b"\x00" + bytes(v for x in range(size) for v in (x * 2, y * 2, 120)) for y in range(size))
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    png = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
           + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))
    multipart = (
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"salad.png\"\r\nContent-Type: image/png\r\n\r\n"
    ).encode() + png + f"\r\n--{boundary}--\r\n".encode()
    status, body, _ = call("POST", "/api/food/analyze", raw=multipart, token=token,
                           headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    # Off -> 501. On -> a model verdict (a 1x1 pixel is "not food" -> 422). Never the old canned meal.
    canned = isinstance(body, dict) and body.get("food_name") == "Fresh Garden Greens & Protein Bowl"
    check("food photo analysis does not invent a result", status in (501, 422, 429) and not canned, f"{status} {str(body)[:120]}")

    # --- password reset must not leak the key or reveal which e-mails exist ---
    status, known, _ = call("POST", "/api/auth/forgot-password", {"email": email})
    status2, unknown, _ = call("POST", "/api/auth/forgot-password", {"email": f"nobody-{uuid.uuid4().hex[:8]}@example.com"})
    check("forgot-password does not return the reset key", status == 200 and known.get("reset_token") is None,
          "reset_token is in the response - anyone can take over any account (is EXPOSE_RESET_TOKEN on?)")
    check("forgot-password answers identically for unknown e-mails",
          status2 == 200 and known.get("message") == unknown.get("message"))

    # --- account deletion really deletes ---
    status, _, _ = call("DELETE", "/api/users/me", token=token)
    check("DELETE /users/me", status == 204, str(status))
    status, _, _ = call("GET", "/api/auth/me", token=token)
    check("token stops working after deletion", status == 401, str(status))
    status, _, _ = call("POST", "/api/auth/login", {"email": email, "password": password})
    check("deleted account cannot log in", status == 401, str(status))

    print()
    if failures:
        print(f"{len(failures)} check(s) FAILED: " + "; ".join(failures))
        return 1
    print("All checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
