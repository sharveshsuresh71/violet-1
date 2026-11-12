"""Command engine for the dashboard command bar and chat.

Only REAL, local, workspace-scoped actions are executed (tasks, memory, navigation, mode). Nothing here reaches
external systems. Anything not recognised returns None so the caller can hand it to the AI assistant."""
import re
from dataclasses import dataclass

MAX_ARG = 300
_PAGES = {"home": "overview", "overview": "overview", "dashboard": "overview", "assistant": "assistant", "chat": "assistant",
          "tasks": "tasks", "task": "tasks", "memory": "memory", "knowledge": "knowledge", "voice": "voice",
          "trust": "trust", "security": "trust", "settings": "settings"}


@dataclass(frozen=True)
class Parsed:
    name: str          # help | task | remember | list | done | go | mode
    arg: str = ""


_PATTERNS: list[tuple[str, re.Pattern]] = [
    ("help", re.compile(r"^(?:/help|help|what can you do\??)$", re.I)),
    ("list", re.compile(r"^(?:/tasks|what(?:'s| is) on my (?:list|plate)|(?:show|list|what(?:'s| is| are))\s+(?:me\s+)?(?:my\s+|the\s+)?(?:open\s+)?(?:tasks|to-?dos?|list)(?:\s+(?:on|for)\s+.*)?)\??$", re.I)),
    ("done", re.compile(r"^(?:/done|(?:mark|complete|finish)(?:\s+task)?|done(?:\s+with)?)\s+(.+)$", re.I)),
    ("task", re.compile(r"^(?:/task|add (?:a )?task(?: to)?|remind me to|new task|todo|to-?do)\s+(.+)$", re.I)),
    ("remember", re.compile(r"^(?:/remember|remember(?: that)?)\s+(.+)$", re.I)),
    ("mode", re.compile(r"^(?:(?:/mode|switch to|go|be)\s+)?(pup|puppy|big dog|big)\s+mode$|^(?:/mode|switch to|go|be)\s+(pup|puppy|big dog|big)$", re.I)),
    ("go", re.compile(r"^(?:/go|go to|open|show me|take me to)\s+(?:the\s+|my\s+)?([a-z ]{2,20})$", re.I)),
]


def parse(text: str) -> Parsed | None:
    t = " ".join(text.strip().split())
    if not t or len(t) > 2000:
        return None
    for name, rx in _PATTERNS:
        m = rx.match(t)
        if not m:
            continue
        arg = next((g for g in m.groups() if g), "").strip()[:MAX_ARG]
        if name == "go":
            page = _PAGES.get(arg.lower().rstrip("s") if arg.lower() not in _PAGES else arg.lower())
            if not page:
                return None      # "open the pod bay doors" is a question for the assistant, not a navigation
            return Parsed("go", page)
        if name == "mode":
            return Parsed("mode", "pup" if arg.lower() in ("pup", "puppy") else "big")
        if name in ("task", "remember", "done") and not arg:
            return None
        return Parsed(name, arg)
    return None


HELP = ("I can: add a task (“remind me to call Priya”), save a memory (“remember I prefer mornings”), "
        "list your tasks, complete one (“done 2” or “done call Priya”), open a page (“open tasks”), "
        "or switch my size (“switch to pup mode” / “big dog mode”). Anything else I'll treat as a question for the assistant.")
