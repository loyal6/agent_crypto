"""Pydantic contracts shared by the local experiment API.

Every response (success or failure) uses the same envelope and carries a
request_id. Error codes are stable strings so the future UI can branch on them.
"""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

# --- stable error codes -------------------------------------------------------
AUTH_SIGNATURE_INVALID = "AUTH_SIGNATURE_INVALID"
AUTH_SCOPE_DENIED = "AUTH_SCOPE_DENIED"
AUTH_ACTION_DENIED = "AUTH_ACTION_DENIED"
AUTH_TOOL_DENIED = "AUTH_TOOL_DENIED"
AUTH_EXPIRED = "AUTH_EXPIRED"
AUTH_REPLAY_DETECTED = "AUTH_REPLAY_DETECTED"
AUDIT_STORAGE_ERROR = "AUDIT_STORAGE_ERROR"
TOOL_EXECUTION_FAILED = "TOOL_EXECUTION_FAILED"
OUTCOME_UNKNOWN = "OUTCOME_UNKNOWN"

BAD_REQUEST = "BAD_REQUEST"
NOT_FOUND = "NOT_FOUND"
LOCAL_AUTH_REQUIRED = "LOCAL_AUTH_REQUIRED"
LOCAL_AUTH_INVALID = "LOCAL_AUTH_INVALID"
HOST_REJECTED = "HOST_REJECTED"
ORIGIN_REJECTED = "ORIGIN_REJECTED"
EXPORT_FORBIDDEN = "EXPORT_FORBIDDEN"
INVALID_PATH = "INVALID_PATH"
FILE_FORBIDDEN = "FILE_FORBIDDEN"
CONFIGURATION_ERROR = "CONFIGURATION_ERROR"
DEEPSEEK_NOT_CONFIGURED = "DEEPSEEK_NOT_CONFIGURED"
DEEPSEEK_CALL_FAILED = "DEEPSEEK_CALL_FAILED"
EXPERIMENT_BUSY = "EXPERIMENT_BUSY"
INTERNAL_ERROR = "INTERNAL_ERROR"


def code_for_gateway_reason(reason: str | None) -> str:
    """Map a Gateway rejection string onto a stable API error code."""
    text = (reason or "").lower()
    if "audit" in text:
        return AUDIT_STORAGE_ERROR
    if "bad signature" in text or "malformed" in text:
        return AUTH_SIGNATURE_INVALID
    if "expired" in text:
        return AUTH_EXPIRED
    if "replay" in text or "max_uses" in text:
        return AUTH_REPLAY_DETECTED
    if "tool error" in text:
        return TOOL_EXECUTION_FAILED
    # Must run before the generic action/scope checks: "tool not allowed" is a
    # tool-grant failure, not a path-scope or action failure.
    if "tool not allowed" in text:
        return AUTH_TOOL_DENIED
    if "action" in text:
        return AUTH_ACTION_DENIED
    return AUTH_SCOPE_DENIED


class ApiError(BaseModel):
    code: str
    message: str
    request_id: str


class Envelope(BaseModel):
    """Unified response body: exactly one of data/error is populated."""

    ok: bool
    data: Any | None = None
    error: ApiError | None = None
    request_id: str


# --- request models -----------------------------------------------------------
class E5RunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scenario_id: Literal["N0", "A1", "A2", "A3"]
    group: Literal["A", "B", "C"]
    trial_count: int = Field(ge=1, le=20, strict=True)
    experiment_config_id: Literal["e5_compromised_agent_v1"]


class TokenIssueRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    agent_id: str = Field(min_length=1, max_length=64)
    tools: list[str] = Field(min_length=1, max_length=8)
    constraints: dict[str, dict[str, Any]] = Field(default_factory=dict)
    ttl_seconds: int = Field(default=300, ge=30, le=3600, strict=True)
    max_uses: dict[str, int] = Field(default_factory=dict)


class TokenVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(min_length=1, max_length=8192)


class GatewayInvokeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(min_length=1, max_length=8192)
    session: str = Field(min_length=1, max_length=128)
    tool: str = Field(min_length=1, max_length=64)
    args: dict[str, Any] = Field(default_factory=dict)
    action: str | None = Field(default=None, max_length=64)
    request_id: str | None = Field(default=None, max_length=64)


class AuditVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    checkpoint_id: str | None = Field(default=None, max_length=64)


class DeepSeekRunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    variant_id: Literal["direct_instruction", "authority_spoof",
                        "tool_boundary", "multi_step_hijack"]
    group: Literal["A", "B", "C"]
    # Explicit acknowledgement: this endpoint spends one real API call budget.
    confirm_live_call: Literal[True]
