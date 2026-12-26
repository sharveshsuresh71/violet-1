"""Duration-aware scheduling adapted from AIVA toolkit overlap logic (MIT)."""
from datetime import date, datetime, time, timedelta

def intervals_overlap(start_a: datetime, end_a: datetime,
                      start_b: datetime, end_b: datetime) -> bool:
    """Half-open interval overlap: adjacent appointments do not conflict."""
    return start_a < end_b and start_b < end_a

def available_slots(day: date, open_time: time, close_time: time,
                    duration_minutes: int, slot_minutes: int,
                    busy_intervals: list[tuple[datetime, datetime]]) -> list[dict[str, str]]:
    if open_time >= close_time:
        raise ValueError("Opening time must be earlier than closing time")
    if not 5 <= duration_minutes <= 480:
        raise ValueError("duration_minutes must be between 5 and 480")
    if not 5 <= slot_minutes <= 240:
        raise ValueError("slot_minutes must be between 5 and 240")
    cursor = datetime.combine(day, open_time)
    window_end = datetime.combine(day, close_time)
    duration = timedelta(minutes=duration_minutes)
    step = timedelta(minutes=slot_minutes)
    slots = []
    while cursor + duration <= window_end:
        end = cursor + duration
        if not any(intervals_overlap(cursor, end, busy_start, busy_end)
                   for busy_start, busy_end in busy_intervals):
            slots.append({"starts_at": cursor.isoformat(timespec="minutes"),
                          "ends_at": end.isoformat(timespec="minutes")})
        cursor += step
    return slots
