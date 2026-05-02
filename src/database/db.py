from src.database.config import supabase
import bcrypt

from datetime import datetime
import pytz

ist = pytz.timezone("Asia/Kolkata")

now = datetime.now(ist).isoformat()

# =========================
# 🔐 AUTH (ADMIN)
# =========================
def hash_pass(pwd):
    return bcrypt.hashpw(pwd.encode(), bcrypt.gensalt()).decode()


def check_pass(pwd, hashed):
    return bcrypt.checkpw(pwd.encode(), hashed.encode())


def check_admin_exists(username):
    res = supabase.table("admins") \
        .select("username") \
        .eq("username", username) \
        .execute()

    return len(res.data) > 0


def create_admin(username, password, name):
    data = {
        "username": username,
        "password": hash_pass(password),
        "name": name
    }

    res = supabase.table("admins").insert(data).execute()
    return res.data


def admin_login(username, password):
    res = supabase.table("admins") \
        .select("*") \
        .eq("username", username) \
        .execute()

    if res.data:
        admin = res.data[0]

        if check_pass(password, admin["password"]):
            return admin

    return None


# =========================
# 👷 WORKERS
# =========================
def get_all_workers():
    res = supabase.table("workers").select("*").execute()
    return res.data or []


def get_worker_by_id(worker_id):
    res = supabase.table("workers") \
        .select("*") \
        .eq("worker_id", worker_id) \
        .execute()

    return res.data[0] if res.data else None


def create_worker(name, hourly_rate=0, face_embedding=None, voice_embedding=None):
    data = {
        "name": name,
        "hourly_rate": hourly_rate,
        "face_embedding": face_embedding,
        "voice_embedding": voice_embedding
    }

    res = supabase.table("workers").insert(data).execute()
    return res.data


# =========================
# 🎤 VOICE + FACE HELPERS
# =========================
def get_all_worker_voice_embeddings():
    workers = get_all_workers()

    # return dict: {worker_id: embedding}
    return {
        w["worker_id"]: w.get("voice_embedding")
        for w in workers if w.get("voice_embedding")
    }


def get_all_worker_face_embeddings():
    workers = get_all_workers()

    return {
        w["worker_id"]: w.get("face_embedding")
        for w in workers if w.get("face_embedding")
    }


# =========================
# ⏱️ ATTENDANCE
# =========================
def check_in_worker(worker_id):

    from datetime import datetime
    import pytz

    ist = pytz.timezone("Asia/Kolkata")
    now = datetime.now(ist).isoformat()

    existing = supabase.table("attendance_logs") \
        .select("*") \
        .eq("worker_id", worker_id) \
        .is_("check_out", None) \
        .execute()

    if existing.data:
        return {"status": False, "msg": "Already checked in"}

    supabase.table("attendance_logs").insert({
        "worker_id": worker_id,
        "check_in": now,
        "check_out": None
    }).execute()

    return {"status": True, "msg": "Check-in successful"}

def check_out_worker(worker_id):

    res = supabase.table("attendance_logs") \
        .select("*") \
        .eq("worker_id", worker_id) \
        .is_("check_out", None) \
        .limit(1) \
        .execute()

    if not res.data:
        return {"status": False, "msg": "No active session"}

    record = res.data[0]

    # =========================
    # SAFE DATETIME PARSING
    # =========================
    raw_time = record["check_in"]

    # normalize ISO format safely
    if "." in raw_time:
        date_part, micro = raw_time.split(".")
        micro = (micro + "000000")[:6]   # force 6 digits
        raw_time = f"{date_part}.{micro}"

    check_in_time = datetime.fromisoformat(raw_time.replace("Z", ""))

    now = datetime.utcnow()

    hours = (now - check_in_time).total_seconds() / 3600

    supabase.table("attendance_logs") \
        .update({
            "check_out": now.isoformat(),
            "hours_worked": round(hours, 2),
            "is_overtime": hours > 8
        }) \
        .eq("id", record["id"]) \
        .execute()

    return {
        "status": True,
        "msg": f"Worked {round(hours,2)} hrs",
        "hours": round(hours,2)
    }

def get_worker_attendance(worker_id):
    res = supabase.table("attendance_logs") \
        .select("*") \
        .eq("worker_id", worker_id) \
        .execute()

    return res.data or []


# =========================
# 💰 PAYROLL
# =========================
def calculate_worker_salary(worker_id):
    logs = get_worker_attendance(worker_id)
    worker = get_worker_by_id(worker_id)

    if not worker:
        return None

    total_hours = sum((log.get("hours_worked") or 0) for log in logs)

    overtime_hours = sum(
        max(0, (log.get("hours_worked") or 0) - 8) for log in logs
    )

    rate = worker.get("hourly_rate", 0)

    salary = total_hours * rate

    return {
        "total_hours": round(total_hours, 2),
        "overtime_hours": round(overtime_hours, 2),
        "salary": round(salary, 2)
    }
