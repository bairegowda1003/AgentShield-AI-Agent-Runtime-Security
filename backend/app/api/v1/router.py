from fastapi import APIRouter

from app.api.v1.agents import router as agents_router
from app.api.v1.approvals import router as approvals_router
from app.api.v1.audit import router as audit_router
from app.api.v1.auth import auth_router, operators_router
from app.api.v1.gateway import router as gateway_router
from app.api.v1.health import router as health_router
from app.api.v1.pep import router as pep_router
from app.api.v1.policies import router as policies_router
from app.api.v1.tools import router as tools_router

api_v1_router = APIRouter()
api_v1_router.include_router(health_router)
api_v1_router.include_router(auth_router)
api_v1_router.include_router(operators_router)
api_v1_router.include_router(pep_router)
api_v1_router.include_router(agents_router)
api_v1_router.include_router(policies_router)
api_v1_router.include_router(approvals_router)
api_v1_router.include_router(audit_router)
api_v1_router.include_router(tools_router)
api_v1_router.include_router(gateway_router)
