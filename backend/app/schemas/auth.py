from datetime import datetime, timezone
import re

from pydantic import Field, field_validator, model_validator

from app.schemas.agent import StrictRequestModel
from app.schemas.common import (
    CamelCaseModel,
    DeploymentEnvKey,
    OperatorRole,
    PepCredentialStatus,
)

USERNAME_PATTERN = re.compile(r"^[a-z0-9._-]{3,64}$")
EMAIL_PATTERN = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
PEP_SERVICE_ID_PATTERN = re.compile(r"^[a-z0-9_-]{3,80}$")


def _strip_required_text(value: object, label: str = "Field") -> object:
    if isinstance(value, str):
        cleaned = value.strip()
        if not cleaned:
            raise ValueError(f"{label} cannot be blank or whitespace-only.")
        return cleaned
    return value


def _validate_strong_password(password: str, *, username: str | None = None) -> str:
    if len(password) < 12 or len(password) > 128:
        raise ValueError("Password must be between 12 and 128 characters.")
    if any(ord(c) < 32 or ord(c) == 127 for c in password):
        raise ValueError("Password cannot contain control characters.")
    has_upper = any(c.isupper() for c in password)
    has_lower = any(c.islower() for c in password)
    has_digit = any(c.isdigit() for c in password)
    has_symbol = any(not c.isalnum() and not c.isspace() for c in password)
    if not (has_upper and has_lower and has_digit and has_symbol):
        raise ValueError(
            "Password must include uppercase, lowercase, digit, and special characters."
        )
    if username and username.lower() in password.lower():
        raise ValueError("Password must not contain the username.")
    return password


class OperatorResponse(CamelCaseModel):
    id: str
    username: str
    email: str
    full_name: str
    role: OperatorRole
    is_active: bool
    last_login_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class BootstrapAdminRequest(StrictRequestModel):
    username: str = Field(min_length=3, max_length=64)
    email: str = Field(min_length=5, max_length=180)
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=12, max_length=128)

    @field_validator("username", mode="before")
    @classmethod
    def _clean_username(cls, value: object) -> object:
        cleaned = _strip_required_text(value, "username")
        if isinstance(cleaned, str):
            norm = cleaned.lower()
            if not USERNAME_PATTERN.fullmatch(norm):
                raise ValueError("username must match ^[a-z0-9._-]{3,64}$.")
            return norm
        return cleaned

    @field_validator("email", mode="before")
    @classmethod
    def _clean_email(cls, value: object) -> object:
        cleaned = _strip_required_text(value, "email")
        if isinstance(cleaned, str):
            norm = cleaned.lower()
            if not EMAIL_PATTERN.fullmatch(norm):
                raise ValueError("Invalid email address format.")
            return norm
        return cleaned

    @field_validator("full_name", mode="before")
    @classmethod
    def _clean_full_name(cls, value: object) -> object:
        return _strip_required_text(value, "fullName")

    @model_validator(mode="after")
    def _validate_pw(self) -> "BootstrapAdminRequest":
        _validate_strong_password(self.password, username=self.username)
        return self


class OperatorCreateRequest(BootstrapAdminRequest):
    role: OperatorRole


class OperatorUpdateRequest(StrictRequestModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    role: OperatorRole | None = None
    is_active: bool | None = None

    @field_validator("full_name", mode="before")
    @classmethod
    def _clean_opt_name(cls, value: object) -> object:
        if value is None:
            return None
        return _strip_required_text(value, "fullName")

    @model_validator(mode="after")
    def _require_any_field(self) -> "OperatorUpdateRequest":
        if self.full_name is None and self.role is None and self.is_active is None:
            raise ValueError("At least one operator field must be supplied for update.")
        return self


class OperatorLoginRequest(StrictRequestModel):
    username: str = Field(min_length=3, max_length=180)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("username", mode="before")
    @classmethod
    def _clean_login_user(cls, value: object) -> object:
        cleaned = _strip_required_text(value, "username")
        return cleaned.lower() if isinstance(cleaned, str) else cleaned


class OperatorTokenResponse(CamelCaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    expires_at: datetime
    operator: OperatorResponse


class OperatorLogoutRequest(StrictRequestModel):
    all_sessions: bool = False


class OperatorChangePasswordRequest(StrictRequestModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)

    @model_validator(mode="after")
    def _check_new_pw(self) -> "OperatorChangePasswordRequest":
        _validate_strong_password(self.new_password)
        if self.current_password == self.new_password:
            raise ValueError("New password must differ from the current password.")
        return self


class PepCredentialCreateRequest(StrictRequestModel):
    service_id: str = Field(min_length=3, max_length=80)
    description: str = Field(min_length=5, max_length=300)
    environment: DeploymentEnvKey
    expires_at: datetime | None = None

    @field_validator("service_id", mode="before")
    @classmethod
    def _clean_service_id(cls, value: object) -> object:
        cleaned = _strip_required_text(value, "serviceId")
        if isinstance(cleaned, str):
            norm = cleaned.lower()
            if not PEP_SERVICE_ID_PATTERN.fullmatch(norm):
                raise ValueError("serviceId must match ^[a-z0-9_-]{3,80}$.")
            return norm
        return cleaned

    @field_validator("description", mode="before")
    @classmethod
    def _clean_desc(cls, value: object) -> object:
        return _strip_required_text(value, "description")

    @field_validator("expires_at")
    @classmethod
    def _validate_future_expiry(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        aware = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
        if aware <= datetime.now(timezone.utc):
            raise ValueError("expiresAt must be a future UTC timestamp.")
        return aware


class PepCredentialRotateRequest(StrictRequestModel):
    expires_at: datetime | None = None

    @field_validator("expires_at")
    @classmethod
    def _validate_future_expiry(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        aware = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
        if aware <= datetime.now(timezone.utc):
            raise ValueError("expiresAt must be a future UTC timestamp.")
        return aware


class PepCredentialResponse(CamelCaseModel):
    id: str
    service_id: str
    description: str
    environment: DeploymentEnvKey
    credential_id: str
    status: PepCredentialStatus
    issued_by: str
    expires_at: datetime | None = None
    last_used_at: datetime | None = None
    revoked_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class PepCredentialIssuedResponse(PepCredentialResponse):
    """Plaintext credential returned ONCE upon issuance or rotation; never persisted or echoed later."""

    issued_token: str
