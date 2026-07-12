# CampusCheck — Setup & Multi-Machine Guide

How to get this project running on a new laptop, and how to work on it
across more than one machine without losing changes.

---

## First-time setup on a new laptop

### 1. Clone the repo
```powershell
git clone https://github.com/Mayur280star/CampusCheck.git
cd CampusCheck
git checkout v2        # or whichever branch you're working on
```

### 2. Create the `.env` file (NOT in git — holds secrets)
Create a file named `.env` in the CampusCheck root with:
```
SUPABASE_URL=<your-supabase-url>
SUPABASE_KEY=<your-supabase-key>
```
Copy the real values from your other laptop's `.env`.
Transfer them privately (password manager / USB / secure note) —
never through git, chat, or email.

### 3. Python backend (the `venv/` folder is NOT in git)
```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 4. React frontend (`node_modules/` is NOT in git)
```powershell
cd frontend
npm install
```

---

## What is NOT stored in git (recreate on each machine)
- `.env`         → your Supabase secrets
- `venv/`        → Python virtual environment
- `node_modules/`→ frontend dependencies (rebuilt by `npm install`)
- `__pycache__/`, `dist/` → build/cache output

Everything else (source code) is in the repo.

---

## Working across two laptops — the one rule

**Pull before you start. Push before you stop.**

```powershell
# START of a work session
git pull

# END of a work session
git add -A
git commit -m "describe what you changed"
git push
```

If you push from Laptop A and forget to pull on Laptop B before
committing, git will ask you to merge. Not a disaster — just pull first
to avoid it.

---

## Handy commands
```powershell
git status                 # what's changed
git log --oneline -5       # recent commits
git branch -a              # list branches (local + remote)
git checkout -b <name>     # start a new branch
```
