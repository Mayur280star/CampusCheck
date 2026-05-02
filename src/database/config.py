import os
from dotenv import load_dotenv
from supabase import create_client, Client

# 👇 Go 2 levels up to reach project root
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../"))

env_path = os.path.join(BASE_DIR, ".env")

print("ENV PATH:", env_path)  # debug

load_dotenv(dotenv_path=env_path)

url = os.getenv("SUPABASE_URL", "").strip()
key = os.getenv("SUPABASE_KEY", "").strip()

print("DEBUG URL:", repr(url))

if not url or not url.startswith("https://"):
    raise ValueError(f"❌ Invalid Supabase URL: {repr(url)}")

if not key:
    raise ValueError("❌ Missing Supabase Key")

supabase: Client = create_client(url, key)