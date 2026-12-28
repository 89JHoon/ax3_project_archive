from collections import OrderedDict, deque
from math import ceil
from time import monotonic

from fastapi import HTTPException


class WriteLimits:
    """Bounded, per-process rolling windows. Called from async routes without awaiting."""

    def __init__(self):
        self.windows = OrderedDict()

    def check(self, key, limit, seconds=60):
        now = monotonic()
        times = self.windows.setdefault(key, deque())
        self.windows.move_to_end(key)
        if len(self.windows) > 20000:
            self.windows.popitem(last=False)
        while times and times[0] <= now - seconds:
            times.popleft()
        if len(times) >= limit:
            wait = max(1, ceil(times[0] + seconds - now))
            raise HTTPException(
                429,
                "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
                headers={"Retry-After": str(wait)},
            )
        times.append(now)
