from dataclasses import dataclass


@dataclass(frozen=True)
class SecurityEngineInvariants:
    """
    Non-negotiable architectural invariants for upcoming Phase 2B security modules.
    Authoritative enforcement lives only in deterministic backend services (never eval() or LLMs).
    """

    forbid_dynamic_eval: bool = True
    llm_authoritative_decisions: bool = False
    fail_closed_by_default: bool = True
    audit_log_append_only: bool = True


SECURITY_INVARIANTS = SecurityEngineInvariants()
