from collections import defaultdict, deque
import math
import threading
import time

from fastapi import HTTPException, Request, status


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter for single-process local runtime."""

    def __init__(self, *, max_requests: int, window_seconds: int, action_label: str) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.action_label = action_label
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def enforce(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds

        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self.max_requests:
                oldest = bucket[0]
                retry_after = max(1, math.ceil((oldest + self.window_seconds) - now))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    headers={"Retry-After": str(retry_after)},
                    detail=(
                        f"Rate limit exceeded for {self.action_label}; "
                        f"retry in {retry_after}s."
                    ),
                )

            bucket.append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


challenge_rate_limiter = SlidingWindowRateLimiter(
    max_requests=5,
    window_seconds=60,
    action_label="challenge issuance",
)
verify_rate_limiter = SlidingWindowRateLimiter(
    max_requests=10,
    window_seconds=60,
    action_label="cryptographic verification",
)


def _client_key(request: Request, agent_id: str) -> str:
    client_host = request.client.host if request.client else "unknown"
    return f"{client_host}:{agent_id}"


def enforce_challenge_rate_limit(request: Request, agent_id: str) -> None:
    challenge_rate_limiter.enforce(_client_key(request, agent_id))


def enforce_verification_rate_limit(request: Request, agent_id: str) -> None:
    verify_rate_limiter.enforce(_client_key(request, agent_id))
