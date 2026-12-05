"""Worker entrypoint. Currently runs ONE job on a loop: retention purge. No Redis queue is wired yet."""
import os, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "api"))
from app.db import SessionLocal  # noqa: E402
from app.jobs import purge_expired_messages, run_due_automations  # noqa: E402

if __name__ == "__main__":
    interval = int(os.getenv("WORKER_INTERVAL_SECONDS", "3600"))
    while True:
        with SessionLocal() as db:
            print(f"retention purge removed {purge_expired_messages(db)} messages", flush=True)
            print(f"automations run: {run_due_automations(db)}", flush=True)
        if os.getenv("WORKER_ONCE"): break
        time.sleep(interval)
