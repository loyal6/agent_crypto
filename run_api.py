"""Local launcher: loopback only, single worker, explicit refusal otherwise."""
import os
import sys

import uvicorn


def main() -> None:
    host = os.environ.get("ASL_HOST", "127.0.0.1")
    allow_remote = os.environ.get("ASL_ALLOW_NON_LOOPBACK") == "1"
    if host not in {"127.0.0.1", "localhost", "::1"} and not allow_remote:
        sys.exit("refusing to bind a non-loopback host without ASL_ALLOW_NON_LOOPBACK=1")
    port = int(os.environ.get("ASL_PORT", "8000"))
    # Single worker only: token/audit state is process-local by design.
    uvicorn.run("api:create_app", factory=True, host=host, port=port, workers=1,
                log_level=os.environ.get("ASL_LOG_LEVEL", "info"))


if __name__ == "__main__":
    main()
