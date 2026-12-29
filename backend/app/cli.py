"""
Administrative CLI utilities for AgentShield Control Plane.

Provides interactive initial SUPER_ADMIN bootstrapping without shipping any default password:
    backend\.venv\Scripts\python.exe -m app.cli bootstrap-admin --username secadmin --email secadmin@example.com --full-name "Security Admin"
"""

import argparse
import getpass
import sys

from sqlalchemy import func, select

from app.db.session import SessionLocal
from app.models.auth import OperatorAccount
from app.schemas.auth import OperatorCreateRequest
from app.schemas.common import OperatorRole
from app.services.auth_service import create_operator


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="agentshield-cli")
    sub = parser.add_subparsers(dest="command", required=True)

    boot = sub.add_parser("bootstrap-admin", help="Create initial SUPER_ADMIN operator interactively.")
    boot.add_argument("--username", required=True)
    boot.add_argument("--email", required=True)
    boot.add_argument("--full-name", required=True)

    args = parser.parse_args(argv)
    if args.command == "bootstrap-admin":
        password = getpass.getpass("Enter initial SUPER_ADMIN password: ")
        confirm = getpass.getpass("Confirm password: ")
        if password != confirm:
            print("Error: passwords do not match.", file=sys.stderr)
            return 1

        with SessionLocal() as db:
            count = db.execute(
                select(func.count(OperatorAccount.id)).where(
                    OperatorAccount.role == OperatorRole.SUPER_ADMIN.value
                )
            ).scalar_one()
            if count > 0:
                print("Error: SUPER_ADMIN account already exists.", file=sys.stderr)
                return 1
            created = create_operator(
                db,
                OperatorCreateRequest(
                    username=args.username,
                    email=args.email,
                    full_name=args.full_name,
                    password=password,
                    role=OperatorRole.SUPER_ADMIN,
                ),
                actor_id="cli-bootstrap",
            )
            print(f"Bootstrapped SUPER_ADMIN id={created.id} username={created.username}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
