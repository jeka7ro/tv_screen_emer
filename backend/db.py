"""
Supabase / PostgreSQL (asyncpg) – layer peste MongoDB.
"""
from __future__ import annotations

import os
from pathlib import Path
import json
from datetime import datetime, timezone, timedelta, time
from typing import Any, Dict, List, Optional

import asyncpg

# load env
from dotenv import load_dotenv
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

DATABASE_URL = os.environ.get("DATABASE_URL") or os.environ.get("SUPABASE_DB_URL")
if not DATABASE_URL:
    raise RuntimeError("Set DATABASE_URL or SUPABASE_DB_URL in .env")

pool: Optional[asyncpg.Pool] = None


async def init_db() -> None:
    global pool
    url = DATABASE_URL.strip()
    if url.startswith("postgres://"):
        url = "postgresql://" + url[11:]
    if ("supabase.co" in url or "pooler.supabase.com" in url) and "sslmode=" not in url:
        sep = "&" if "?" in url else "?"
        url = f"{url}{sep}sslmode=require"
    import re
    
    # Manual parsing to bypass urllib/ipaddress issues in Python 3.13
    # Format: postgresql://user:password@host:port/database?params
    
    # 1. Remove scheme
    if "://" in url:
        url_body = url.split("://", 1)[1]
    else:
        url_body = url
        
    try:
        # 2. Split user:pass and host:port/db
        if "@" in url_body:
            user_pass_part, host_db_part = url_body.rsplit("@", 1)
        else:
            user_pass_part = ""
            host_db_part = url_body

        # 3. Parse user:pass
        if ":" in user_pass_part:
            username, password = user_pass_part.split(":", 1)
        else:
            username = user_pass_part
            password = None
            
        # URL decode credentials
        from urllib.parse import unquote
        if username: username = unquote(username)
        if password: password = unquote(password)

        # 4. Parse host:port/db?query
        if "/" in host_db_part:
            host_port, db_query = host_db_part.split("/", 1)
        else:
            host_port = host_db_part
            db_query = "postgres"

        # 5. Parse host:port
        if ":" in host_port:
            hostname, port_str = host_port.split(":", 1)
            port = int(port_str)
        else:
            hostname = host_port
            port = 5432

        # 6. Parse db?query
        if "?" in db_query:
            database, query_str = db_query.split("?", 1)
        else:
            database = db_query
            query_str = ""
            
        ssl_mode = "require"
        if "sslmode=disable" in query_str:
            ssl_mode = "disable"
    except Exception as e:
        print(f"Manual parsing failed: {e}. High risk of connection failure.")
        # We need these variables even if parsing fails partially
        hostname = hostname if 'hostname' in locals() else "localhost"
        port = port if 'port' in locals() else 5432
        database = database if 'database' in locals() else "postgres"
        username = username if 'username' in locals() else None
        password = password if 'password' in locals() else None
        ssl_mode = "require"

    import logging
    import asyncio
    logger = logging.getLogger("uvicorn.error")
    
    # 7. Final preparation for connection
    logger.info(f"Connecting to database at {hostname}:{port}/{database} (SSL: {ssl_mode})")
    
    attempts = 3
    last_error = None
    pool_max = max(3, int(os.environ.get("DB_POOL_MAX_SIZE", "10")))
    stmt_cache = 0 if port == 6543 else 100
    for i in range(attempts):
        logger.info(f"Connection attempt {i+1}/{attempts}...")
        try:
            # Try connecting with parsed parameters
            pool = await asyncpg.create_pool(
                user=username,
                password=password,
                host=hostname,
                port=port,
                database=database,
                ssl=ssl_mode if ssl_mode != "disable" else None,
                min_size=1,
                max_size=pool_max,
                command_timeout=20,
                timeout=15,
                statement_cache_size=stmt_cache
            )
            logger.info("Database connection established successfully via parameters.")
            break
        except Exception as e:
            last_error = e
            logger.error(f"Attempt {i+1} failed: {e}")
            
            # If it's a connection refused or timeout, wait a bit
            if i < attempts - 1:
                await asyncio.sleep(2)
            else:
                # Last resort: try the raw URL
                try:
                    logger.info("Attempting connection via raw DATABASE_URL string...")
                    pool = await asyncpg.create_pool(
                        url,
                        min_size=1,
                        max_size=pool_max,
                        command_timeout=20,
                        statement_cache_size=stmt_cache,
                    )
                    logger.info("Database connection established successfully via URL string.")
                    break
                except Exception as final_e:
                    logger.error(f"Raw URL connection also failed: {final_e}")
                    raise last_error # Raise the original more descriptive error

    if not pool:
        raise RuntimeError("Failed to initialize database pool.")

    # Multi-tenant: Organizations
    await pool.execute("""
        CREATE TABLE IF NOT EXISTS organizations (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL UNIQUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    """)

    # Ensure default organization exists for current Sushi Master client
    await pool.execute("""
        INSERT INTO organizations (id, name) 
        VALUES ('default_sushimaster', 'Sushi Master') 
        ON CONFLICT DO NOTHING;
    """)

    await pool.execute("""
        CREATE TABLE IF NOT EXISTS password_resets (
            email TEXT PRIMARY KEY,
            token TEXT NOT NULL,
            expires_at TIMESTAMP NOT NULL,
            created_at TIMESTAMP DEFAULT NOW()
        );
    """)

    await pool.execute("""
        CREATE TABLE IF NOT EXISTS brands (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            address TEXT,
            logo_url TEXT,
            organization_id TEXT REFERENCES organizations(id) DEFAULT 'default_sushimaster',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    """)

    await pool.execute("""
        CREATE TABLE IF NOT EXISTS content (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            type TEXT NOT NULL,
            file_url TEXT NOT NULL,
            duration INT DEFAULT 10,
            category TEXT DEFAULT 'other',
            tags JSONB DEFAULT '[]',
            thumbnail_url TEXT,
            autoplay BOOLEAN DEFAULT TRUE,
            loop BOOLEAN DEFAULT TRUE,
            playlist_urls JSONB DEFAULT '[]',
            source_type TEXT DEFAULT 'file',
            file_size BIGINT DEFAULT 0,
            folder_id TEXT,
            brand JSONB DEFAULT '[]',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    """)

    # Add organization_id column to existing tables
    for table in ["content", "users", "screens", "locations", "playlists", "content_folders", "products", "digital_menus", "brands", "audio_playlists", "invitations"]:
        try:
            await pool.execute(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id) DEFAULT 'default_sushimaster'")
            await pool.execute(f"CREATE INDEX IF NOT EXISTS idx_{table}_org_id ON {table}(organization_id)")
        except Exception:
            pass

    # Add effects columns to screens table
    for col, col_type, default in [
        ("parallax_enabled", "BOOLEAN", "FALSE"),
        ("steam_enabled", "BOOLEAN", "FALSE"),
        ("logo_enabled", "BOOLEAN", "FALSE"),
        ("logo_brand_id", "TEXT", "NULL"),
        ("logo_position", "TEXT", "'top-right'"),
        ("logo_size", "TEXT", "'md'"),
        ("sakura_enabled", "BOOLEAN", "FALSE"),
        ("sakura_intensity", "TEXT", "'medium'"),
        ("valentine_hearts_enabled", "BOOLEAN", "FALSE"),
        ("valentine_hearts_intensity", "TEXT", "'medium'"),
        ("autumn_leaves_enabled", "BOOLEAN", "FALSE"),
        ("autumn_leaves_intensity", "TEXT", "'medium'"),
        ("halloween_enabled", "BOOLEAN", "FALSE"),
        ("halloween_intensity", "TEXT", "'medium'"),
        ("snow_enabled", "BOOLEAN", "FALSE"),
        ("snow_intensity", "TEXT", "'medium'"),
        ("custom_text_enabled", "BOOLEAN", "FALSE"),
        ("custom_text_content", "TEXT", "NULL"),
        ("custom_text_position", "TEXT", "'bottom-center'"),
        ("custom_text_size", "TEXT", "'md'"),
        ("custom_text_color", "TEXT", "'#FFFFFF'"),
        ("custom_text_has_background", "BOOLEAN", "FALSE"),
        ("custom_text_bg_color", "TEXT", "'#000000'"),
        ("happy_hour_timer_enabled", "BOOLEAN", "FALSE"),
        ("happy_hour_timer_end", "TEXT", "NULL"),
        ("happy_hour_timer_duration", "TEXT", "NULL"),
        ("happy_hour_timer_position", "TEXT", "'top-center'"),
        ("sync_created_by", "TEXT", "NULL"),
        ("sync_created_at", "TIMESTAMPTZ", "NULL"),
        ("client_app", "TEXT", "NULL"),
        ("client_info", "JSONB", "'{}'::jsonb"),
        ("remote_command", "JSONB", "NULL"),
        ("lg_bridge_info", "JSONB", "'{}'::jsonb"),
        ("lg_bridge_command", "JSONB", "NULL"),
    ]:
        try:
            await pool.execute(f"ALTER TABLE screens ADD COLUMN IF NOT EXISTS {col} {col_type} DEFAULT {default}")
        except Exception:
            pass  # Column may already exist

    # Add avatar_url column to users table
    try:
        await pool.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT")
    except Exception:
        pass

    # Add created_by_name to content
    try:
        await pool.execute("ALTER TABLE content ADD COLUMN IF NOT EXISTS created_by_name TEXT")
    except Exception:
        pass

    # Billing config table (single-row config for superadmin)
    await pool.execute("""
        CREATE TABLE IF NOT EXISTS billing_config (
            id TEXT PRIMARY KEY DEFAULT 'default',
            price_per_screen NUMERIC(10,2) DEFAULT 0,
            currency TEXT DEFAULT 'EUR',
            notes TEXT DEFAULT '',
            updated_at TIMESTAMPTZ DEFAULT NOW()
        );
    """)
    # Ensure default row exists
    await pool.execute("""
        INSERT INTO billing_config (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;
    """)


async def close_db() -> None:
    global pool
    if pool:
        await pool.close()
        pool = None


def _row(r: Optional[asyncpg.Record]) -> Optional[Dict[str, Any]]:
    if r is None:
        return None
    d = dict(r)
    for k, v in list(d.items()):
        if hasattr(v, "isoformat"):  # datetime
            if k in ("start_at", "end_at"):
                from zoneinfo import ZoneInfo
                ro_tz = ZoneInfo("Europe/Bucharest")
                v = v.replace(tzinfo=ro_tz) if v.tzinfo is None else v.astimezone(ro_tz)
            d[k] = v.isoformat()
        
        # Ensure list/dict fields are correctly parsed or defaulted
        list_fields = ["tags", "playlist_urls", "items", "selected_products", "selected_categories", "promo_products", "brand", "screen_ids", "details", "days_of_week", "location_ids"]
        if k in list_fields:
            if v is None:
                d[k] = []
            elif isinstance(v, str):
                try:
                    parsed = json.loads(v)
                    d[k] = parsed if isinstance(parsed, (list, dict)) else [v]
                except:
                    # Not JSON? Treat as single item or empty
                    d[k] = [v] if v and k != "items" else []
        elif k in ("client_info", "remote_command", "lg_bridge_info", "lg_bridge_command"):
            default_obj = {} if k in ("client_info", "lg_bridge_info") else None
            if v is None:
                d[k] = default_obj
            elif isinstance(v, str):
                try:
                    parsed = json.loads(v)
                    d[k] = parsed if isinstance(parsed, dict) else default_obj
                except Exception:
                    d[k] = default_obj
            # if already a list/dict (from JSONB), leave it as is
    return d


def _rows(rows: List[asyncpg.Record]) -> List[Dict[str, Any]]:
    return [d for r in rows if (d := _row(r))]

async def _fetch_one(q: str, *a: Any) -> Optional[Dict[str, Any]]:
    assert pool
    r = await pool.fetchrow(q, *a)
    return _row(r)


async def _fetch_all(q: str, *a: Any) -> List[Dict[str, Any]]:
    assert pool
    rows = await pool.fetch(q, *a)
    return _rows(rows)


async def _execute(q: str, *a: Any) -> None:
    assert pool
    await pool.execute(q, *a)


async def _execute_many(q: str, *a: Any) -> str:
    assert pool
    return await pool.execute(q, *a)


# ---------- organizations ----------

_ORG_SELECT_SQL = """
    SELECT o.*,
           (SELECT count(*)::int FROM users u WHERE u.organization_id = o.id) as users_count,
           (SELECT count(*)::int FROM screens s WHERE s.organization_id = o.id) as screens_count,
           (SELECT count(*)::int FROM locations l WHERE l.organization_id = o.id) as locations_count,
           (SELECT b.logo_url FROM brands b
            WHERE b.organization_id = o.id
              AND b.logo_url IS NOT NULL AND b.logo_url <> ''
            ORDER BY (lower(b.name) = lower(o.name)) DESC, b.created_at ASC
            LIMIT 1) as logo_url
    FROM organizations o
"""

async def organizations_list() -> List[Dict[str, Any]]:
    return await _fetch_all(f"{_ORG_SELECT_SQL} ORDER BY o.created_at ASC")

async def organization_get(org_id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one(f"{_ORG_SELECT_SQL} WHERE o.id = $1", org_id)

async def organization_create(row: Dict[str, Any]) -> None:
    await _execute(
        "INSERT INTO organizations (id, name, created_at) VALUES ($1, $2, $3)",
        row["id"], row["name"], row.get("created_at") or datetime.now(timezone.utc)
    )

async def organization_update(org_id: str, name: str) -> None:
    await _execute("UPDATE organizations SET name = $2 WHERE id = $1", org_id, name)

async def organization_delete(org_id: str) -> None:
    if org_id == "default_sushimaster":
        raise ValueError("Nu se poate șterge organizația implicită")
    await _execute("DELETE FROM organizations WHERE id = $1", org_id)


# ---------- users ----------

async def user_get_by_email(email: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM users WHERE email = $1", email)


async def user_get_by_email_no_password(email: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one(
        "SELECT id, email, full_name, is_super_admin, role, location_id, status, organization_id, created_at, last_login FROM users WHERE email = $1",
        email,
    )


async def user_get_email_by_id(user_id: str) -> Optional[str]:
    """Get user email by ID for notifications"""
    result = await _fetch_one("SELECT email FROM users WHERE id = $1", user_id)
    return result.get("email") if result else None


async def user_insert(row: Dict[str, Any]) -> None:
    await _execute(
        """INSERT INTO users (id, email, full_name, hashed_password, is_super_admin, role, location_id, status, created_at, organization_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)""",
        row["id"], row["email"], row["full_name"], row["hashed_password"],
        row.get("is_super_admin", False), row.get("role", "admin"), row.get("location_id"), 
        row.get("status", "active"), row["created_at"],
        row.get("organization_id", "default_sushimaster")
    )


async def users_count(org_id: Optional[str] = None) -> int:
    if org_id:
        r = await _fetch_one("SELECT count(*)::int AS c FROM users WHERE organization_id = $1", org_id)
    else:
        r = await _fetch_one("SELECT count(*)::int AS c FROM users")
    return r["c"] if r else 0


async def users_list(exclude_password: bool = True, org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    cols = "u.id, u.email, u.full_name, u.is_super_admin, u.role, u.location_id, u.status, u.avatar_url, u.organization_id, u.created_at, u.last_login, o.name as organization_name, l.name as location_name" if exclude_password else "u.*, o.name as organization_name, l.name as location_name"
    if org_id:
        return await _fetch_all(f"""
            SELECT {cols} FROM users u
            LEFT JOIN organizations o ON u.organization_id = o.id
            LEFT JOIN locations l ON u.location_id = l.id
            WHERE u.organization_id = $1
            ORDER BY u.created_at DESC LIMIT 500
        """, org_id)
    return await _fetch_all(f"""
        SELECT {cols} FROM users u
        LEFT JOIN organizations o ON u.organization_id = o.id
        LEFT JOIN locations l ON u.location_id = l.id
        ORDER BY u.created_at DESC LIMIT 500
    """)


async def user_get_by_id(user_id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM users WHERE id = $1", user_id)


async def user_delete(user_id: str) -> bool:
    res = await _execute_many("DELETE FROM users WHERE id = $1", user_id)
    return "DELETE 1" in res


async def user_update_status(user_id: str, status: str) -> None:
    await _execute("UPDATE users SET status = $1 WHERE id = $2", status, user_id)


async def user_update_password_by_id(user_id: str, hashed_password: str) -> None:
    await _execute("UPDATE users SET hashed_password = $1 WHERE id = $2", hashed_password, user_id)


async def user_update_last_login(email: str) -> None:
    await _execute("UPDATE users SET last_login = NOW() WHERE email = $1", email)


async def user_update(user_id: str, data: Dict[str, Any]) -> None:
    if not data:
        return
    fields = []
    values = []
    for i, (k, v) in enumerate(data.items(), 1):
        fields.append(f"{k} = ${i}")
        values.append(v)
    values.append(user_id)
    query = f"UPDATE users SET {', '.join(fields)} WHERE id = ${len(values)}"
    await _execute(query, *values)


# ---------- invitations ----------

async def invitation_get_by_code(code: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one(
        "SELECT * FROM invitations WHERE code = $1 AND is_active = TRUE", code
    )


async def invitation_insert(row: Dict[str, Any]) -> None:
    await _execute(
        """INSERT INTO invitations (id, code, created_by, expires_at, max_uses, uses, is_active, role, location_id, created_at, organization_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)""",
        row["id"], row["code"], row["created_by"], row["expires_at"],
        row.get("max_uses", 1), row.get("uses", 0), row.get("is_active", True),
        row.get("role", "admin"), row.get("location_id"), row["created_at"],
        row.get("organization_id", "default_sushimaster")
    )


async def invitation_increment_uses(code: str) -> None:
    await _execute(
        "UPDATE invitations SET uses = uses + 1 WHERE code = $1", code
    )


async def invitations_list(org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    if org_id:
        return await _fetch_all(
            "SELECT * FROM invitations WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 100", org_id
        )
    return await _fetch_all(
        "SELECT * FROM invitations ORDER BY created_at DESC LIMIT 100"
    )


async def invitation_deactivate(id: str) -> bool:
    res = await _execute_many("UPDATE invitations SET is_active = FALSE WHERE id = $1", id)
    return "UPDATE 1" in res


# ---------- locations ----------

async def location_get(id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM locations WHERE id = $1", id)


async def locations_list(org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    if org_id:
        return await _fetch_all("SELECT * FROM locations WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 1000", org_id)
    return await _fetch_all("SELECT * FROM locations ORDER BY created_at DESC LIMIT 1000")


async def location_insert(row: Dict[str, Any]) -> None:
    await _execute(
        """INSERT INTO locations (id, name, address, city, status, timezone, security_code, created_at, organization_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)""",
        row["id"], row["name"], row["address"], row["city"],
        row.get("status", "active"), row.get("timezone", "Europe/Bucharest"),
        row.get("security_code"), row["created_at"],
        row.get("organization_id", "default_sushimaster")
    )


async def location_update(id: str, data: Dict[str, Any]) -> None:
    await _execute(
        """UPDATE locations SET name = $1, address = $2, city = $3, status = $4, timezone = $5, security_code = $6
           WHERE id = $7""",
        data["name"], data["address"], data["city"], data.get("status", "active"),
        data.get("timezone", "Europe/Bucharest"), data.get("security_code"), id,
    )


async def location_delete(id: str) -> bool:
    res = await _execute_many("DELETE FROM locations WHERE id = $1", id)
    return "DELETE 1" in res


# ---------- screens ----------

async def screen_get(id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM screens WHERE id = $1", id)


async def screen_get_by_slug(slug: str) -> Optional[Dict[str, Any]]:
    res = await _fetch_one("SELECT * FROM screens WHERE slug = $1", slug)
    if not res:
        try:
            import uuid
            uuid.UUID(slug)
            res = await _fetch_one("SELECT * FROM screens WHERE id = $1", slug)
        except Exception:
            pass
    return res




async def screens_list(org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    # Compute online/offline status dynamically from last_active timestamp.
    # Fast-heartbeat v2 screens (client_app set, 20s heartbeat) go offline after 3 minutes;
    # classic screens keep the 20-minute grace window.
    where_clause = "WHERE s.organization_id = $1" if org_id else ""
    params = [org_id] if org_id else []
    return await _fetch_all(f"""
        SELECT 
            s.*,
            CASE 
                WHEN s.last_active IS NOT NULL 
                     AND (
                         (s.client_app IS NOT NULL AND s.last_active >= NOW() - INTERVAL '3 minutes')
                         OR
                         (s.client_app IS NULL AND s.last_active >= NOW() - INTERVAL '20 minutes')
                     )
                THEN 'online'
                ELSE 'offline'
            END as status,
            l.city,
            l.name as location_name,
            c.title as current_content_title,
            c.type as current_content_type
        FROM screens s
        LEFT JOIN locations l ON s.location_id = l.id
        LEFT JOIN screen_zones sz ON s.id = sz.screen_id AND sz.zone_id = 'zone1'
        LEFT JOIN content c ON sz.content_id = c.id
        {where_clause}
        ORDER BY l.city ASC, l.name ASC, s.name ASC
        LIMIT 1000
    """, *params)


async def screens_by_sync_group(sync_group: str) -> List[Dict[str, Any]]:
    return await _fetch_all("SELECT * FROM screens WHERE sync_group = $1 ORDER BY cascade_offset ASC", sync_group)


async def sync_groups_list(org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    where_clause = "WHERE sync_group IS NOT NULL AND organization_id = $1" if org_id else "WHERE sync_group IS NOT NULL"
    params = [org_id] if org_id else []
    return await _fetch_all(f"""
        WITH GroupData AS (
            SELECT 
                sync_group,
                sync_type,
                MAX(sync_group_name) as name,
                MAX(sync_fit_mode) as fit_mode,
                MAX(sync_created_by) as created_by,
                MAX(sync_created_at) as created_at,
                array_agg(name ORDER BY cascade_offset ASC) as names,
                array_agg(id ORDER BY cascade_offset ASC) as ids,
                count(id) as counts
            FROM screens
            {where_clause}
            GROUP BY sync_group, sync_type
        )
        SELECT 
            gd.sync_group as id,
            gd.sync_type,
            gd.name,
            gd.fit_mode,
            gd.created_by,
            gd.created_at,
            gd.names as screen_names,
            gd.ids as screen_ids,
            gd.counts as screen_count,
            (SELECT content_id FROM screen_zones WHERE screen_id = gd.ids[1] AND zone_id = 'main' LIMIT 1) as current_content_id
        FROM GroupData gd
    """, *params)


async def sync_group_delete(sync_group_id: str) -> None:
    await _execute(
        "UPDATE screens SET sync_group = NULL, cascade_offset = 0, sync_type = 'simple' WHERE sync_group = $1", 
        sync_group_id
    )


async def screen_exists_by_slug(slug: str) -> bool:
    r = await _fetch_one("SELECT 1 FROM screens WHERE slug = $1", slug)
    return r is not None


async def screen_insert(row: Dict[str, Any]) -> None:
    await _execute(
        """INSERT INTO screens (id, location_id, name, slug, resolution, orientation, template_id,
           sync_group, cascade_offset, status, last_active, sync_type, created_at, sync_group_name, sync_fit_mode, brand,
           parallax_enabled, steam_enabled, logo_enabled, logo_brand_id, logo_position, logo_size,
           sakura_enabled, sakura_intensity, valentine_hearts_enabled, valentine_hearts_intensity,
           autumn_leaves_enabled, autumn_leaves_intensity, halloween_enabled, halloween_intensity,
           snow_enabled, snow_intensity, custom_text_enabled, custom_text_content, custom_text_position,
           custom_text_size, custom_text_color, custom_text_has_background, custom_text_bg_color,
           happy_hour_timer_enabled, happy_hour_timer_end, happy_hour_timer_duration, happy_hour_timer_position,
           organization_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
                   $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30,
                   $31, $32, $33, $34, $35, $36, $37, $38, $39, $40, $41, $42, $43, $44)""",
        row["id"], row["location_id"], row["name"], row["slug"],
        row.get("resolution", "1920x1080"), row.get("orientation", "0"),
        row.get("template_id"), row.get("sync_group"), row.get("cascade_offset", 0),
        row.get("status", "offline"), row.get("last_active"), row.get("sync_type", "simple"), 
        row["created_at"], row.get("sync_group_name"), row.get("sync_fit_mode", "cover"),
        row.get("brand"),
        row.get("parallax_enabled", False), row.get("steam_enabled", False),
        row.get("logo_enabled", False), row.get("logo_brand_id"),
        row.get("logo_position", "top-right"), row.get("logo_size", "md"),
        row.get("sakura_enabled", False), row.get("sakura_intensity", "medium"),
        row.get("valentine_hearts_enabled", False), row.get("valentine_hearts_intensity", "medium"),
        row.get("autumn_leaves_enabled", False), row.get("autumn_leaves_intensity", "medium"),
        row.get("halloween_enabled", False), row.get("halloween_intensity", "medium"),
        row.get("snow_enabled", False), row.get("snow_intensity", "medium"),
        row.get("custom_text_enabled", False), row.get("custom_text_content"),
        row.get("custom_text_position", "bottom-center"), row.get("custom_text_size", "md"),
        row.get("custom_text_color", "#FFFFFF"), row.get("custom_text_has_background", False),
        row.get("custom_text_bg_color", "#000000"),
        row.get("happy_hour_timer_enabled", False), row.get("happy_hour_timer_end"),
        row.get("happy_hour_timer_duration"), row.get("happy_hour_timer_position", "top-center"),
        row.get("organization_id", "default_sushimaster")
    )


async def screen_update(id: str, data: Dict[str, Any]) -> None:
    await _execute(
        """UPDATE screens SET location_id = $1, name = $2, slug = $3, resolution = $4, orientation = $5,
           template_id = $6, sync_group = $7, cascade_offset = $8,
           sync_type = $9, sync_group_name = $10, sync_fit_mode = $11, brand = $12,
           parallax_enabled = $13, steam_enabled = $14, logo_enabled = $15, 
           logo_brand_id = $16, logo_position = $17, logo_size = $18,
           sakura_enabled = $19, sakura_intensity = $20,
           valentine_hearts_enabled = $21, valentine_hearts_intensity = $22,
           autumn_leaves_enabled = $23, autumn_leaves_intensity = $24,
           halloween_enabled = $25, halloween_intensity = $26,
           snow_enabled = $27, snow_intensity = $28,
           custom_text_enabled = $29, custom_text_content = $30,
           custom_text_position = $31, custom_text_size = $32,
           custom_text_color = $33, custom_text_has_background = $34,
           custom_text_bg_color = $35,
           happy_hour_timer_enabled = $36, happy_hour_timer_end = $37,
           happy_hour_timer_duration = $38, happy_hour_timer_position = $39
           WHERE id = $40""",
        data["location_id"], data["name"], data["slug"],
        data.get("resolution", "1920x1080"), data.get("orientation", "0"),
        data.get("template_id"), data.get("sync_group"), data.get("cascade_offset", 0),
        data.get("sync_type", "simple"), 
        data.get("sync_group_name"), data.get("sync_fit_mode", "cover"), 
        data.get("brand"),
        data.get("parallax_enabled", False), data.get("steam_enabled", False),
        data.get("logo_enabled", False), data.get("logo_brand_id"),
        data.get("logo_position", "top-right"), data.get("logo_size", "md"),
        data.get("sakura_enabled", False), data.get("sakura_intensity", "medium"),
        data.get("valentine_hearts_enabled", False), data.get("valentine_hearts_intensity", "medium"),
        data.get("autumn_leaves_enabled", False), data.get("autumn_leaves_intensity", "medium"),
        data.get("halloween_enabled", False), data.get("halloween_intensity", "medium"),
        data.get("snow_enabled", False), data.get("snow_intensity", "medium"),
        data.get("custom_text_enabled", False), data.get("custom_text_content"),
        data.get("custom_text_position", "bottom-center"), data.get("custom_text_size", "md"),
        data.get("custom_text_color", "#FFFFFF"), data.get("custom_text_has_background", False),
        data.get("custom_text_bg_color", "#000000"),
        data.get("happy_hour_timer_enabled", False), data.get("happy_hour_timer_end"),
        data.get("happy_hour_timer_duration"), data.get("happy_hour_timer_position", "top-center"),
        id,
    )


async def screen_update_sync(id: str, group_id: Optional[str], offset: int, template_id: Optional[str], sync_type: str, group_name: Optional[str] = None, fit_mode: Optional[str] = 'cover', created_by: Optional[str] = None, created_at: Optional[str] = None) -> None:
    if created_by and created_at:
        await _execute(
            "UPDATE screens SET sync_group = $2, cascade_offset = $3, template_id = $4, sync_type = $5, sync_group_name = $6, sync_fit_mode = $7, sync_created_by = $8, sync_created_at = $9 WHERE id = $1",
            id, group_id, offset, template_id, sync_type, group_name, fit_mode, created_by, created_at
        )
    else:
        await _execute(
            "UPDATE screens SET sync_group = $2, cascade_offset = $3, template_id = $4, sync_type = $5, sync_group_name = $6, sync_fit_mode = $7 WHERE id = $1",
            id, group_id, offset, template_id, sync_type, group_name, fit_mode
        )


async def screen_update_heartbeat(
    id: str,
    status: str,
    last_active: Any,
    client_app: Optional[str] = None,
    client_info: Optional[Dict[str, Any]] = None,
) -> None:
    if client_app is not None or client_info is not None:
        info_json = json.dumps(client_info) if client_info is not None else None
        await _execute(
            """UPDATE screens
               SET status = $1,
                   last_active = $2,
                   client_app = COALESCE($3, client_app),
                   client_info = COALESCE($4::jsonb, client_info)
               WHERE id = $5""",
            status, last_active, client_app, info_json, id,
        )
    else:
        await _execute("UPDATE screens SET status = $1, last_active = $2 WHERE id = $3", status, last_active, id)


async def screen_set_remote_command(id: str, command: Optional[Dict[str, Any]]) -> None:
    cmd_json = json.dumps(command) if command is not None else None
    await _execute("UPDATE screens SET remote_command = $1::jsonb WHERE id = $2", cmd_json, id)


async def screen_clear_remote_command(id: str, expected_cmd_id: Optional[str] = None) -> None:
    if expected_cmd_id:
        await _execute(
            """UPDATE screens
               SET remote_command = NULL
               WHERE id = $1 AND remote_command->>'cmd_id' = $2""",
            id, str(expected_cmd_id),
        )
    else:
        await _execute("UPDATE screens SET remote_command = NULL WHERE id = $1", id)


async def screen_update_lg_bridge_by_slug(
    slug: str,
    bridge_info: Dict[str, Any],
    ack_cmd_id: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Persist LAN LG bridge hardware telemetry independently of player heartbeat/client_info."""
    info_json = json.dumps(bridge_info or {})
    if ack_cmd_id:
        await _execute(
            """UPDATE screens
               SET lg_bridge_info = $1::jsonb,
                   lg_bridge_command = CASE
                       WHEN lg_bridge_command->>'cmd_id' = $2 THEN NULL
                       ELSE lg_bridge_command
                   END
               WHERE slug = $3""",
            info_json, str(ack_cmd_id), slug,
        )
    else:
        await _execute(
            "UPDATE screens SET lg_bridge_info = $1::jsonb WHERE slug = $2",
            info_json, slug,
        )
    return await screen_get_by_slug(slug)


async def screen_set_lg_bridge_command(id: str, command: Optional[Dict[str, Any]]) -> None:
    cmd_json = json.dumps(command) if command is not None else None
    await _execute("UPDATE screens SET lg_bridge_command = $1::jsonb WHERE id = $2", cmd_json, id)


async def screen_delete(id: str) -> bool:
    res = await _execute_many("DELETE FROM screens WHERE id = $1", id)
    return "DELETE 1" in res


# ---------- content ----------

async def content_get(id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM content WHERE id = $1", id)


async def content_get_many(ids: List[str]) -> Dict[str, Dict[str, Any]]:
    if not ids:
        return {}
    unique_ids = list({str(i) for i in ids if i})
    if not unique_ids:
        return {}
    rows = await _fetch_all("SELECT * FROM content WHERE id = ANY($1::text[])", unique_ids)
    return {r["id"]: r for r in rows}


async def content_list(org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    if org_id:
        return await _fetch_all("SELECT * FROM content WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 1000", org_id)
    return await _fetch_all("SELECT * FROM content ORDER BY created_at DESC LIMIT 1000")


async def content_insert(row: Dict[str, Any]) -> None:
    tags = json.dumps(row.get("tags") or [])
    playlist_urls = json.dumps(row.get("playlist_urls") or [])
    await _execute(
        """INSERT INTO content (id, title, type, file_url, duration, category, tags, thumbnail_url,
           autoplay, loop, playlist_urls, created_at, source_type, file_size, folder_id, brand, created_by_name, organization_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)""",
        row["id"], row["title"], row["type"], row["file_url"], row.get("duration", 10),
        row.get("category", "other"), tags, row.get("thumbnail_url"),
        row.get("autoplay", True), row.get("loop", True), playlist_urls, row["created_at"],
        row.get("source_type", "file"), row.get("file_size", 0), row.get("folder_id"),
        json.dumps(row.get("brand") or []), row.get("created_by_name"),
        row.get("organization_id", "default_sushimaster")
    )


async def content_delete(id: str) -> bool:
    res = await _execute_many("DELETE FROM content WHERE id = $1", id)
    return "DELETE 1" in res


async def content_get_usage(content_id: str, org_id: Optional[str] = None) -> Dict[str, List[Dict[str, Any]]]:
    """Check if content is used in screens or playlists"""
    if org_id:
        screens = await _fetch_all("""
            SELECT s.id, s.name, sz.zone_id 
            FROM screens s
            JOIN screen_zones sz ON s.id = sz.screen_id
            WHERE sz.content_id = $1 AND s.organization_id = $2
        """, content_id, org_id)
        playlists = await _fetch_all("""
            SELECT id, name 
            FROM playlists,
            jsonb_array_elements(items) as item
            WHERE item->>'content_id' = $1 AND organization_id = $2
        """, content_id, org_id)
    else:
        screens = await _fetch_all("""
            SELECT s.id, s.name, sz.zone_id 
            FROM screens s
            JOIN screen_zones sz ON s.id = sz.screen_id
            WHERE sz.content_id = $1
        """, content_id)
        playlists = await _fetch_all("""
            SELECT id, name 
            FROM playlists,
            jsonb_array_elements(items) as item
            WHERE item->>'content_id' = $1
        """, content_id)
    
    # Deduplicate playlists since jsonb_array_elements might return multiple rows per playlist
    unique_playlists = []
    seen_p_ids = set()
    for p in playlists:
        if p['id'] not in seen_p_ids:
            unique_playlists.append(p)
            seen_p_ids.add(p['id'])

    return {
        "screens": screens,
        "playlists": unique_playlists
    }


async def playlist_remove_content_item(content_id: str) -> None:
    """Remove a content item from all playlists that contain it"""
    # Postgres 12+ supports jsonb_set or we can just pull, filter and push
    # But for a clean solution, we update all playlists that contain the item
    playlists = await _fetch_all("""
        SELECT id, items FROM playlists 
        WHERE EXISTS (
            SELECT 1 FROM jsonb_array_elements(items) as item 
            WHERE item->>'content_id' = $1
        )
    """, content_id)
    
    for p in playlists:
        items = p['items']
        if isinstance(items, str):
            items = json.loads(items)
        
        new_items = [item for item in items if item.get('content_id') != content_id]
        
        await _execute(
            "UPDATE playlists SET items = $1 WHERE id = $2",
            json.dumps(new_items), p['id']
        )


async def content_clear_from_screen_zones(content_id: str) -> None:
    """Nullify content_id in screen_zones where this content is assigned"""
    await _execute("UPDATE screen_zones SET content_id = NULL WHERE content_id = $1", content_id)


async def content_count(org_id: Optional[str] = None) -> int:
    if org_id:
        r = await _fetch_one("SELECT count(*)::int AS c FROM content WHERE organization_id = $1", org_id)
    else:
        r = await _fetch_one("SELECT count(*)::int AS c FROM content")
    return r["c"] if r else 0


async def content_update_title(content_id: str, title: str) -> None:
    """Update content title (rename)"""
    await _execute("UPDATE content SET title = $1 WHERE id = $2", title, content_id)


async def content_update_brand(content_id: str, brand: List[str]) -> None:
    await _execute("UPDATE content SET brand = $1 WHERE id = $2", json.dumps(brand), content_id)


# ========== CONTENT FOLDERS ==========

async def folder_list(org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    if org_id:
        return await _fetch_all("SELECT * FROM content_folders WHERE organization_id = $1 ORDER BY created_at DESC", org_id)
    return await _fetch_all("SELECT * FROM content_folders ORDER BY created_at DESC")


async def folder_get_by_id(folder_id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM content_folders WHERE id = $1", folder_id)


async def folder_insert(row: Dict[str, Any]) -> str:
    res = await _fetch_one(
        """INSERT INTO content_folders (id, name, description, color, icon, created_at, updated_at, organization_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id""",
        row["id"], row["name"], row.get("description"), row.get("color", "#6366f1"),
        row.get("icon", "folder"), row["created_at"], row.get("updated_at"),
        row.get("organization_id", "default_sushimaster")
    )
    return res["id"]


async def folder_update(folder_id: str, data: Dict[str, Any]) -> None:
    # Build dynamic UPDATE query based on provided fields
    fields = []
    values = []
    param_idx = 1
    
    if "name" in data:
        fields.append(f"name = ${param_idx}")
        values.append(data["name"])
        param_idx += 1
    if "description" in data:
        fields.append(f"description = ${param_idx}")
        values.append(data["description"])
        param_idx += 1
    if "color" in data:
        fields.append(f"color = ${param_idx}")
        values.append(data["color"])
        param_idx += 1
    if "icon" in data:
        fields.append(f"icon = ${param_idx}")
        values.append(data["icon"])
        param_idx += 1
    
    # Always update updated_at
    fields.append(f"updated_at = NOW()")
    
    if not fields:
        return
    
    query = f"UPDATE content_folders SET {', '.join(fields)} WHERE id = ${param_idx}"
    values.append(folder_id)
    
    await _execute(query, *values)


async def folder_delete(folder_id: str) -> bool:
    # First, set folder_id to NULL for all content in this folder
    await _execute("UPDATE content SET folder_id = NULL WHERE folder_id = $1", folder_id)
    # Then delete the folder
    await _execute("DELETE FROM content_folders WHERE id = $1", folder_id)
    return True


async def content_update_folder(content_id: str, folder_id: Optional[str]) -> None:
    """Move content to a folder (or to root if folder_id is None)"""
    await _execute("UPDATE content SET folder_id = $1 WHERE id = $2", folder_id, content_id)


async def folder_get_content_count(folder_id: str) -> int:
    """Get count of content items in a folder"""
    # Assuming _fetch_val is defined elsewhere or needs to be added.
    # For now, using _fetch_one and extracting the count.
    r = await _fetch_one("SELECT COUNT(*)::int AS c FROM content WHERE folder_id = $1", folder_id)
    return r["c"] if r else 0


# ---------- playlists ----------

async def playlist_get(id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM playlists WHERE id = $1", id)


async def playlists_get_many(ids: List[str]) -> Dict[str, Dict[str, Any]]:
    if not ids:
        return {}
    unique_ids = list({str(i) for i in ids if i})
    if not unique_ids:
        return {}
    rows = await _fetch_all("SELECT * FROM playlists WHERE id = ANY($1::text[])", unique_ids)
    return {r["id"]: r for r in rows}


async def playlists_scheduled_active() -> List[Dict[str, Any]]:
    return await _fetch_all("SELECT * FROM playlists WHERE status = 'active' AND is_scheduled = TRUE ORDER BY created_at DESC")


async def playlists_list(org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    if org_id:
        return await _fetch_all("SELECT * FROM playlists WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 1000", org_id)
    return await _fetch_all("SELECT * FROM playlists ORDER BY created_at DESC LIMIT 1000")


async def playlist_insert(row: Dict[str, Any]) -> None:
    items = json.dumps(row.get("items") or [])
    await _execute(
        """INSERT INTO playlists (id, name, description, items, autoplay, loop, status, created_at, brand, created_by, is_scheduled, start_at, end_at, screen_ids, color, organization_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)""",
        row["id"], row["name"], row.get("description"), json.dumps(row.get("items") or []),
        row.get("autoplay", True), row.get("loop", True), row.get("status", "active"), row["created_at"],
        json.dumps(row.get("brand") or []), row.get("created_by"), row.get("is_scheduled", False),
        row.get("start_at"), row.get("end_at"), json.dumps(row.get("screen_ids") or []), row.get("color", "#4F46E5"),
        row.get("organization_id", "default_sushimaster")
    )


async def playlist_update(id: str, data: Dict[str, Any]) -> None:
    items = json.dumps(data.get("items") or [])
    await _execute(
        """UPDATE playlists SET name = $1, description = $2, items = $3, autoplay = $4, loop = $5, status = $6, brand = $7,
           is_scheduled = $8, start_at = $9, end_at = $10, screen_ids = $11, color = $12
           WHERE id = $13""",
        data["name"], data.get("description"), json.dumps(data.get("items") or []),
        data.get("autoplay", True), data.get("loop", True), data.get("status", "active"), 
        json.dumps(data.get("brand") or []), data.get("is_scheduled", False),
        data.get("start_at"), data.get("end_at"), json.dumps(data.get("screen_ids") or []), data.get("color", "#4F46E5"), id,
    )


async def playlist_delete(id: str) -> bool:
    res = await _execute_many("DELETE FROM playlists WHERE id = $1", id)
    return "DELETE 1" in res


# ---------- products ----------

async def product_get(id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM products WHERE id = $1", id)


async def product_get_by_name(name: str, org_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
    if org_id:
        return await _fetch_one("SELECT * FROM products WHERE name = $1 AND organization_id = $2", name, org_id)
    return await _fetch_one("SELECT * FROM products WHERE name = $1", name)


async def products_list(org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    if org_id:
        return await _fetch_all("SELECT * FROM products WHERE organization_id = $1 ORDER BY order_index ASC, created_at ASC LIMIT 1000", org_id)
    return await _fetch_all("SELECT * FROM products ORDER BY order_index ASC, created_at ASC LIMIT 1000")


async def products_by_category(categories: List[str], org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    if not categories:
        return []
    if org_id:
        return await _fetch_all(
            "SELECT * FROM products WHERE category = ANY($1::text[]) AND organization_id = $2 LIMIT 1000", categories, org_id
        )
    return await _fetch_all(
        "SELECT * FROM products WHERE category = ANY($1::text[]) LIMIT 1000", categories
    )


async def product_insert(row: Dict[str, Any]) -> None:
    await _execute(
        """INSERT INTO products (id, name, description, price, currency, category, image_url,
           available, featured, order_index, created_at, location_id, iiko_id, organization_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)""",
        row["id"], row["name"], row.get("description"), row["price"], row.get("currency", "RON"),
        row["category"], row.get("image_url"), row.get("available", True), row.get("featured", False),
        row.get("order_index", 0), row.get("created_at"), row.get("location_id"), row.get("iiko_id"),
        row.get("organization_id", "default_sushimaster")
    )


async def product_update(id: str, data: Dict[str, Any]) -> None:
    await _execute(
        """UPDATE products SET name = $1, description = $2, price = $3, currency = $4, category = $5,
           image_url = $6, available = $7, featured = $8, order_index = $9, location_id = $10, iiko_id = $11 WHERE id = $12""",
        data["name"], data.get("description"), data["price"], data.get("currency", "RON"),
        data["category"], data.get("image_url"), data.get("available", True), data.get("featured", False),
        data.get("order_index", 0), data.get("location_id"), data.get("iiko_id"), id,
    )


async def product_upsert_by_name(row: Dict[str, Any]) -> None:
    """Insert or update by name (scoped strictly by organization_id)."""
    org_id = row.get("organization_id", "default_sushimaster")
    existing = await product_get_by_name(row["name"], org_id=org_id)
    if existing:
        await product_update(existing["id"], row)
    else:
        await product_insert(row)


async def product_delete(id: str) -> bool:
    res = await _execute_many("DELETE FROM products WHERE id = $1", id)
    return "DELETE 1" in res


async def products_count(org_id: Optional[str] = None) -> int:
    if org_id:
        r = await _fetch_one("SELECT count(*)::int AS c FROM products WHERE organization_id = $1", org_id)
    else:
        r = await _fetch_one("SELECT count(*)::int AS c FROM products")
    return r["c"] if r else 0


# ---------- digital_menus ----------

async def digital_menu_get(id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM digital_menus WHERE id = $1", id)


async def digital_menus_list(org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    if org_id:
        return await _fetch_all("SELECT * FROM digital_menus WHERE organization_id = $1 LIMIT 1000", org_id)
    return await _fetch_all("SELECT * FROM digital_menus LIMIT 1000")


async def digital_menu_insert(row: Dict[str, Any]) -> None:
    sp = json.dumps(row.get("selected_products") or [])
    sc = json.dumps(row.get("selected_categories") or [])
    pp = json.dumps(row.get("promo_products") or [])
    await _execute(
        """INSERT INTO digital_menus (id, name, template_id, selected_products, selected_categories,
           promo_products, show_promo_slides, promo_slide_duration, products_per_page, page_duration,
           auto_rotate, background_image_url, status, created_at, organization_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)""",
        row["id"], row["name"], row.get("template_id"), sp, sc, pp,
        row.get("show_promo_slides", False), row.get("promo_slide_duration", 8),
        row.get("products_per_page", 6), row.get("page_duration", 10),
        row.get("auto_rotate", True), row.get("background_image_url"), row.get("status", "active"), row["created_at"],
        row.get("organization_id", "default_sushimaster")
    )


async def digital_menu_update(id: str, data: Dict[str, Any]) -> None:
    sp = json.dumps(data.get("selected_products") or [])
    sc = json.dumps(data.get("selected_categories") or [])
    pp = json.dumps(data.get("promo_products") or [])
    await _execute(
        """UPDATE digital_menus SET name = $1, template_id = $2, selected_products = $3,
           selected_categories = $4, promo_products = $5, show_promo_slides = $6, promo_slide_duration = $7,
           products_per_page = $8, page_duration = $9, auto_rotate = $10, background_image_url = $11, 
           status = $12 WHERE id = $13""",
        data["name"], data.get("template_id"), sp, sc, pp,
        data.get("show_promo_slides", False), data.get("promo_slide_duration", 8),
        data.get("products_per_page", 6), data.get("page_duration", 10),
        data.get("auto_rotate", True), data.get("background_image_url"), data.get("status", "active"), id,
    )


async def digital_menu_delete(id: str) -> bool:
    res = await _execute_many("DELETE FROM digital_menus WHERE id = $1", id)
    return "DELETE 1" in res


# ---------- screen_zones ----------

async def screen_zones_list(screen_id: str) -> List[Dict[str, Any]]:
    return await _fetch_all("SELECT * FROM screen_zones WHERE screen_id = $1", screen_id)


async def screen_zone_get(id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM screen_zones WHERE id = $1", id)


async def screen_zones_for_screens(screen_ids: List[str]) -> Dict[str, List[Dict[str, Any]]]:
    if not screen_ids:
        return {}
    unique_ids = list({str(i) for i in screen_ids if i})
    if not unique_ids:
        return {}
    rows = await _fetch_all("SELECT * FROM screen_zones WHERE screen_id = ANY($1::text[])", unique_ids)
    out: Dict[str, List[Dict[str, Any]]] = {}
    for r in rows:
        sid = r["screen_id"]
        out.setdefault(sid, []).append(r)
    return out


async def screen_zones_delete_by_screen_and_zone(screen_id: str, zone_id: str) -> None:
    await _execute("DELETE FROM screen_zones WHERE screen_id = $1 AND zone_id = $2", screen_id, zone_id)


async def screen_zone_insert(row: Dict[str, Any]) -> None:
    await _execute(
        """INSERT INTO screen_zones (id, screen_id, zone_id, content_type, digital_menu_id, playlist_id,
           content_id, weather_location, custom_html, fit_mode)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)""",
        row["id"], row["screen_id"], row["zone_id"], row["content_type"],
        row.get("digital_menu_id"), row.get("playlist_id"), row.get("content_id"),
        row.get("weather_location"), row.get("custom_html"), row.get("fit_mode", "cover"),
    )


async def screen_zone_delete(id: str) -> bool:
    res = await _execute_many("DELETE FROM screen_zones WHERE id = $1", id)
    return "DELETE 1" in res


async def screen_zones_delete_by_screen(screen_id: str) -> None:
    await _execute("DELETE FROM screen_zones WHERE screen_id = $1", screen_id)


# ---------- dashboard ----------

async def locations_count(location_id: Optional[str] = None, org_id: Optional[str] = None) -> int:
    if location_id:
        return 1
    if org_id:
        r = await _fetch_one("SELECT count(*)::int AS c FROM locations WHERE organization_id = $1", org_id)
    else:
        r = await _fetch_one("SELECT count(*)::int AS c FROM locations")
    return r["c"] if r else 0


async def screens_count(location_id: Optional[str] = None, org_id: Optional[str] = None) -> int:
    if location_id:
        r = await _fetch_one("SELECT count(*)::int AS c FROM screens WHERE location_id = $1", location_id)
    elif org_id:
        r = await _fetch_one("SELECT count(*)::int AS c FROM screens WHERE organization_id = $1", org_id)
    else:
        r = await _fetch_one("SELECT count(*)::int AS c FROM screens")
    return r["c"] if r else 0


async def screens_count_online(location_id: Optional[str] = None, org_id: Optional[str] = None) -> int:
    # Fast-heartbeat v2 screens go offline after 3 minutes; classic screens keep 20 minutes.
    live_cond = """(
        last_active IS NOT NULL AND (
            (client_app IS NOT NULL AND last_active >= NOW() - INTERVAL '3 minutes')
            OR
            (client_app IS NULL AND last_active >= NOW() - INTERVAL '20 minutes')
        )
    )"""
    if location_id:
        r = await _fetch_one(f"""
            SELECT count(*)::int AS c 
            FROM screens 
            WHERE {live_cond}
            AND location_id = $1
        """, location_id)
    elif org_id:
        r = await _fetch_one(f"""
            SELECT count(*)::int AS c 
            FROM screens 
            WHERE {live_cond}
            AND organization_id = $1
        """, org_id)
    else:
        r = await _fetch_one(f"""
            SELECT count(*)::int AS c 
            FROM screens 
            WHERE {live_cond}
        """)
    return r["c"] if r else 0


# ---------- password resets ----------

async def password_reset_create(email: str, token: str, expires_at: Any) -> None:
    # Upsert: if email exists, update token and expiry
    await _execute(
        """INSERT INTO password_resets (email, token, expires_at, created_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (email) DO UPDATE 
           SET token = $2, expires_at = $3, created_at = NOW()""",
        email, token, expires_at
    )


async def password_reset_get(token: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM password_resets WHERE token = $1", token)


async def password_reset_delete(token: str) -> None:
    await _execute("DELETE FROM password_resets WHERE token = $1", token)


async def user_update_password(email: str, hashed_password: str) -> None:
    await _execute("UPDATE users SET hashed_password = $1 WHERE email = $2", hashed_password, email)


# ---------- audio streaming ----------

async def audio_playlist_create(row: Dict[str, Any]) -> None:
    await _execute(
        """INSERT INTO audio_playlists (id, name, location_id, ad_frequency, description, created_at, organization_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)""",
        row["id"], row["name"], row.get("location_id"), row.get("ad_frequency", 3), row.get("description"), row["created_at"],
        row.get("organization_id", "default_sushimaster")
    )


async def audio_playlists_list(org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    where_clause = "WHERE ap.organization_id = $1" if org_id else ""
    params = [org_id] if org_id else []
    return await _fetch_all(f"""
        SELECT ap.*, l.name as location_name 
        FROM audio_playlists ap 
        LEFT JOIN locations l ON ap.location_id = l.id 
        {where_clause}
        ORDER BY ap.created_at DESC
    """, *params)


async def audio_playlist_get(id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM audio_playlists WHERE id = $1", id)


async def audio_playlist_update(id: str, data: Dict[str, Any]) -> None:
    await _execute(
        """UPDATE audio_playlists SET name = $1, location_id = $2, ad_frequency = $3, description = $4
           WHERE id = $5""",
        data["name"], data.get("location_id"), data.get("ad_frequency", 3), data.get("description"), id
    )


async def audio_playlist_delete(id: str) -> bool:
    res = await _execute_many("DELETE FROM audio_playlists WHERE id = $1", id)
    return "DELETE 1" in res


async def audio_track_insert(row: Dict[str, Any]) -> None:
    await _execute(
        """INSERT INTO audio_tracks (id, playlist_id, title, url, type, source_type, duration, position, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)""",
        row["id"], row["playlist_id"], row["title"], row["url"], row.get("type", "music"),
        row.get("source_type", "file"), row.get("duration", 0), row.get("position", 0), row["created_at"]
    )


async def audio_tracks_by_playlist(playlist_id: str) -> List[Dict[str, Any]]:
    return await _fetch_all("SELECT * FROM audio_tracks WHERE playlist_id = $1 ORDER BY position ASC, created_at ASC", playlist_id)


async def audio_track_get(id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM audio_tracks WHERE id = $1", id)


async def audio_track_delete(id: str) -> bool:
    res = await _execute_many("DELETE FROM audio_tracks WHERE id = $1", id)
    return "DELETE 1" in res


# ============================================================================
# HAPPY HOUR SCHEDULES
# ============================================================================

async def happy_hour_list(org_id: Optional[str] = None):
    """Get happy hour schedules"""
    async with pool.acquire() as conn:
        if org_id:
            rows = await conn.fetch("""
                SELECT * FROM happy_hour_schedules
                WHERE organization_id = $1
                ORDER BY created_at DESC
            """, org_id)
        else:
            rows = await conn.fetch("""
                SELECT * FROM happy_hour_schedules
                ORDER BY created_at DESC
            """)
        return [dict(r) for r in rows]

async def happy_hour_get(schedule_id: str):
    """Get a single happy hour schedule by ID"""
    async with pool.acquire() as conn:
        row = await conn.fetchrow("""
            SELECT * FROM happy_hour_schedules
            WHERE id = $1::uuid
        """, schedule_id)
        return dict(row) if row else None

async def happy_hour_insert(data: dict):
    """Create a new happy hour schedule"""
    # Parse time strings to datetime.time objects if needed
    start_time = data.get('start_time')
    if isinstance(start_time, str):
        for fmt in ("%H:%M:%S", "%H:%M"):
            try:
                start_time = datetime.strptime(start_time, fmt).time()
                break
            except ValueError:
                continue
            
    end_time = data.get('end_time')
    if isinstance(end_time, str):
        for fmt in ("%H:%M:%S", "%H:%M"):
            try:
                end_time = datetime.strptime(end_time, fmt).time()
                break
            except ValueError:
                continue

    async with pool.acquire() as conn:
        row = await conn.fetchrow("""
            INSERT INTO happy_hour_schedules (
                name, city, screen_ids, start_time, end_time,
                content_type, content_id, playlist_id, active, days_of_week, created_by, location_ids, organization_id
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
            RETURNING *
        """,
            data.get('name'),
            data.get('city'),
            data.get('screen_ids', []),
            start_time,
            end_time,
            data.get('content_type'),
            data.get('content_id'),
            data.get('playlist_id'),
            data.get('active', True),
            data.get('days_of_week', [1, 2, 3, 4, 5, 6, 7]),
            data.get('created_by'),
            data.get('location_ids', []),
            data.get('organization_id', 'default_sushimaster')
        )
        return dict(row) if row else None

async def happy_hour_update(schedule_id: str, data: dict):
    """Update an existing happy hour schedule"""
    # Parse time strings to datetime.time objects if needed
    start_time = data.get('start_time')
    if isinstance(start_time, str):
        for fmt in ("%H:%M:%S", "%H:%M"):
            try:
                start_time = datetime.strptime(start_time, fmt).time()
                break
            except ValueError:
                continue
            
    end_time = data.get('end_time')
    if isinstance(end_time, str):
        for fmt in ("%H:%M:%S", "%H:%M"):
            try:
                end_time = datetime.strptime(end_time, fmt).time()
                break
            except ValueError:
                continue

    async with pool.acquire() as conn:
        row = await conn.fetchrow("""
            UPDATE happy_hour_schedules
            SET name = $2, city = $3, screen_ids = $4, start_time = $5,
                end_time = $6, content_type = $7, content_id = $8,
                playlist_id = $9, active = $10, days_of_week = $11,
                location_ids = $12, updated_at = NOW()
            WHERE id = $1::uuid
            RETURNING *
        """,
            schedule_id,
            data.get('name'),
            data.get('city'),
            data.get('screen_ids', []),
            start_time,
            end_time,
            data.get('content_type'),
            data.get('content_id'),
            data.get('playlist_id'),
            data.get('active', True),
            data.get('days_of_week', [1, 2, 3, 4, 5, 6, 7]),
            data.get('location_ids', [])
        )
        return dict(row) if row else None

async def happy_hour_delete(schedule_id: str):
    """Delete a happy hour schedule"""
    async with pool.acquire() as conn:
        await conn.execute("""
            DELETE FROM happy_hour_schedules
            WHERE id = $1::uuid
        """, schedule_id)



# ---------- brands ----------

async def brand_insert(row: Dict[str, Any]) -> None:
    await _execute(
        """INSERT INTO brands (id, name, address, logo_url, created_at, organization_id)
           VALUES ($1, $2, $3, $4, $5, $6)""",
        row["id"], row["name"], row.get("address"), row.get("logo_url"), row["created_at"],
        row.get("organization_id", "default_sushimaster")
    )

async def brands_list(org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    if org_id:
        return await _fetch_all("SELECT * FROM brands WHERE organization_id = $1 ORDER BY name ASC", org_id)
    return await _fetch_all("SELECT * FROM brands ORDER BY name ASC")

async def brand_get(brand_id: str) -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM brands WHERE id = $1", brand_id)

async def brand_update(brand_id: str, row: Dict[str, Any]) -> None:
    await _execute(
        "UPDATE brands SET name=$1, address=$2, logo_url=$3 WHERE id=$4",
        row["name"], row.get("address"), row.get("logo_url"), brand_id
    )

async def brand_delete(brand_id: str) -> bool:
    count = await _fetch_one("SELECT count(*) as c FROM brands WHERE id = $1", brand_id)
    if count["c"] == 0:
        return False
    await _execute("DELETE FROM brands WHERE id = $1", brand_id)
    return True
# ---------- activity logs ----------

async def log_activity(
    user_id: Optional[str], 
    user_name: Optional[str], 
    action: str, 
    entity_type: Optional[str] = None, 
    entity_id: Optional[str] = None, 
    level: str = 'INFO', 
    details: Optional[Dict[str, Any]] = None,
    organization_id: Optional[str] = None
) -> None:
    """Record a user or system action in the logs"""
    # Force string conversion for IDs to prevent asyncpg DataError (integer vs uuid/text)
    user_id_str = str(user_id) if user_id is not None else None
    entity_id_str = str(entity_id) if entity_id is not None else None
    org_id = organization_id or (details.get("org_id") if details else None)
    
    async with pool.acquire() as conn:
        if not org_id and user_id_str:
            row = await conn.fetchrow("SELECT organization_id FROM users WHERE id = $1", user_id_str)
            if row and row["organization_id"]:
                org_id = row["organization_id"]
        org_id = org_id or 'default_sushimaster'

        await conn.execute("""
            INSERT INTO activity_logs (user_id, user_name, action, entity_type, entity_id, level, details, organization_id)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        """, user_id_str, user_name, action, entity_type, entity_id_str, level, json.dumps(details) if details else None, org_id)

async def get_activity_logs(
    entity_type: Optional[str] = None, 
    level: Optional[str] = None, 
    user_id: Optional[str] = None,
    location_id: Optional[str] = None,
    limit: int = 50, 
    offset: int = 0,
    org_id: Optional[str] = None
) -> List[Dict[str, Any]]:
    """Fetch activity logs with multi-tenant filtering"""
    query = """
        SELECT a.*, u.full_name as user_real_name, u.role as user_role, u.location_id as user_location_id,
               o.name as organization_name
        FROM activity_logs a
        LEFT JOIN users u ON a.user_id = u.id
        LEFT JOIN organizations o ON (COALESCE(a.organization_id, u.organization_id) = o.id)
    """
    conditions = []
    params = []
    
    if org_id:
        params.append(org_id)
        conditions.append(f"(a.organization_id = ${len(params)} OR (a.organization_id IS NULL AND u.organization_id = ${len(params)}))")

    if entity_type:
        params.append(entity_type)
        conditions.append(f"a.entity_type = ${len(params)}")
        
    if level:
        params.append(level)
        conditions.append(f"a.level = ${len(params)}")
    
    if user_id:
        params.append(user_id)
        conditions.append(f"a.user_id = ${len(params)}")
        
    if location_id:
        params.append(location_id)
        # Filter by user's location OR if the entity itself is that location
        conditions.append(f"(u.location_id = ${len(params)} OR (a.entity_type = 'location' AND a.entity_id = ${len(params)}))")

    if conditions:
        query += " WHERE " + " AND ".join(conditions)
        
    # Sort and Paginator
    query += f" ORDER BY a.created_at DESC LIMIT ${len(params) + 1} OFFSET ${len(params) + 2}"
    params.extend([limit, offset])
    
    async with pool.acquire() as conn:
        rows = await conn.fetch(query, *params)
        return [dict(r) for r in rows]

async def happy_hours_active_now() -> List[Dict[str, Any]]:
    """Get currently active happy hour schedules based on time and day"""
    async with pool.acquire() as conn:
        rows = await conn.fetch("""
            SELECT * FROM happy_hour_schedules
            WHERE active = true
            AND (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Bucharest')::time BETWEEN start_time AND end_time
            AND EXTRACT(ISODOW FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Bucharest')::date)::int = ANY(days_of_week)
        """)
        return [dict(r) for r in rows]


# ---------- billing ----------

async def billing_config_get() -> Optional[Dict[str, Any]]:
    return await _fetch_one("SELECT * FROM billing_config WHERE id = 'default'")


async def billing_config_upsert(data: Dict[str, Any]) -> None:
    await _execute(
        """INSERT INTO billing_config (id, price_per_screen, currency, notes, updated_at)
           VALUES ('default', $1, $2, $3, NOW())
           ON CONFLICT (id) DO UPDATE SET
             price_per_screen = EXCLUDED.price_per_screen,
             currency = EXCLUDED.currency,
             notes = EXCLUDED.notes,
             updated_at = NOW()""",
        float(data.get("price_per_screen", 0)),
        data.get("currency", "EUR"),
        data.get("notes", ""),
    )


async def billing_summary(date_from: Optional[datetime] = None, date_to: Optional[datetime] = None, org_id: Optional[str] = None) -> List[Dict[str, Any]]:
    """Get screen counts per location for billing purposes, optionally filtered by date range and org_id.
    A screen counts if it was created before date_to (existed during the period).
    """
    conditions = []
    params = []
    idx = 1
    if date_from:
        conditions.append(f"s.created_at >= ${idx}::timestamptz")
        params.append(date_from)
        idx += 1
    if date_to:
        conditions.append(f"s.created_at <= ${idx}::timestamptz")
        params.append(date_to)
        idx += 1

    screen_where = (" AND " + " AND ".join(conditions)) if conditions else ""
    loc_where = ""
    if org_id:
        loc_where = f"WHERE l.organization_id = ${idx}"
        params.append(org_id)

    query = f"""
        SELECT
            l.id,
            l.name,
            l.city,
            COUNT(s.id) FILTER (WHERE s.id IS NOT NULL{screen_where})::int AS screen_count,
            COUNT(s.id) FILTER (WHERE s.status = 'active'{screen_where})::int AS screens_online,
            MIN(s.created_at) FILTER (WHERE s.id IS NOT NULL{screen_where}) AS first_screen_date
        FROM locations l
        LEFT JOIN screens s ON s.location_id = l.id
        {loc_where}
        GROUP BY l.id, l.name, l.city
        ORDER BY l.city ASC, l.name ASC
    """
    return await _fetch_all(query, *params)


