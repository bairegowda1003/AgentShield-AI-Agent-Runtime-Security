from collections import deque
import math
import threading
import time

from fastapi import HTTPException, Request, status


class SlidingWindowRateLimiter:
    """
    Thread-safe bounded in-memory sliding-window rate limiter.
    Prunes expired buckets safely without ever evicting or resetting active windows.
    """

    def __init__(
        self,
        *,
        max_requests: int,
        window_seconds: int,
        action_label: str,
        max_buckets: int = 2048,
    ) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.action_label = action_label
        self.max_buckets = max_buckets
        self._buckets: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    @property
    def bucket_count(self) -> int:
        with self._lock:
            return len(self._buckets)

    def _prune_expired_buckets(self, cutoff: float) -> None:
        """Remove timestamps outside the window and delete only completely expired buckets."""
        stale_keys: list[str] = []
        for bucket_key, timestamps in self._buckets.items():
            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()
            if not timestamps:
                stale_keys.append(bucket_key)
        for stale_key in stale_keys:
            del self._buckets[stale_key]

    def enforce(self, key: str, *, now: float | None = None) -> None:
        current_time = time.monotonic() if now is None else now
        cutoff = current_time - self.window_seconds

        with self._lock:
            # Prune expired timestamps globally when approaching capacity or periodically.
            if key in self._buckets:
                bucket = self._buckets[key]
                while bucket and bucket[0] <= cutoff:
                    bucket.popleft()
                if len(bucket) >= self.max_requests:
                    oldest = bucket[0]
                    retry_after = max(1, math.ceil((oldest + self.window_seconds) - current_time))
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        headers={"Retry-After": str(retry_after)},
                        detail=(
                            f"Rate limit exceeded for {self.action_label}; "
                            f"retry in {retry_after}s."
                        ),
                    )
                bucket.append(current_time)
                return

            self._prune_expired_buckets(cutoff)

            # Fail closed on saturation rather than evicting any active window.
            if len(self._buckets) >= self.max_buckets:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    headers={"Retry-After": str(self.window_seconds)},
                    detail=(
                        f"Rate limiter capacity reached for {self.action_label}; "
                        f"retry in {self.window_seconds}s."
                    ),
                )

            self._buckets[key] = deque((current_time,))

    def cleanup_expired(self, *, now: float | None = None) -> int:
        """Explicitly prune expired buckets while leaving all active windows intact."""
        current_time = time.monotonic() if now is None else now
        cutoff = current_time - self.window_seconds
        with self._lock:
            before = len(self._buckets)
            self._prune_expired_buckets(cutoff)
            return before - len(self._buckets)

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
registration_rate_limiter = SlidingWindowRateLimiter(
    max_requests=10,
    window_seconds=60,
    action_label="agent registration",
    max_buckets=1024,
)
login_rate_limiter = SlidingWindowRateLimiter(
    max_requests=10,
    window_seconds=60,
    action_label="operator login",
    max_buckets=1024,
)
login_ip_rate_limiter = SlidingWindowRateLimiter(
    max_requests=30,
    window_seconds=60,
    action_label="operator login (per IP)",
    max_buckets=1024,
)
pep_evaluate_rate_limiter = SlidingWindowRateLimiter(
    max_requests=120,
    window_seconds=60,
    action_label="PEP policy evaluation",
    max_buckets=512,
)


def _client_key(request: Request, agent_id: str) -> str:
    client_host = request.client.host if request.client else "unknown"
    return f"{client_host}:{agent_id}"


def enforce_challenge_rate_limit(request: Request, agent_id: str) -> None:
    challenge_rate_limiter.enforce(_client_key(request, agent_id))


def enforce_verification_rate_limit(request: Request, agent_id: str) -> None:
    verify_rate_limiter.enforce(_client_key(request, agent_id))


def enforce_registration_rate_limit(request: Request) -> None:
    client_host = request.client.host if request.client else "unknown"
    registration_rate_limiter.enforce(f"reg:{client_host}")


def enforce_login_rate_limit(request: Request, username: str) -> None:
    client_host = request.client.host if request.client else "unknown"
    normalized_user = username.strip().lower()[:64] or "blank"
    login_ip_rate_limiter.enforce(f"login-ip:{client_host}")
    login_rate_limiter.enforce(f"login:{client_host}:{normalized_user}")


def enforce_pep_evaluate_rate_limit(service_id: str) -> None:
    pep_evaluate_rate_limiter.enforce(f"pep:{service_id}")
