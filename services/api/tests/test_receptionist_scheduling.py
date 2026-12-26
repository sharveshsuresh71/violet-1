from datetime import date, datetime, time
import pytest
from app.receptionist.scheduling import available_slots, intervals_overlap

def test_interval_overlap_uses_half_open_ranges():
    assert intervals_overlap(datetime(2026, 12, 26, 10), datetime(2026, 12, 26, 11),
                             datetime(2026, 12, 26, 10, 30), datetime(2026, 12, 26, 11, 30))
    assert not intervals_overlap(datetime(2026, 12, 26, 10), datetime(2026, 12, 26, 11),
                                 datetime(2026, 12, 26, 11), datetime(2026, 12, 26, 12))

def test_available_slots_skip_overlaps_and_fit_duration():
    slots = available_slots(date(2026, 12, 28), time(9), time(11), 30, 30,
        [(datetime(2026, 12, 28, 9, 30), datetime(2026, 12, 28, 10, 30))])
    assert slots == [
        {"starts_at": "2026-12-28T09:00", "ends_at": "2026-12-28T09:30"},
        {"starts_at": "2026-12-28T10:30", "ends_at": "2026-12-28T11:00"},
    ]

def test_available_slots_reject_invalid_window():
    with pytest.raises(ValueError):
        available_slots(date(2026, 12, 28), time(18), time(9), 30, 15, [])
