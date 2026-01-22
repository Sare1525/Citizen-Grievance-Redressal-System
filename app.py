import os, datetime, uuid, smtplib, re
from email.mime.text import MIMEText
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from werkzeug.utils import secure_filename
import jwt

# --- Config ---
FLASK_PORT = int(os.getenv("FLASK_PORT", "4000"))
CORS_ORIGIN = os.getenv("CORS_ORIGIN", "http://127.0.0.1:5500")
JWT_SECRET = os.getenv("JWT_SECRET", "dev-secret")

# SMTP (optional; leave blank to log emails to console)
SMTP_HOST = os.getenv("SMTP_HOST", "")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASS = os.getenv("SMTP_PASS", "")
SMTP_FROM = os.getenv("SMTP_FROM", "grievance@example.com")

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

# --- App setup ---
app = Flask(__name__)
CORS(app, origins=[CORS_ORIGIN])

# --- In-memory stores ---
USERS = [
    {"id": "u1", "username": "citizen1",  "email": "citizen1@grievance.local",  "password": "pass123", "role": "citizen"},
    {"id": "u2", "username": "official1", "email": "official1@grievance.local", "password": "pass123", "role": "official"},
    {"id": "u3", "username": "admin1",    "email": "admin1@grievance.local",    "password": "pass123", "role": "admin"},
]
COMPLAINTS = {}     # cid -> complaint dict
HISTORY = {}        # cid -> list of history entries
ATTACHMENTS = {}    # cid -> list of attachments

# --- Helpers ---
def now_iso(): return datetime.datetime.utcnow().isoformat()

def issue_token(user):
    return jwt.encode(
        {"sub": user["id"], "username": user["username"], "email": user["email"], "role": user["role"],
         "exp": datetime.datetime.utcnow() + datetime.timedelta(minutes=60)},
        JWT_SECRET, algorithm="HS256"
    )

def require_token():
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "): return None
    token = auth.split(" ", 1)[1]
    try: return jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except: return None

def require_role(*roles):
    payload = require_token()
    if not payload: return None, ("Invalid token", 401)
    if roles and payload.get("role") not in roles: return None, ("Forbidden", 403)
    return payload, None

def send_email(to, subject, html_body):
    # Demo: log to console
    print(f"[EMAIL] To: {to}\nSubject: {subject}\n{html_body}\n---")
    # Real SMTP if configured
    if SMTP_HOST and SMTP_USER and SMTP_PASS and to:
        try:
            msg = MIMEText(html_body, "html", "utf-8")
            msg["Subject"] = subject
            msg["From"] = SMTP_FROM
            msg["To"] = to
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
                server.starttls()
                server.login(SMTP_USER, SMTP_PASS)
                server.send_message(msg)
        except Exception as e:
            print(f"[EMAIL ERROR] {e}")

# --- i18n email templates ---
EMAIL_TEMPLATES = {
    "en": lambda cid, status, note, by, when: f"""
    <div style='font-family:Segoe UI,Arial'>
      <h2>Complaint {cid} updated</h2>
      <p><b>Status:</b> {status}</p>
      <p><b>Note:</b> {note or '-'} </p>
      <p><b>Updated by:</b> {by}</p>
      <p><b>Time:</b> {when}</p>
      <hr><small>Grievance System</small>
    </div>""",
    "es": lambda cid, status, note, by, when: f"""
    <div style='font-family:Segoe UI,Arial'>
      <h2>Queja {cid} actualizada</h2>
      <p><b>Estado:</b> {status}</p>
      <p><b>Nota:</b> {note or '-'} </p>
      <p><b>Actualizado por:</b> {by}</p>
      <p><b>Hora:</b> {when}</p>
      <hr><small>Sistema de Quejas</small>
    </div>""",
    "fr": lambda cid, status, note, by, when: f"""
    <div style='font-family:Segoe UI,Arial'>
      <h2>Plainte {cid} mise à jour</h2>
      <p><b>Statut :</b> {status}</p>
      <p><b>Note :</b> {note or '-'} </p>
      <p><b>Mis à jour par :</b> {by}</p>
      <p><b>Heure :</b> {when}</p>
      <hr><small>Système de Réclamations</small>
    </div>""",
    "ta": lambda cid, status, note, by, when: f"""
    <div style='font-family:Segoe UI,Arial'>
      <h2>புகார் {cid} புதுப்பிக்கப்பட்டது</h2>
      <p><b>நிலை:</b> {status}</p>
      <p><b>குறிப்பு:</b> {note or '-'} </p>
      <p><b>புதுப்பித்தவர்:</b> {by}</p>
      <p><b>நேரம்:</b> {when}</p>
      <hr><small>Grievance System</small>
    </div>"""
}

# --- Rate limit + profanity guard (lightweight) ---
RATE_WINDOW_SEC = 60
RATE_MAX_PER_WINDOW = 3
recent_submits = {}  # {username: [timestamps]}
BAD_WORDS = {"damn", "hell"}  # demo list

def is_profane(text):
    return any(re.search(rf"\b{re.escape(w)}\b", text, flags=re.IGNORECASE) for w in BAD_WORDS)

def check_rate(username):
    now = datetime.datetime.utcnow().timestamp()
    arr = recent_submits.get(username, [])
    arr = [t for t in arr if now - t < RATE_WINDOW_SEC]
    if len(arr) >= RATE_MAX_PER_WINDOW:
        recent_submits[username] = arr
        return False
    arr.append(now)
    recent_submits[username] = arr
    return True

# --- Health ---
@app.get("/health")
def health():
    return jsonify({"ok": True, "time": now_iso()})

# --- Auth ---
@app.post("/auth/signup")
def signup():
    data = request.get_json(force=True)
    username = data.get("username")
    password = data.get("password")
    role = data.get("role", "citizen")

    if not username or not password:
        return jsonify({"error": "Username and password required"}), 400
    if any(u["username"] == username for u in USERS):
        return jsonify({"error": "User exists"}), 409

    uid = "u" + str(len(USERS) + 1)
    email = f"{username}@grievance.local"  # auto email
    USERS.append({"id": uid, "username": username, "email": email, "password": password, "role": role})
    return jsonify({"ok": True, "email": email})

@app.post("/auth/login")
def login():
    data = request.get_json(force=True)
    identifier = data.get("username") or data.get("email")
    password = data.get("password")
    user = next((u for u in USERS if (u["username"] == identifier or u["email"] == identifier) and u["password"] == password), None)
    if not user:
        return jsonify({"error": "Unauthorized"}), 401
    return jsonify({"token": issue_token(user), "role": user["role"], "email": user["email"]})

# --- Attachments ---
ALLOWED_EXT = {"png", "jpg", "jpeg", "gif", "pdf"}

def allowed_file(name):
    return "." in name and name.rsplit(".", 1)[1].lower() in ALLOWED_EXT

@app.post("/api/complaints/<cid>/attachments")
def upload_attachment(cid):
    payload = require_token()
    if not payload:
        return jsonify({"error": "Unauthorized"}), 401
    comp = COMPLAINTS.get(cid)
    if not comp:
        return jsonify({"error": "Not found"}), 404

    if "file" not in request.files:
        return jsonify({"error": "No file"}), 400
    f = request.files["file"]
    if f.filename == "":
        return jsonify({"error": "Empty filename"}), 400
    if not allowed_file(f.filename):
        return jsonify({"error": "Invalid file type"}), 400

    safe = secure_filename(f.filename)
    server_name = f"{cid}-{uuid.uuid4().hex[:8]}-{safe}"
    path = os.path.join(UPLOAD_DIR, server_name)
    f.save(path)

    ATTACHMENTS.setdefault(cid, []).append({
        "filename": server_name,
        "original": safe,
        "url": f"/uploads/{server_name}",
        "uploaded": now_iso()
    })
    return jsonify({"ok": True, "filename": server_name, "original": safe})

@app.get("/uploads/<name>")
def serve_upload(name):
    return send_from_directory(UPLOAD_DIR, name)

# --- Complaints ---
@app.post("/api/complaints")
def create_complaint():
    payload = require_token()
    if not payload:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(force=True)
    desc = data.get("description", "")
    if not desc or len(desc) < 10:
        return jsonify({"error": "Description too short"}), 400
    if is_profane(desc):
        return jsonify({"error": "Inappropriate language detected"}), 400
    if not check_rate(payload["username"]):
        return jsonify({"error": "Rate limit exceeded. Try again later."}), 429

    cid = "c-" + str(uuid.uuid4())[:8]
    ctype = (data.get("type") or "other").strip().lower()
    COMPLAINTS[cid] = {
        "id": cid,
        "type": ctype if ctype in {"sanitation","water","electricity","safety","other"} else "other",
        "description": desc,
        "anonymous": data.get("anonymous", False),
        "status": "submitted",
        "created": now_iso(),
        "user": payload["username"]
    }
    HISTORY[cid] = [{"status": "submitted", "note": "", "updated": now_iso(), "by": payload["username"]}]
    ATTACHMENTS[cid] = []
    return jsonify({"id": cid, "ok": True})

@app.get("/api/complaints/<cid>")
def get_complaint(cid):
    payload = require_token()
    if not payload:
        return jsonify({"error": "Unauthorized"}), 401
    comp = COMPLAINTS.get(cid)
    if not comp:
        return jsonify({"error": "Not found"}), 404
    return jsonify({**comp, "history": HISTORY.get(cid, []), "attachments": ATTACHMENTS.get(cid, [])})

@app.patch("/api/complaints/<cid>/status")
def update_complaint(cid):
    payload, err = require_role("official", "admin")
    if err:
        return jsonify({"error": err[0]}), err[1]
    comp = COMPLAINTS.get(cid)
    if not comp:
        return jsonify({"error": "Not found"}), 404

    data = request.get_json(force=True)
    new_status = (data.get("status", comp["status"]) or comp["status"]).strip().lower()
    note = data.get("note", "")
    comp["status"] = new_status
    HISTORY[cid].append({"status": new_status, "note": note, "updated": now_iso(), "by": payload["username"]})

    # Notify user by email if not anonymous
    if not comp["anonymous"]:
        user = next((u for u in USERS if u["username"] == comp["user"]), None)
        if user and user.get("email"):
            lang = data.get("lang") or request.args.get("lang") or "en"
            tpl = EMAIL_TEMPLATES.get(lang, EMAIL_TEMPLATES["en"])
            html = tpl(cid, new_status, note, payload["username"], now_iso())
            send_email(user["email"], f"Complaint {cid} updated", html)

    return jsonify({"ok": True, "id": cid})

# --- Analytics (fixed) ---
@app.get("/api/analytics")
def analytics():
    payload, err = require_role("official", "admin")
    if err:
        return jsonify({"error": err[0]}), err[1]

    counts = {"sanitation": 0, "water": 0, "electricity": 0, "safety": 0, "other": 0}
    for c in COMPLAINTS.values():
        t = (c.get("type") or "other").strip().lower()
        if t not in counts: t = "other"
        counts[t] += 1
    return jsonify(counts)

@app.get("/api/analytics/status")
def analytics_status():
    payload, err = require_role("official", "admin")
    if err:
        return jsonify({"error": err[0]}), err[1]

    counts = {"submitted": 0, "under_review": 0, "in_progress": 0, "resolved": 0, "rejected": 0}
    for c in COMPLAINTS.values():
        s = (c.get("status") or "submitted").strip().lower()
        if s not in counts: s = "submitted"
        counts[s] += 1
    return jsonify(counts)

# --- Export CSV/JSON ---
@app.get("/api/export")
def export_data():
    payload, err = require_role("official", "admin")
    if err:
        return jsonify({"error": err[0]}), err[1]
    fmt = request.args.get("format", "csv")
    comps = list(COMPLAINTS.values())
    if fmt == "json":
        return jsonify([{
            "id": c["id"], "type": c["type"], "status": c["status"], "anonymous": c["anonymous"],
            "user": c["user"], "created": c["created"]
        } for c in comps])
    # CSV
    lines = ["id,type,status,anonymous,user,created"]
    for c in comps:
        lines.append(f"{c['id']},{c['type']},{c['status']},{c['anonymous']},{c['user']},{c['created']}")
    return ("\n".join(lines), 200, {"Content-Type": "text/csv", "Content-Disposition": "attachment; filename=complaints.csv"})

if __name__ == "__main__":
    app.run(port=FLASK_PORT, debug=True)