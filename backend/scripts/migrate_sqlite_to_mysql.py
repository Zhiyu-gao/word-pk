#!/usr/bin/env python3
"""One-time data migration: SQLite word_pk.db -> MySQL DATABASE_URL.

Usage (inside backend image/compose network, target database must be empty):
    python scripts/migrate_sqlite_to_mysql.py --source /src/word_pk.db
"""
import argparse
import sqlite3
import sys
from pathlib import Path

from sqlalchemy import inspect, text
from sqlalchemy.types import Date, DateTime, Time

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src import models  # noqa: E402,F401
from src.database import Base, engine  # noqa: E402
from src.migrations import run_migrations  # noqa: E402


def _convert(value, column):
    if value is None:
        return None
    if isinstance(value, (bytes, bytearray)):
        return value.decode("utf-8")
    if value == "" and column.nullable and isinstance(column.type, (Date, DateTime, Time)):
        return None
    return value


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True, help="SQLite source file")
    args = parser.parse_args()

    source_path = Path(args.source)
    if not source_path.exists():
        raise SystemExit(f"source sqlite file not found: {source_path}")
    if engine.dialect.name != "mysql":
        raise SystemExit(f"DATABASE_URL must point to MySQL, got {engine.dialect.name}")

    print(f"[migrate] source sqlite: {source_path}")
    print(f"[migrate] target: mysql database={engine.url.database}")

    src = sqlite3.connect(str(source_path))
    try:
        source_tables = {
            row[0]
            for row in src.execute(
                "SELECT name FROM sqlite_master WHERE type=\"table\" AND name NOT LIKE \"sqlite_%\""
            )
        }
        source_tables.discard("schema_migrations")
        model_tables = set(Base.metadata.tables)
        missing_models = sorted(source_tables - model_tables)
        if missing_models:
            raise SystemExit(f"source has tables not present in models: {missing_models}")

        Base.metadata.create_all(bind=engine)
        run_migrations(engine)

        ordered_tables = [
            table.name for table in Base.metadata.sorted_tables if table.name in source_tables
        ]
        missing_source = sorted(set(ordered_tables) - source_tables)
        if missing_source:
            raise SystemExit(f"model tables missing in sqlite source: {missing_source}")

        inspector = inspect(engine)
        with engine.connect() as conn:
            nonempty = []
            for table_name in ordered_tables:
                count = conn.execute(text(f"SELECT COUNT(*) FROM `{table_name}`")).scalar_one()
                if count:
                    nonempty.append((table_name, count))
        if nonempty:
            raise SystemExit(f"target database is not empty: {nonempty}; refusing to overwrite")

        source_counts = {}
        with engine.begin() as conn:
            for table_name in ordered_tables:
                table = Base.metadata.tables[table_name]
                source_cols = [row[1] for row in src.execute(f"PRAGMA table_info(\"{table_name}\")")]
                missing_cols = [col for col in source_cols if col not in table.c]
                if missing_cols:
                    raise SystemExit(f"{table_name} target missing columns: {missing_cols}")
                source_counts[table_name] = src.execute(
                    f"SELECT COUNT(*) FROM \"{table_name}\""
                ).fetchone()[0]
                if source_counts[table_name] == 0:
                    continue

                cols_sql = ", ".join(f"`{col}`" for col in source_cols)
                binds_sql = ", ".join(f":{col}" for col in source_cols)
                insert_sql = text(
                    f"INSERT INTO `{table_name}` ({cols_sql}) VALUES ({binds_sql})"
                )
                cursor = src.execute(
                    f"SELECT {cols_sql} FROM \"{table_name}\""
                )
                batch = []
                total = 0
                for row in cursor:
                    batch.append(
                        {
                            col: _convert(value, table.c[col])
                            for col, value in zip(source_cols, row)
                        }
                    )
                    if len(batch) >= 500:
                        conn.execute(insert_sql, batch)
                        total += len(batch)
                        batch.clear()
                if batch:
                    conn.execute(insert_sql, batch)
                    total += len(batch)
                print(f"[migrate] copied {table_name}: {total} rows")

        with engine.connect() as conn:
            mismatches = []
            for table_name in ordered_tables:
                count = conn.execute(text(f"SELECT COUNT(*) FROM `{table_name}`")).scalar_one()
                if count != source_counts[table_name]:
                    mismatches.append((table_name, source_counts[table_name], count))
        if mismatches:
            raise SystemExit(f"row count mismatch after copy: {mismatches}")

        print("[migrate] verification OK: all table row counts match")
        print(f"[migrate] tables={len(ordered_tables)} rows={sum(source_counts.values())}")
        return 0
    finally:
        src.close()
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
