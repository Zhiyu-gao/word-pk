"""Small versioned schema migrations for the self-contained deployment."""
from sqlalchemy import inspect, text

MIGRATION_VERSION = 2


def run_migrations(engine):
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    additions = {
        "duels": {"settled_at": "TIMESTAMP"},
        "duel_rounds": {
            "challenger_started_at": "TIMESTAMP",
            "challenged_started_at": "TIMESTAMP",
            "challenger_answered_at": "TIMESTAMP",
            "challenged_answered_at": "TIMESTAMP",
        },
    }
    with engine.begin() as conn:
        conn.execute(text(
            "CREATE TABLE IF NOT EXISTS schema_migrations "
            "(version INTEGER PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)"
        ))
        for table, columns in additions.items():
            if table not in tables:
                continue
            existing = {column["name"] for column in inspector.get_columns(table)}
            for name, sql_type in columns.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {sql_type}"))
        if "duel_rounds" in tables:
            # MySQL 8 不支持 CREATE INDEX IF NOT EXISTS，先通过元数据判断。
            existing_indexes = {index["name"] for index in inspector.get_indexes("duel_rounds")}
            if "uq_duel_round_number" not in existing_indexes:
                conn.execute(text(
                    "CREATE UNIQUE INDEX uq_duel_round_number "
                    "ON duel_rounds (duel_id, round_number)"
                ))
            # Existing games receive a valid first-round start timestamp; new games
            # set their own timestamps when the start endpoint is called.
            conn.execute(text(
                "UPDATE duel_rounds SET "
                "challenger_started_at = (SELECT started_at FROM duels WHERE duels.id = duel_rounds.duel_id), "
                "challenged_started_at = (SELECT started_at FROM duels WHERE duels.id = duel_rounds.duel_id) "
                "WHERE round_number = 1 AND challenger_started_at IS NULL AND challenged_started_at IS NULL"
            ))
        applied = conn.execute(
            text("SELECT version FROM schema_migrations WHERE version = :v"),
            {"v": MIGRATION_VERSION},
        ).first()
        if applied is None:
            conn.execute(
                text("INSERT INTO schema_migrations(version) VALUES (:v)"),
                {"v": MIGRATION_VERSION},
            )
