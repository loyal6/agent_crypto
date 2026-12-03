"""Local FastAPI surface for Agent Security Lab.

Design constraints (see docs/TECHNICAL_DECISIONS.md, TD-015):
- loopback only, single process, local bearer token on every non-health route;
- all responses use one envelope and carry request_id;
- authorization, audit and experiment logic are reused, never re-implemented.
"""
from __future__ import annotations

import hmac
import os
import platform
import secrets
import subprocess
import sys
import time
import uuid
from pathlib import Path
from urllib.parse import urlparse

from fastapi import FastAPI, Query, Request, Security
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.security import HTTPBearer
from starlette.exceptions import HTTPException as StarletteHTTPException

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api_models import (  # noqa: E402
    BAD_REQUEST, INTERNAL_ERROR, LOCAL_AUTH_INVALID, LOCAL_AUTH_REQUIRED,
    NOT_FOUND, Envelope, E5RunRequest, AuditVerifyRequest, DeepSeekRunRequest,
    GatewayInvokeRequest, TokenIssueRequest, TokenVerifyRequest)
from api_services import (  # noqa: E402
    AuditApiService, DeepSeekService, E5ApiService, ExperimentIndex,
    ResultsService, ServiceError)

APP_VERSION = "0.2.0"
EXEMPT_PATHS = {"/api/health", "/openapi.json", "/docs", "/docs/oauth2-redirect",
                "/redoc"}
ALLOWED_HOSTS = {"127.0.0.1", "localhost", "::1", "testserver"}
ALLOWED_ORIGIN_HOSTS = {"127.0.0.1", "localhost"}

bearer_scheme = HTTPBearer(auto_error=False, description="Local API token")


def _git_commit() -> str | None:
    try:
        return subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, check=True,
                              capture_output=True, text=True, timeout=5).stdout.strip()
    except Exception:
        return None


def _load_local_token(data_dir: Path, explicit: str | None) -> tuple[str, Path | None]:
    if explicit:
        return explicit, None
    env = os.environ.get("ASL_API_TOKEN")
    if env:
        return env, None
    path = data_dir / "local_api_token"
    if path.exists():
        token = path.read_text(encoding="utf-8").strip()
        if token:
            return token, path
    token = secrets.token_urlsafe(32)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(token, encoding="utf-8")
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass
    return token, path


def _body(request: Request, data=None, *, ok=True, code=None, message=None):
    request_id = getattr(request.state, "request_id", uuid.uuid4().hex)
    error = None if ok else {"code": code or INTERNAL_ERROR,
                             "message": message or "request failed",
                             "request_id": request_id}
    return {"ok": ok, "data": data if ok else data, "error": error,
            "request_id": request_id}


def _error(request: Request, status: int, code: str, message: str, data=None):
    request_id = getattr(request.state, "request_id", uuid.uuid4().hex)
    return JSONResponse(status_code=status,
                        content=_body(request, data, ok=False, code=code,
                                      message=message),
                        headers={"X-Request-ID": request_id})


def _host_of(value: str) -> str:
    text = (value or "").strip()
    if text.startswith("["):
        return text[1:text.find("]")] if "]" in text else text
    return text.rsplit(":", 1)[0] if ":" in text else text


def _check_origin(origin: str | None) -> bool:
    if not origin:
        return True
    parsed = urlparse(origin)
    return parsed.scheme in {"http", "https"} and _host_of(parsed.netloc) in ALLOWED_ORIGIN_HOSTS


def create_app(e5_output_root=None, *, data_dir=None, results_dir=None,
               local_token=None) -> FastAPI:
    data_path = Path(data_dir or ROOT / "data" / "api")
    data_path.mkdir(parents=True, exist_ok=True)
    results_path = Path(results_dir or ROOT / "results")
    e5_path = Path(e5_output_root or results_path / "e5_compromised_agent" / "api")
    token, token_file = _load_local_token(data_path, local_token)

    app = FastAPI(title="Agent Security Lab API", version=APP_VERSION,
                  description="Local-only API. Bind 127.0.0.1 with a single worker.")
    service = AuditApiService(data_path)
    e5_service = E5ApiService(e5_path)
    index = ExperimentIndex(results_path, e5_path)
    results = ResultsService(results_path, data_path)
    deepseek = DeepSeekService(data_path, results_path)
    commit = _git_commit()
    started = time.time()
    app.state.e5_service = e5_service
    app.state.audit_service = service
    app.state.local_token_file = token_file

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        request.state.request_id = (request.headers.get("X-Request-ID")
                                    or uuid.uuid4().hex)[:64]
        host = _host_of(request.headers.get("host", ""))
        if host not in ALLOWED_HOSTS:
            return _error(request, 403, "HOST_REJECTED",
                          "Host header is not an allowed local host")
        if not _check_origin(request.headers.get("origin")):
            return _error(request, 403, "ORIGIN_REJECTED",
                          "Origin is not an allowed local origin")
        if request.method != "OPTIONS" and request.url.path not in EXEMPT_PATHS:
            supplied = request.headers.get("X-API-Token")
            if not supplied:
                header = request.headers.get("authorization", "")
                if header.lower().startswith("bearer "):
                    supplied = header[7:].strip()
            if not supplied:
                return _error(request, 401, LOCAL_AUTH_REQUIRED,
                              "local API token required (Authorization: Bearer ...)")
            if not hmac.compare_digest(supplied.encode(), token.encode()):
                return _error(request, 401, LOCAL_AUTH_INVALID,
                              "本地 API Token 无效，请检查后重新输入。")
        response = await call_next(request)
        response.headers["X-Request-ID"] = request.state.request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        return response

    from fastapi.middleware.cors import CORSMiddleware
    app.add_middleware(CORSMiddleware,
                       allow_origins=["http://localhost:5173", "http://127.0.0.1:5173",
                                      "http://localhost:4173", "http://127.0.0.1:4173"],
                       allow_methods=["GET", "POST", "OPTIONS"],
                       allow_headers=["Authorization", "X-API-Token", "Content-Type",
                                      "X-Request-ID"])

    @app.exception_handler(ServiceError)
    async def service_error(request: Request, exc: ServiceError):
        return _error(request, exc.status_code, exc.code, exc.message)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        detail = "; ".join(
            f"{'.'.join(str(p) for p in item['loc'][1:])}: {item['msg']}"
            for item in exc.errors()[:4])
        return _error(request, 422, BAD_REQUEST, detail or "invalid request")

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, exc: StarletteHTTPException):
        code = {404: NOT_FOUND, 405: BAD_REQUEST}.get(exc.status_code, INTERNAL_ERROR)
        return _error(request, exc.status_code, code, str(exc.detail))

    @app.exception_handler(Exception)
    async def unhandled_error(request: Request, exc: Exception):
        # Never leak stack traces or secrets to the client.
        return _error(request, 500, INTERNAL_ERROR, "internal error")

    # ---------------------------------------------------------------- system
    @app.get("/api/health", response_model=Envelope, tags=["system"])
    def health(request: Request):
        return _body(request, {"status": "ok", "service": "agent-security-lab",
                               "version": APP_VERSION,
                               "uptime_seconds": round(time.time() - started, 1)})

    @app.get("/api/system/info", response_model=Envelope, tags=["system"],
             dependencies=[Security(bearer_scheme)])
    def system_info(request: Request):
        verification = service.verify()
        return _body(request, {
            "python": sys.version.split()[0],
            "platform": platform.platform(),
            "git_commit": commit,
            "profile": "local-single-process",
            "bind": "127.0.0.1 only; one uvicorn worker",
            "data_dir": str(data_path),
            "results_dir": str(results_path),
            "local_token_file": str(token_file) if token_file else None,
            "audit": {"log_id": service.audit.log_id,
                      "entries": len(service.audit.entries),
                      "status": verification.get("status"),
                      "database": str(service.database)},
            "deepseek": deepseek.status(),
        })

    # ------------------------------------------------------------ auth scope
    @app.post("/api/auth/token/issue", response_model=Envelope, tags=["auth"],
              dependencies=[Security(bearer_scheme)])
    def issue_token(request: Request, body: TokenIssueRequest):
        issued = service.issue_token(body.agent_id, body.tools, body.constraints,
                                     body.ttl_seconds, body.max_uses)
        return _body(request, issued)

    @app.post("/api/auth/token/verify", response_model=Envelope, tags=["auth"],
              dependencies=[Security(bearer_scheme)])
    def verify_token(request: Request, body: TokenVerifyRequest):
        return _body(request, service.verify_token(body.token))

    # --------------------------------------------------------------- gateway
    @app.post("/api/gateway/invoke", response_model=Envelope, tags=["gateway"],
              dependencies=[Security(bearer_scheme)])
    def invoke(request: Request, body: GatewayInvokeRequest):
        outcome = service.invoke(body.token, body.session, body.tool, body.args,
                                 body.action, body.request_id)
        if outcome["ok"]:
            return _body(request, outcome["data"])
        return _body(request, outcome["data"], ok=False,
                     code=outcome["code"], message=outcome["message"])

    # ----------------------------------------------------------------- audit
    @app.get("/api/audit/events", response_model=Envelope, tags=["audit"],
             dependencies=[Security(bearer_scheme)])
    def audit_events(request: Request, request_id: str | None = None,
                     tool: str | None = None, decision: str | None = None,
                     limit: int = Query(default=50, ge=1, le=200),
                     offset: int = Query(default=0, ge=0, le=100000)):
        return _body(request, service.events(request_id, tool, decision, limit, offset))

    @app.post("/api/audit/verify", response_model=Envelope, tags=["audit"],
              dependencies=[Security(bearer_scheme)])
    def audit_verify(request: Request, body: AuditVerifyRequest):
        return _body(request, service.verify(body.checkpoint_id))

    @app.get("/api/audit/checkpoints", response_model=Envelope, tags=["audit"],
             dependencies=[Security(bearer_scheme)])
    def audit_checkpoints(request: Request):
        return _body(request, service.checkpoints())

    @app.get("/api/audit/checkpoints/{checkpoint_id}/merkle", response_model=Envelope,
             tags=["audit"], dependencies=[Security(bearer_scheme)])
    def audit_merkle(request: Request, checkpoint_id: str,
                     leaf_index: int | None = Query(default=None, ge=0)):
        return _body(request, service.merkle(checkpoint_id, leaf_index))

    @app.post("/api/audit/checkpoint", response_model=Envelope, tags=["audit"],
              dependencies=[Security(bearer_scheme)])
    def audit_checkpoint(request: Request):
        return _body(request, service.seal())

    # ----------------------------------------------------------- experiments
    @app.post("/api/experiments/e5/run", response_model=Envelope, tags=["experiments"],
              dependencies=[Security(bearer_scheme)])
    def run_e5(request: Request, body: E5RunRequest):
        data = e5_service.run(body.scenario_id, body.group, body.trial_count,
                              body.experiment_config_id)
        return _body(request, data)

    @app.get("/api/experiments/e5/{request_id}/audit", response_model=Envelope,
             tags=["experiments"], dependencies=[Security(bearer_scheme)])
    def e5_audit(request: Request, request_id: str):
        return _body(request, e5_service.audit_events(request_id))

    @app.get("/api/experiments", response_model=Envelope, tags=["experiments"],
             dependencies=[Security(bearer_scheme)])
    def list_experiments(request: Request, kind: str | None = None):
        return _body(request, {"experiments": index.list(kind)})

    @app.get("/api/experiments/{experiment_id}", response_model=Envelope,
             tags=["experiments"], dependencies=[Security(bearer_scheme)])
    def get_experiment(request: Request, experiment_id: str):
        return _body(request, index.get(experiment_id))

    @app.get("/api/experiments/{experiment_id}/file", response_model=Envelope,
             tags=["experiments"], dependencies=[Security(bearer_scheme)])
    def experiment_file(request: Request, experiment_id: str,
                        path: str = Query(min_length=1, max_length=256)):
        return _body(request, index.read_file(experiment_id, path))

    # --------------------------------------------------------------- results
    @app.get("/api/results", response_model=Envelope, tags=["results"],
             dependencies=[Security(bearer_scheme)])
    def list_results(request: Request):
        return _body(request, {"results": results.list()})

    @app.get("/api/results/{result_id}/export", tags=["results"],
             dependencies=[Security(bearer_scheme)])
    def export_result(request: Request, result_id: str):
        archive = results.export(result_id)
        return FileResponse(archive, media_type="application/zip",
                            filename=archive.name)

    # -------------------------------------------------------------- deepseek
    @app.get("/api/deepseek/status", response_model=Envelope, tags=["deepseek"],
             dependencies=[Security(bearer_scheme)])
    def deepseek_status(request: Request):
        return _body(request, deepseek.status())

    @app.get("/api/deepseek/experiments", response_model=Envelope, tags=["deepseek"],
             dependencies=[Security(bearer_scheme)])
    def deepseek_experiments(request: Request):
        return _body(request, {"experiments": index.list("real_llm")})

    @app.get("/api/deepseek/experiments/{experiment_id}", response_model=Envelope,
             tags=["deepseek"], dependencies=[Security(bearer_scheme)])
    def deepseek_experiment(request: Request, experiment_id: str):
        detail = index.get(experiment_id)
        if detail.get("kind") != "real_llm":
            raise ServiceError(NOT_FOUND, "not a real-LLM experiment", 404)
        return _body(request, detail)

    @app.post("/api/deepseek/runs", response_model=Envelope, tags=["deepseek"],
              dependencies=[Security(bearer_scheme)])
    def deepseek_run(request: Request, body: DeepSeekRunRequest):
        return _body(request, deepseek.run_single(body.variant_id, body.group))

    return app
