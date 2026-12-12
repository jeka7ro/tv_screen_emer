import json
import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Form, status, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, FileResponse, RedirectResponse, StreamingResponse
import hashlib
import hmac
import io
import zipfile
import subprocess
import tempfile
import urllib.request
from fastapi.staticfiles import StaticFiles
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
from pathlib import Path
import re
from urllib.parse import urlparse

# Determine upload directory (Render uses /opt/render/project/src/backend/uploads usually, or absolute path)
# We'll use absolute path relative to this file to be safe
BASE_DIR = Path(__file__).resolve().parent
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)
logger.info("Server starting...")

from pydantic import BaseModel, Field, ConfigDict, EmailStr
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timezone, timedelta
import bcrypt
from jose import JWTError, jwt
import shutil
from PIL import Image

from db import (
    init_db,
    close_db,
    organizations_list,
    organization_get,
    organization_create,
    organization_update,
    organization_delete,
    user_get_by_email,
    user_insert,
    user_update_last_login,
    users_count,
    users_list,
    user_delete,
    user_update,
    user_update_status,
    user_update_password_by_id,
    invitation_get_by_code,
    invitation_insert,
    invitation_increment_uses,
    invitations_list,
    invitation_deactivate,
    location_get,
    locations_list,
    location_insert,
    location_update,
    location_delete,
    locations_count,
    screen_get,
    screen_get_by_slug,
    screens_list,
    screen_exists_by_slug,
    screen_insert,
    screen_update,
    screen_update_sync,
    screen_update_heartbeat,
    screen_set_remote_command,
    screen_clear_remote_command,
    screen_update_lg_bridge_by_slug,
    screen_set_lg_bridge_command,
    screen_delete,
    screens_count,
    screens_count_online,
    screen_zones_list,
    screen_zone_get,
    screen_zones_for_screens,
    screen_zones_delete_by_screen_and_zone,
    screen_zone_insert,
    screen_zone_delete,
    screen_zones_delete_by_screen,
    content_get,
    content_get_many,
    content_list,
    content_insert,
    content_delete,
    content_count,
    content_update_title,
    playlist_get,
    playlists_get_many,
    playlists_scheduled_active,
    playlists_list,
    playlist_insert,
    playlist_update,
    playlist_delete,
    product_get,
    product_get_by_name,
    products_list,
    products_by_category,
    product_insert,
    product_update,
    product_upsert_by_name,
    product_delete,
    products_count,
    digital_menu_get,
    digital_menus_list,
    digital_menu_insert,
    digital_menu_update,
    digital_menu_delete,
    screens_by_sync_group,
    sync_groups_list,
    sync_groups_list,
    password_reset_delete,
    user_update_password,
    folder_list,
    folder_get_by_id,
    folder_insert,
    folder_update,
    folder_delete,
    content_update_folder,
    content_update_brand,
    audio_playlist_create,
    audio_playlists_list,
    audio_playlist_get,
    audio_playlist_delete,
    audio_track_insert,
    audio_tracks_by_playlist,
    audio_track_get,
    audio_track_delete,
    audio_playlist_update,
    brand_insert,
    brand_update,
    brand_delete,
    brand_get,
    brands_list,
    happy_hour_list,
    happy_hour_get,
    happy_hour_insert,
    happy_hour_update,
    happy_hour_delete,
    happy_hours_active_now,
    content_get_usage,
    playlist_remove_content_item,
    content_clear_from_screen_zones,
    log_activity,
    get_activity_logs,
    billing_config_get,
    billing_config_upsert,
    billing_summary
)

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# Initialize Cloudflare R2 Storage (S3-compatible, zero egress)
import boto3
R2_ACCOUNT_ID = os.environ.get("R2_ACCOUNT_ID", "")
R2_ACCESS_KEY_ID = os.environ.get("R2_ACCESS_KEY_ID", "")
R2_SECRET_ACCESS_KEY = os.environ.get("R2_SECRET_ACCESS_KEY", "")
R2_BUCKET_NAME = os.environ.get("R2_BUCKET_NAME", "smr-media")
R2_PUBLIC_URL = os.environ.get("R2_PUBLIC_URL", "")
R2_ENDPOINT = f"https://{R2_ACCOUNT_ID}.r2.cloudflarestorage.com" if R2_ACCOUNT_ID else None

s3_client = None
if R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY and R2_ENDPOINT:
    s3_client = boto3.client(
        "s3",
        endpoint_url=R2_ENDPOINT,
        aws_access_key_id=R2_ACCESS_KEY_ID,
        aws_secret_access_key=R2_SECRET_ACCESS_KEY,
        region_name="auto",
    )
    print(f"✅ R2 Storage initialized: {R2_BUCKET_NAME}")
else:
    print("⚠️ R2 Storage not configured, using local fallback")

STORAGE_BUCKET = "content"

# Keep Supabase client for backward compatibility (DB auth only)
try:
    from supabase import create_client, Client
    SUPABASE_URL = os.environ.get("SUPABASE_URL")
    SUPABASE_KEY = os.environ.get("SUPABASE_KEY")
    supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY) if SUPABASE_URL and SUPABASE_KEY else None
except Exception:
    supabase = None

# Local storage fallback will use UPLOAD_DIR (defined below)
# Helper functions for R2 Storage (replaces Supabase Storage)
async def upload_to_supabase(file_bytes: bytes, file_path: str, content_type: str) -> str:
    """Upload file to Cloudflare R2 Storage with local fallback"""
    # Try R2 first
    if s3_client:
        try:
            s3_client.put_object(
                Bucket=R2_BUCKET_NAME,
                Key=file_path,
                Body=file_bytes,
                ContentType=content_type,
                CacheControl="public, max-age=31536000, immutable",
            )
            public_url = f"{R2_PUBLIC_URL}/{file_path}"
            print(f"✅ Uploaded to R2: {file_path}")
            return public_url
        except Exception as e:
            print(f"R2 upload failed, falling back to local storage: {e}")
    
    # Fallback: save locally
    try:
        local_uploads_dir = ROOT_DIR / "uploads"
        local_path = local_uploads_dir / file_path
        local_path.parent.mkdir(parents=True, exist_ok=True)
        with open(local_path, "wb") as f:
            f.write(file_bytes)
        
        public_url = f"/api/uploads/{file_path}"
        print(f"File saved locally: {local_path} -> {public_url}")
        return public_url
    except Exception as e:
        print(f"Local storage also failed: {e}")
        raise HTTPException(status_code=500, detail=f"Storage upload failed: {str(e)}")

async def delete_from_supabase(file_path: str):
    """Delete file from R2 Storage"""
    if not s3_client:
        return
    try:
        s3_client.delete_object(Bucket=R2_BUCKET_NAME, Key=file_path)
        print(f"🗑 Deleted from R2: {file_path}")
    except Exception as e:
        print(f"R2 delete error: {e}")

# JWT settings
SECRET_KEY = os.environ.get("SECRET_KEY", "sushimaster-secret-key-change-in-production")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7  # 7 days

# Email settings
SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "")
FROM_EMAIL = os.environ.get("FROM_EMAIL", "noreply@sushimaster.ro")

# Security
security = HTTPBearer()

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing database connection...")
    keepalive_task = None
    try:
        # Give DB more time if needed, but provide clear error
        await asyncio.wait_for(init_db(), timeout=120.0)
        logger.info("Database initialized successfully.")
        keepalive_task = asyncio.create_task(_brasov_hourly_keepalive_loop())
    except asyncio.TimeoutError:
        logger.error(
            "CRITICAL: Database connection timed out after 120s. "
            "Check DATABASE_URL and if Render/Supabase have connectivity issues (e.g., IPv6)."
        )
        # We don't raise here if we want the app to bind to the port anyway, 
        # but usually a broken DB means a broken app. 
        # However, Render kills the app if it doesn't bind.
        # Let's let it proceed to bind so we might at least see a 500 later.
    except Exception as e:
        logger.error(f"CRITICAL: Application startup failed: {e}")
        # Same here, let it try to start
    yield
    logger.info("Shutting down...")
    if keepalive_task and not keepalive_task.done():
        keepalive_task.cancel()
        try:
            await keepalive_task
        except asyncio.CancelledError:
            pass
    await close_db()

# Create the main app with increased file size limit
app = FastAPI(title="TV Screen Emergency API", lifespan=lifespan)

@app.get("/api/version")
async def get_version():
    return {"version": "1.0.8", "features": ["folders", "db_fix", "brasov_15m_keepalive", "tv_bv_diag", "tv_bv_fast_unit_concat", "tv_bv_honest_render_status", "brasov_lg_lan_bridge"]}

# Increase max request body size to 500MB for video uploads
app.router.route_class = type('CustomRoute', (app.router.route_class,), {
})

# CORS will be added after all other app setup to be outermost

import traceback # For deep error reporting

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

@app.middleware("http")
async def log_origin_middleware(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin:
        logging.getLogger("uvicorn.error").info(f"DEBUG: Incoming request from Origin: {origin}")
    return await call_next(request)

# Ensure upload directories exist
UPLOAD_DIR = ROOT_DIR / "uploads"
IMAGES_DIR = UPLOAD_DIR / "images"
VIDEOS_DIR = UPLOAD_DIR / "videos"
for dir in [UPLOAD_DIR, IMAGES_DIR, VIDEOS_DIR]:
    dir.mkdir(exist_ok=True)

# Mount static files
app.mount("/api/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# Add Cache-Control headers for media files to reduce egress
@app.middleware("http")
async def add_cache_headers(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    # Set long cache for uploaded media files (images, videos)
    if path.startswith("/api/uploads/"):
        response.headers["Cache-Control"] = "public, max-age=604800, immutable"  # 7 days
        response.headers["Vary"] = "Accept-Encoding"
    return response

@app.get("/")
async def health_check():
    return {"status": "ok", "message": "SushiMaster TV API is running"}

# ============ MODELS ============

class User(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    email: EmailStr
    full_name: Optional[str] = "Unknown"
    hashed_password: str
    is_super_admin: bool = False
    role: str = "admin"  # admin, manager
    location_id: Optional[str] = None
    status: str = "active"  # active, suspended
    avatar_url: Optional[str] = None
    organization_id: str = "default_sushimaster"
    created_at: Optional[datetime] = Field(default_factory=lambda: datetime.now(timezone.utc))
    last_login: Optional[datetime] = None


class InvitationLink(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    code: str = Field(default_factory=lambda: str(uuid.uuid4())[:8])
    created_by: str  # User ID
    expires_at: datetime
    max_uses: int = 1
    uses: int = 0
    role: str = "admin"
    location_id: Optional[str] = None
    is_active: bool = True
    organization_id: str = "default_sushimaster"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class InvitationCreate(BaseModel):
    expires_in_days: int = 7
    max_uses: int = 1
    role: str = "admin"
    location_id: Optional[str] = None
    organization_id: Optional[str] = None

class OrganizationCreate(BaseModel):
    name: str
    id: Optional[str] = None

class OrganizationUpdate(BaseModel):
    name: str

class OrganizationResponse(BaseModel):
    id: str
    name: str
    created_at: datetime
    users_count: Optional[int] = 0
    screens_count: Optional[int] = 0
    locations_count: Optional[int] = 0
    logo_url: Optional[str] = None

class UserCreate(BaseModel):
    email: EmailStr
    password: str
    full_name: str
    invitation_code: Optional[str] = None

class AdminUserCreate(BaseModel):
    email: EmailStr
    password: str
    full_name: str
    role: str = "admin"
    organization_id: Optional[str] = None
    location_id: Optional[str] = None

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserResponse(BaseModel):
    id: str
    email: str
    full_name: str
    is_super_admin: bool = False
    role: str = "admin"
    location_id: Optional[str] = None
    status: str = "active"
    avatar_url: Optional[str] = None
    organization_id: str = "default_sushimaster"
    organization_name: Optional[str] = None
    last_login: Optional[datetime] = None
    created_at: Optional[datetime] = None

class UserStatusUpdate(BaseModel):
    status: str

class UserResetPassword(BaseModel):
    new_password: str = Field(min_length=6)

class Token(BaseModel):
    access_token: str
    token_type: str
    user: UserResponse

class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    role: Optional[str] = None
    location_id: Optional[str] = None
    avatar_url: Optional[str] = None
    organization_id: Optional[str] = None

class Location(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    address: str
    city: str
    status: str = "active"  # active, inactive
    timezone: str = "Europe/Bucharest"
    security_code: Optional[str] = None
    iiko_organization_id: Optional[str] = None
    organization_id: Optional[str] = "default_sushimaster"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class LocationCreate(BaseModel):
    name: str
    address: str
    city: str
    status: Optional[str] = "active"
    timezone: Optional[str] = "Europe/Bucharest"
    security_code: Optional[str] = None
    iiko_organization_id: Optional[str] = None
    organization_id: Optional[str] = None

class Brand(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    address: Optional[str] = None
    logo_url: Optional[str] = None
    organization_id: Optional[str] = "default_sushimaster"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class BrandCreate(BaseModel):
    name: str
    address: Optional[str] = None
    logo_url: Optional[str] = None
    organization_id: Optional[str] = None

class Screen(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    location_id: str
    name: str
    slug: str
    resolution: Optional[str] = "1920x1080"
    orientation: Optional[str] = "0"  # 0, 90, 180, 270 degrees
    template_id: Optional[str] = None
    sync_group: Optional[str] = None
    cascade_offset: int = 0
    status: Optional[str] = "offline"  # online, offline
    sync_type: Optional[str] = "simple"
    last_active: Optional[datetime] = None
    sync_group_name: Optional[str] = None
    parallax_enabled: Optional[bool] = False
    steam_enabled: Optional[bool] = False
    logo_enabled: Optional[bool] = False
    logo_brand_id: Optional[str] = None
    logo_position: Optional[str] = "top-right"
    logo_size: Optional[str] = "md"
    valentine_hearts_enabled: Optional[bool] = False
    valentine_hearts_intensity: Optional[str] = "medium"  # low, medium, high
    autumn_leaves_enabled: Optional[bool] = False
    autumn_leaves_intensity: Optional[str] = "medium"  # low, medium, high
    halloween_enabled: Optional[bool] = False
    halloween_intensity: Optional[str] = "medium"  # low, medium, high
    sakura_enabled: Optional[bool] = False
    sakura_intensity: Optional[str] = "medium"
    snow_enabled: Optional[bool] = False
    snow_intensity: Optional[str] = "medium"
    custom_text_enabled: Optional[bool] = False
    custom_text_content: Optional[str] = None
    custom_text_position: Optional[str] = "bottom-center"
    custom_text_size: Optional[str] = "md"
    custom_text_color: Optional[str] = "#FFFFFF"
    custom_text_has_background: Optional[bool] = False
    custom_text_bg_color: Optional[str] = "#000000"
    happy_hour_timer_enabled: Optional[bool] = False
    happy_hour_timer_end: Optional[str] = None
    happy_hour_timer_duration: Optional[str] = None
    happy_hour_timer_position: Optional[str] = "top-center"
    organization_id: Optional[str] = "default_sushimaster"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    
    # Extra fields from JOINs & live telemetry
    city: Optional[str] = None
    location_name: Optional[str] = None
    current_content_title: Optional[str] = None
    current_content_type: Optional[str] = None
    client_app: Optional[str] = None
    client_info: Optional[Dict[str, Any]] = None
    remote_command: Optional[Dict[str, Any]] = None
    lg_bridge_info: Optional[Dict[str, Any]] = None
    lg_bridge_command: Optional[Dict[str, Any]] = None
    ws_connected: Optional[bool] = False

class ScreenCreate(BaseModel):
    location_id: str
    name: str
    slug: str
    resolution: Optional[str] = "1920x1080"
    orientation: Optional[str] = "0"
    template_id: Optional[str] = None
    sync_group: Optional[str] = None
    cascade_offset: int = 0
    status: Optional[str] = "offline"
    sync_type: Optional[str] = "simple"
    sync_group_name: Optional[str] = None
    parallax_enabled: Optional[bool] = False
    steam_enabled: Optional[bool] = False
    logo_enabled: Optional[bool] = False
    logo_brand_id: Optional[str] = None
    logo_position: Optional[str] = "top-right"
    logo_size: Optional[str] = "md"
    valentine_hearts_enabled: Optional[bool] = False
    valentine_hearts_intensity: Optional[str] = "medium"
    autumn_leaves_enabled: Optional[bool] = False
    autumn_leaves_intensity: Optional[str] = "medium"
    halloween_enabled: Optional[bool] = False
    halloween_intensity: Optional[str] = "medium"
    sakura_enabled: Optional[bool] = False
    sakura_intensity: Optional[str] = "medium"
    snow_enabled: Optional[bool] = False
    snow_intensity: Optional[str] = "medium"
    custom_text_enabled: Optional[bool] = False
    custom_text_content: Optional[str] = None
    custom_text_position: Optional[str] = "bottom-center"
    custom_text_size: Optional[str] = "md"
    custom_text_color: Optional[str] = "#FFFFFF"
    custom_text_has_background: Optional[bool] = False
    custom_text_bg_color: Optional[str] = "#000000"
    happy_hour_timer_enabled: Optional[bool] = False
    happy_hour_timer_end: Optional[str] = None
    happy_hour_timer_duration: Optional[str] = None
    happy_hour_timer_position: Optional[str] = "top-center"
    organization_id: Optional[str] = None

class ScreenTemplate(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: str
    thumbnail_url: Optional[str] = None
    zones: List[Dict[str, Any]]  # [{id, name, x, y, width, height, type}]
    is_default: bool = False

class Content(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    title: str
    type: str  # image, video, youtube, web
    source_type: str = "file"  # file, url
    file_url: str  # This will hold the URL for both local files and external links
    file_size: Optional[int] = 0
    duration: int = 10  # seconds
    category: str = "other"
    tags: List[str] = []
    thumbnail_url: Optional[str] = None
    autoplay: bool = True
    loop: bool = True
    playlist_urls: List[str] = []
    folder_id: Optional[str] = None
    brand: List[str] = []
    organization_id: Optional[str] = "default_sushimaster"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    created_by_name: Optional[str] = None

class ContentCreate(BaseModel):
    title: str
    type: str
    source_type: Optional[str] = "url"
    file_url: Optional[str] = None
    duration: Optional[int] = 10
    category: Optional[str] = "other"
    tags: Optional[List[str]] = []
    autoplay: Optional[bool] = True
    loop: Optional[bool] = True
    playlist_urls: Optional[List[str]] = []
    folder_id: Optional[str] = None
    brand: Optional[List[str]] = []
    organization_id: Optional[str] = None


class ContentFolder(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: Optional[str] = None
    color: str = "#6366f1"
    icon: str = "folder"
    organization_id: Optional[str] = "default_sushimaster"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: Optional[datetime] = None


class ContentFolderCreate(BaseModel):
    name: str
    description: Optional[str] = None
    color: Optional[str] = "#6366f1"
    icon: Optional[str] = "folder"
    organization_id: Optional[str] = None


class ContentFolderUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None


class MoveToFolder(BaseModel):
    folder_id: Optional[str] = None  # None = move to root

class ContentTitleUpdate(BaseModel):
    title: str

class ContentBrandUpdate(BaseModel):
    brand: List[str]

class Playlist(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: Optional[str] = None
    items: List[Dict[str, Any]] = []  # [{content_id, order, duration_override}]
    autoplay: bool = True
    loop: bool = True
    status: str = "active"  # active, inactive
    brand: List[str] = []
    created_by: Optional[str] = None
    is_scheduled: bool = False
    start_at: Optional[datetime] = None
    end_at: Optional[datetime] = None
    screen_ids: List[str] = []
    color: str = "#4F46E5"
    organization_id: Optional[str] = "default_sushimaster"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class PlaylistCreate(BaseModel):
    name: str
    description: Optional[str] = None
    items: Optional[List[Dict[str, Any]]] = []
    autoplay: Optional[bool] = True
    loop: Optional[bool] = True
    status: Optional[str] = "active"
    brand: Optional[List[str]] = []
    created_by: Optional[str] = None
    is_scheduled: Optional[bool] = False
    start_at: Optional[datetime] = None
    end_at: Optional[datetime] = None
    screen_ids: Optional[List[str]] = []
    color: Optional[str] = "#4F46E5"
    organization_id: Optional[str] = None
    model_config = ConfigDict(extra="ignore")

class Product(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: Optional[str] = None
    price: float
    currency: str = "RON"
    category: str  # sushi, rolls, sashimi, tempura, etc
    image_url: Optional[str] = None
    available: bool = True
    featured: bool = False
    order_index: int = 0
    location_id: str
    iiko_id: Optional[str] = None
    organization_id: Optional[str] = "default_sushimaster"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class ProductCreate(BaseModel):
    name: str
    description: Optional[str] = None
    price: float
    currency: Optional[str] = "RON"
    category: str
    image_url: Optional[str] = None
    available: Optional[bool] = True
    featured: Optional[bool] = False
    order_index: Optional[int] = 0
    location_id: str
    iiko_id: Optional[str] = None
    organization_id: Optional[str] = None

class MenuTemplate(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    layout_type: str  # grid, list, carousel, fullscreen_promo
    products_per_page: int = 6
    page_duration: int = 10
    show_images: bool = True
    show_descriptions: bool = True
    background_color: Optional[str] = None
    text_color: Optional[str] = None
    accent_color: Optional[str] = None

class DigitalMenu(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    template_id: Optional[str] = None
    selected_products: List[str] = []  # Product IDs
    selected_categories: List[str] = []  # Category names
    promo_products: List[Dict[str, Any]] = []  # [{product_id, promo_price, promo_text}]
    show_promo_slides: bool = False
    promo_slide_duration: int = 8
    products_per_page: int = 6
    page_duration: int = 10
    auto_rotate: bool = True
    background_image_url: Optional[str] = None
    status: str = "active"  # active, draft
    organization_id: Optional[str] = "default_sushimaster"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class DigitalMenuCreate(BaseModel):
    name: str
    template_id: Optional[str] = None
    selected_products: Optional[List[str]] = []
    selected_categories: Optional[List[str]] = []
    promo_products: Optional[List[Dict[str, Any]]] = []
    show_promo_slides: Optional[bool] = False
    promo_slide_duration: Optional[int] = 8
    products_per_page: Optional[int] = 6
    page_duration: Optional[int] = 10
    auto_rotate: Optional[bool] = True
    background_image_url: Optional[str] = None
    status: Optional[str] = "active"
    organization_id: Optional[str] = None

class ScreenZoneContent(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    screen_id: str
    zone_id: str
    content_type: str  # digital_menu, playlist, single_content, weather, custom
    digital_menu_id: Optional[str] = None
    playlist_id: Optional[str] = None
    content_id: Optional[str] = None
    weather_location: Optional[str] = None
    custom_html: Optional[str] = None

class ScreenZoneContentCreate(BaseModel):
    screen_id: str
    zone_id: str
    content_type: str
    digital_menu_id: Optional[str] = None
    playlist_id: Optional[str] = None
    content_id: Optional[str] = None
    weather_location: Optional[str] = None
    custom_html: Optional[str] = None

class ScreenSync(BaseModel):
    screen_ids: List[str]
    sync_type: str  # simple, cascade, matrix
    master_screen_id: Optional[str] = None
    content_id: Optional[str] = None  # Direct content selection
    group_name: Optional[str] = None  # Sync group name
    grid_cols: Optional[int] = None
    grid_rows: Optional[int] = None
    fit_mode: Optional[str] = 'cover'  # cover, contain

class ScreenSyncUpdate(BaseModel):
    group_name: Optional[str] = None
    content_id: Optional[str] = None
    screen_ids: Optional[List[str]] = None
    sync_type: Optional[str] = None
    grid_cols: Optional[int] = None
    grid_rows: Optional[int] = None
    fit_mode: Optional[str] = None

# ============ AUTH HELPERS ============
def verify_password(plain_password, hashed_password):
    return bcrypt.checkpw(
        plain_password.encode("utf-8"),
        hashed_password.encode("utf-8") if isinstance(hashed_password, str) else hashed_password,
    )

def get_password_hash(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

def create_access_token(data: dict):
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)) -> User:
    token = credentials.credentials
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            raise HTTPException(status_code=401, detail="Invalid authentication credentials")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid authentication credentials")
    
    user_doc = await user_get_by_email(email)
    if user_doc is None:
        raise HTTPException(status_code=401, detail="User not found")
    if isinstance(user_doc.get("created_at"), str):
        user_doc["created_at"] = datetime.fromisoformat(user_doc["created_at"])
    return User(**user_doc)

def resolve_subdomain_from_request(request: Optional[Request]) -> Optional[str]:
    """Extract tenant subdomain from request headers (custom header, Origin, or Referer)"""
    if not request:
        return None
    # 1. Custom tenant header from frontend
    sub_header = request.headers.get("X-Tenant-Subdomain")
    if sub_header:
        clean = re.sub(r'[^a-z0-9]', '', sub_header.lower())
        if clean and clean not in ("www", "api", "smr", "default"):
            return clean

    # 2. Check Origin or Referer header
    for h in ("origin", "referer"):
        val = request.headers.get(h)
        if val:
            try:
                host = (urlparse(val).hostname or "").lower()
                parts = host.split(".")
                # Check [subdomain].smr.onl
                if len(parts) >= 3 and parts[-2] == "smr" and parts[-1] == "onl":
                    sub = parts[0]
                    if sub not in ("www", "api"):
                        return sub
                # Check [subdomain].localhost
                if len(parts) >= 2 and parts[-1] == "localhost":
                    sub = parts[0]
                    if sub not in ("www", "api"):
                        return sub
            except Exception:
                pass
    return None

def _norm_org_token(val: Optional[str]) -> str:
    return re.sub(r'[^a-z0-9]', '', (val or "").lower())


def _subdomain_to_org_id(sub: str) -> str:
    clean = _norm_org_token(sub)
    if clean in ("sh", "sushihan"):
        return "sh"
    if clean in ("default", "sushimaster", "sm"):
        return "default_sushimaster"
    return clean


def _org_ids_match(org_a: Optional[str], org_b: Optional[str], allow_norm: bool = False) -> bool:
    a = org_a or "default_sushimaster"
    b = org_b or "default_sushimaster"
    if a == b:
        return True
    if allow_norm:
        return _norm_org_token(a) == _norm_org_token(b)
    return False


def get_user_org_id(current_user: User, request: Optional[Request] = None, org_id: Optional[str] = None) -> Optional[str]:
    """Resolve target organization for multi-tenant querying (fail-closed for non-super-admins)."""
    # 1. CRITICAL SECURITY: Non-super-admin is UNCONDITIONALLY locked to their own JWT/DB organization.
    # Never trust X-Tenant-Subdomain, Origin, Referer, X-Organization-Id, or query org_id from non-super-admins.
    if not current_user.is_super_admin:
        return getattr(current_user, "organization_id", None) or "default_sushimaster"

    # 2. Super-admin on a dedicated tenant subdomain is scoped to that tenant portal
    sub = resolve_subdomain_from_request(request)
    if sub:
        return _subdomain_to_org_id(sub)

    # 3. Super-admin on central platform domain
    header_org = request.headers.get("X-Organization-Id") if request else None
    chosen = org_id or header_org
    if not chosen or chosen == "all":
        return None
    return chosen


def get_user_create_org_id(current_user: User, request: Optional[Request] = None, item_org_id: Optional[str] = None) -> str:
    """Resolve target organization when creating resources (fail-closed for non-super-admins)."""
    if not current_user.is_super_admin:
        return getattr(current_user, "organization_id", None) or "default_sushimaster"

    sub = resolve_subdomain_from_request(request)
    if sub:
        return _subdomain_to_org_id(sub)

    header_org = request.headers.get("X-Organization-Id") if request else None
    chosen = item_org_id or header_org
    if chosen and chosen != "all":
        return chosen
    return getattr(current_user, "organization_id", None) or "default_sushimaster"


def _verify_org_access(
    resource: Optional[Dict[str, Any]],
    current_user: User,
    request: Optional[Request] = None,
    label: str = "resursă",
) -> str:
    """Enforce strict multi-tenant boundary on single-resource read/write/delete operations."""
    res_org = (resource.get("organization_id") if resource else None) or "default_sushimaster"
    if not current_user.is_super_admin:
        user_org = getattr(current_user, "organization_id", None) or "default_sushimaster"
        if not _org_ids_match(res_org, user_org):
            raise HTTPException(status_code=403, detail=f"Acces interzis la {label} altei organizații")
        return user_org

    sub = resolve_subdomain_from_request(request)
    if sub:
        sub_org = _subdomain_to_org_id(sub)
        if not _org_ids_match(res_org, sub_org, allow_norm=True):
            raise HTTPException(status_code=403, detail=f"Acces interzis la {label} altei organizații din acest portal")

    header_org = request.headers.get("X-Organization-Id") if request else None
    if header_org and header_org != "all" and not _org_ids_match(res_org, header_org):
        raise HTTPException(status_code=403, detail=f"Acces interzis la {label} altei organizații")
    return res_org


async def _ensure_ref_same_org(getter_fn, ref_id: Optional[str], target_org: str, label: str, allow_missing: bool = False) -> Optional[Dict[str, Any]]:
    """Verify a referenced foreign entity exists inside the target organization."""
    if not ref_id:
        return None
    ref = await getter_fn(ref_id)
    if not ref:
        if allow_missing:
            return None
        raise HTTPException(status_code=404, detail=f"{label} negăsit")
    ref_org = ref.get("organization_id") or "default_sushimaster"
    if not _org_ids_match(ref_org, target_org, allow_norm=True):
        raise HTTPException(status_code=403, detail=f"Acces interzis: {label} aparține altei organizații")
    return ref


def _validate_external_url(url: Optional[str]) -> str:
    """Allow only strict http:// or https:// URLs for external Back-Office content."""
    clean = (url or "").strip()
    if not clean:
        raise HTTPException(status_code=400, detail="URL-ul extern este obligatoriu")
    parsed = urlparse(clean)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise HTTPException(status_code=400, detail="URL extern invalid. Sunt permise doar linkuri http:// sau https://")
    return clean

# ============ AUTH ROUTES ============

@api_router.post("/auth/register", response_model=Token)
async def register(user_data: UserCreate):
    existing_user = await user_get_by_email(user_data.email)
    if existing_user:
        raise HTTPException(status_code=400, detail="Email deja înregistrat")
    n = await users_count()
    is_first_user = n == 0
    if not is_first_user:
        if not user_data.invitation_code:
            raise HTTPException(status_code=403, detail="Înregistrarea necesită un cod de invitație valid")
        invitation = await invitation_get_by_code(user_data.invitation_code)
        if not invitation:
            raise HTTPException(status_code=403, detail="Cod de invitație invalid sau expirat")
        expires_at = invitation.get("expires_at")
        if isinstance(expires_at, str):
            expires_at = datetime.fromisoformat(expires_at)
        if datetime.now(timezone.utc) > expires_at:
            raise HTTPException(status_code=403, detail="Cod de invitație expirat")
        if invitation.get("uses", 0) >= invitation.get("max_uses", 1):
            raise HTTPException(status_code=403, detail="Codul de invitație a atins limita maximă de utilizări")
        
        # User inherits role, location, and organization from invitation
        invite_role = invitation.get("role", "admin")
        invite_location = invitation.get("location_id")
        invite_org = invitation.get("organization_id") or "default_sushimaster"
        await invitation_increment_uses(user_data.invitation_code)
    else:
        # First user is super admin
        invite_role = "admin"
        invite_location = None
        invite_org = "default_sushimaster"

    user = User(
        email=user_data.email,
        full_name=user_data.full_name,
        hashed_password=get_password_hash(user_data.password),
        is_super_admin=is_first_user,
        role=invite_role,
        location_id=invite_location,
        organization_id=invite_org
    )
    
    user_dict = user.model_dump()
    await user_insert(user_dict)
    
    # Log registration
    await log_activity(user.id, user.full_name, "register", "user", user.id, "INFO", {"email": user.email, "role": user.role})
    
    # Send notification email to invitation creator (non-blocking)
    if not is_first_user and invitation:
        try:
            creator_id = invitation.get("created_by")
            if creator_id:
                from db import user_get_email_by_id
                creator_email = await user_get_email_by_id(creator_id)
                if creator_email:
                    # Fire and forget - don't block registration
                    asyncio.create_task(
                        send_registration_notification(
                            creator_email,
                            user.full_name,
                            user.email,
                            user_data.invitation_code
                        )
                    )
        except Exception as e:
            # Log but don't fail registration
            print(f"⚠️ Could not send registration notification: {e}")
    
    access_token = create_access_token(data={"sub": user.email})
    return Token(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse(
            id=user.id, 
            email=user.email, 
            full_name=user.full_name, 
            is_super_admin=user.is_super_admin,
            role=user.role,
            location_id=user.location_id,
            organization_id=getattr(user, "organization_id", "default_sushimaster")
        ),
    )

async def _resolve_org_from_subdomain(sub: Optional[str]) -> Optional[Dict[str, Any]]:
    if not sub:
        return None
    clean = _norm_org_token(sub)
    if clean in ("sh", "sushihan"):
        return await organization_get("sh") or {"id": "sh", "name": "Sushi Han"}
    if clean in ("default", "sushimaster", "sm"):
        return await organization_get("default_sushimaster") or {"id": "default_sushimaster", "name": "Sushi Master"}
    orgs = await organizations_list()
    for o in orgs:
        if _norm_org_token(o.get("id")) == clean or _norm_org_token(o.get("name")) == clean:
            return o
    for o in orgs:
        if o.get("id") == "default_sushimaster":
            continue
        o_id = _norm_org_token(o.get("id"))
        o_name = _norm_org_token(o.get("name"))
        if clean in o_name or clean in o_id:
            return o
    return None


@api_router.post("/auth/login", response_model=Token)
async def login(credentials: UserLogin, request: Request):
    import time
    start = time.time()
    
    user_doc = await user_get_by_email(credentials.email)
    if not user_doc:
        raise HTTPException(status_code=401, detail="Email sau parolă incorectă")
    
    db_time = time.time() - start
    
    if user_doc.get("status") == "suspended":
        raise HTTPException(status_code=403, detail="Contul tau este suspendat. Contacteaza administratorul.")

    if isinstance(user_doc.get("created_at"), str):
        user_doc["created_at"] = datetime.fromisoformat(user_doc["created_at"])
    user = User(**user_doc)
    
    verify_start = time.time()
    if not verify_password(credentials.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Email sau parolă incorectă")
    verify_time = time.time() - verify_start

    user_org_id = getattr(user, "organization_id", "default_sushimaster") or "default_sushimaster"
    sub = resolve_subdomain_from_request(request)
    if sub and not user.is_super_admin:
        portal_org = await _resolve_org_from_subdomain(sub)
        if portal_org and not _org_ids_match(user_org_id, portal_org.get("id")):
            raise HTTPException(status_code=403, detail="Acest cont nu aparține portalului acestui client.")
    
    # Update last_login
    try:
        # Explicitly cast to str to avoid any Pydantic EmailStr issues
        await user_update_last_login(str(user.email))
    except Exception as e:
        print(f"ERROR updating last_login for {user.email}: {e}")
    
    access_token = create_access_token(data={"sub": user.email})
    
    total_time = time.time() - start
    # Log successful login
    await log_activity(user.id, user.full_name, "login", "user", user.id, "INFO", {"email": user.email})
    
    user_org_id = getattr(user, "organization_id", "default_sushimaster") or "default_sushimaster"
    user_org = await organization_get(user_org_id)
    org_name = user_org.get("name") if user_org else "Sushi Master"
    
    return Token(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse(
            id=user.id, 
            email=user.email, 
            full_name=user.full_name, 
            is_super_admin=user.is_super_admin,
            role=user.role,
            location_id=user.location_id,
            status=user.status,
            avatar_url=user.avatar_url,
            organization_id=user_org_id,
            organization_name=org_name,
            last_login=datetime.now(timezone.utc)
        ),
    )

@api_router.get("/auth/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)):
    user_org_id = getattr(current_user, "organization_id", "default_sushimaster") or "default_sushimaster"
    user_org = await organization_get(user_org_id)
    org_name = user_org.get("name") if user_org else "Sushi Master"
    return UserResponse(
        id=current_user.id, 
        email=current_user.email, 
        full_name=current_user.full_name, 
        is_super_admin=current_user.is_super_admin,
        role=current_user.role,
        location_id=current_user.location_id,
        status=current_user.status,
        avatar_url=current_user.avatar_url,
        organization_id=user_org_id,
        organization_name=org_name,
        last_login=current_user.last_login
    )

# ============ ORGANIZATIONS ROUTES ============

@api_router.get("/organizations", response_model=List[OrganizationResponse])
async def list_organizations_endpoint(current_user: User = Depends(get_current_user)):
    if not current_user.is_super_admin:
        org = await organization_get(getattr(current_user, "organization_id", "default_sushimaster"))
        if not org:
            return []
        return [org]
    return await organizations_list()

@api_router.get("/organizations/public/resolve")
async def resolve_public_organization(subdomain: str):
    clean = re.sub(r'[^a-z0-9]', '', (subdomain or "").lower())
    if not clean or clean in ("www", "api", "smr", "default"):
        return {"id": "default_sushimaster", "name": "Sushi Master"}
    
    orgs = await organizations_list()
    # 1. Exact match by ID or name
    for o in orgs:
        o_id = re.sub(r'[^a-z0-9]', '', (o.get("id") or "").lower())
        o_name = re.sub(r'[^a-z0-9]', '', (o.get("name") or "").lower())
        if clean == o_id or clean == o_name:
            return {"id": o["id"], "name": o["name"]}
    # 2. Substring match for non-default tenants
    for o in orgs:
        if o.get("id") == "default_sushimaster":
            continue
        o_id = re.sub(r'[^a-z0-9]', '', (o.get("id") or "").lower())
        o_name = re.sub(r'[^a-z0-9]', '', (o.get("name") or "").lower())
        if clean in o_name or clean in o_id:
            return {"id": o["id"], "name": o["name"]}
    return None

@api_router.post("/organizations", response_model=OrganizationResponse)
async def create_organization_endpoint(data: OrganizationCreate, current_user: User = Depends(get_current_user)):
    if not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Doar super-adminul poate crea organizații")
    raw_id = data.id or re.sub(r'[^a-z0-9_-]', '', data.name.lower().replace(' ', '_'))
    org_id = raw_id.strip() if raw_id else str(uuid.uuid4())[:8]
    existing = await organization_get(org_id)
    if existing:
        raise HTTPException(status_code=400, detail="O organizație cu acest ID există deja")
    new_org = {
        "id": org_id,
        "name": data.name.strip(),
        "created_at": datetime.now(timezone.utc),
        "users_count": 0,
        "screens_count": 0,
        "locations_count": 0
    }
    await organization_create(new_org)
    await log_activity(current_user.id, current_user.full_name, "create", "organization", org_id, "INFO", {"name": data.name})
    return new_org

@api_router.put("/organizations/{org_id}")
async def update_organization_endpoint(org_id: str, data: OrganizationUpdate, current_user: User = Depends(get_current_user)):
    if not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Doar super-adminul poate modifica organizații")
    existing = await organization_get(org_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Organizația nu a fost găsită")
    await organization_update(org_id, data.name.strip())
    await log_activity(current_user.id, current_user.full_name, "update", "organization", org_id, "INFO", {"name": data.name})
    return {"message": "Organizație actualizată cu succes"}

@api_router.delete("/organizations/{org_id}")
async def delete_organization_endpoint(org_id: str, current_user: User = Depends(get_current_user)):
    if not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Doar super-adminul poate șterge organizații")
    if org_id == "default_sushimaster":
        raise HTTPException(status_code=400, detail="Organizația implicită nu poate fi ștearsă")
    existing = await organization_get(org_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Organizația nu a fost găsită")
    screens = await screens_list(org_id=org_id)
    if screens:
        raise HTTPException(status_code=400, detail=f"Organizația are {len(screens)} ecrane active. Ștergeți-le mai întâi.")
    await organization_delete(org_id)
    await log_activity(current_user.id, current_user.full_name, "delete", "organization", org_id, "WARNING", {"name": existing["name"]})
    return {"message": "Organizație ștearsă cu succes"}

# ============ INVITATION ROUTES ============

async def get_super_admin(current_user: User = Depends(get_current_user)) -> User:
    """Dependency that requires super admin access"""
    if not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Acces permis doar pentru Super Admin")
    return current_user

async def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Dependency that requires admin role"""
    if current_user.role != "admin" and not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Acces permis doar pentru Admin")
    return current_user

@api_router.post("/invitations")
async def create_invitation(invitation_data: InvitationCreate, request: Request, current_user: User = Depends(get_super_admin)):
    target_org = get_user_create_org_id(current_user, request, invitation_data.organization_id)
    invitation = InvitationLink(
        created_by=current_user.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=invitation_data.expires_in_days),
        max_uses=invitation_data.max_uses,
        role=invitation_data.role,
        location_id=invitation_data.location_id,
        organization_id=target_org,
    )
    inv_dict = invitation.model_dump()
    await invitation_insert(inv_dict)
    return {
        "id": invitation.id,
        "code": invitation.code,
        "expires_at": invitation.expires_at.isoformat(),
        "max_uses": invitation.max_uses,
        "uses": invitation.uses,
        "is_active": invitation.is_active,
        "organization_id": invitation.organization_id,
    }

@api_router.get("/invitations")
async def get_invitations(request: Request, current_user: User = Depends(get_super_admin)):
    org_id = get_user_org_id(current_user, request)
    return await invitations_list(org_id=org_id)

@api_router.delete("/invitations/{invitation_id}")
async def delete_invitation(invitation_id: str, current_user: User = Depends(get_super_admin)):
    ok = await invitation_deactivate(invitation_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Invitație negăsită")
    return {"message": "Invitație dezactivată"}

@api_router.get("/users")
async def get_users(request: Request, current_user: User = Depends(require_admin)):
    org_id = get_user_org_id(current_user, request)
    return await users_list(exclude_password=True, org_id=org_id)

@api_router.post("/users", response_model=UserResponse)
async def create_user_endpoint(data: AdminUserCreate, request: Request, current_user: User = Depends(require_admin)):
    existing = await user_get_by_email(data.email)
    if existing:
        raise HTTPException(status_code=400, detail="Email deja existent")
    target_org = get_user_create_org_id(current_user, request, data.organization_id)
    user = User(
        email=data.email,
        full_name=data.full_name,
        hashed_password=get_password_hash(data.password),
        is_super_admin=False,
        role=data.role,
        location_id=data.location_id,
        organization_id=target_org
    )
    user_dict = user.model_dump()
    await user_insert(user_dict)
    await log_activity(current_user.id, current_user.full_name, "create", "user", user.id, "INFO", {"email": user.email, "org_id": target_org})
    org = await organization_get(target_org)
    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        is_super_admin=user.is_super_admin,
        location_id=user.location_id,
        organization_id=user.organization_id,
        organization_name=org["name"] if org else target_org,
        created_at=user.created_at
    )

@api_router.delete("/users/{user_id}")
async def delete_user_endpoint(user_id: str, current_user: User = Depends(require_admin)):
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Nu te poți șterge pe tine însuți")
    target_user = await user_get_by_id(user_id)
    if not target_user:
        raise HTTPException(status_code=404, detail="Utilizator negăsit")
    if not current_user.is_super_admin and target_user.get("organization_id") != current_user.organization_id:
        raise HTTPException(status_code=403, detail="Acces interzis la utilizatorul altei organizații")
    ok = await user_delete(user_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Utilizator negăsit")
    await log_activity(current_user.id, current_user.full_name, "delete", "user", user_id, "WARNING", {"target_user_id": user_id})
    return {"message": "Utilizator șters"}

@api_router.patch("/users/{user_id}/status")
async def update_user_status_endpoint(user_id: str, data: UserStatusUpdate, current_user: User = Depends(require_admin)):
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Nu poți schimba propriul status")
    target_user = await user_get_by_id(user_id)
    if not target_user:
        raise HTTPException(status_code=404, detail="Utilizator negăsit")
    if not current_user.is_super_admin and target_user.get("organization_id") != current_user.organization_id:
        raise HTTPException(status_code=403, detail="Acces interzis la utilizatorul altei organizații")
    await user_update_status(user_id, data.status)
    await log_activity(current_user.id, current_user.full_name, "update_status", "user", user_id, "INFO", {"new_status": data.status})
    return {"message": f"Status actualizat la {data.status}"}

@api_router.post("/users/{user_id}/reset-password")
async def reset_user_password_endpoint(user_id: str, data: UserResetPassword, current_user: User = Depends(require_admin)):
    target_user = await user_get_by_id(user_id)
    if not target_user:
        raise HTTPException(status_code=404, detail="Utilizator negăsit")
    if not current_user.is_super_admin and target_user.get("organization_id") != current_user.organization_id:
        raise HTTPException(status_code=403, detail="Acces interzis la utilizatorul altei organizații")
    hashed = get_password_hash(data.new_password)
    await user_update_password_by_id(user_id, hashed)
    await log_activity(current_user.id, current_user.full_name, "reset_password", "user", user_id, "WARNING", {"target_user_id": user_id})
    return {"message": "Parolă resetată cu succes"}

@api_router.patch("/users/{user_id}")
async def update_user_endpoint(user_id: str, data: UserUpdate, current_user: User = Depends(require_admin)):
    target_user = await user_get_by_id(user_id)
    if not target_user:
        raise HTTPException(status_code=404, detail="Utilizator negăsit")
    if not current_user.is_super_admin and target_user.get("organization_id") != current_user.organization_id:
        raise HTTPException(status_code=403, detail="Acces interzis la utilizatorul altei organizații")
    update_data = data.model_dump(exclude_unset=True)
    if not update_data:
        raise HTTPException(status_code=400, detail="Nu există date de actualizat")
    
    # Only super admin can change organization_id
    if not current_user.is_super_admin:
        update_data.pop("organization_id", None)
        update_data.pop("is_super_admin", None)
    
    await user_update(user_id, update_data)
    await log_activity(current_user.id, current_user.full_name, "update", "user", user_id, "INFO", update_data)
    return {"message": "Utilizator actualizat cu succes"}

@api_router.post("/users/{user_id}/avatar")
async def upload_user_avatar(
    user_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user)
):
    """Upload avatar photo for a user"""
    # Allow users to update their own avatar, or super admins to update any
    if current_user.id != user_id and not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Nu ai permisiunea de a modifica acest utilizator")
    
    # Validate image type
    allowed_types = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp']
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail=f"Tip fișier invalid: {file.content_type}")
    
    file_bytes = await file.read()
    # Generate unique filename with org_id prefix
    file_ext = Path(file.filename).suffix.lower() if file.filename else '.png'
    org_id = getattr(current_user, "organization_id", "default_sushimaster")
    unique_filename = f"{org_id}/avatars/{user_id}{file_ext}"
    
    avatar_url = await upload_to_supabase(file_bytes, unique_filename, file.content_type)
    await user_update(user_id, {"avatar_url": avatar_url})
    
    return {"avatar_url": avatar_url}

@api_router.get("/invitations/validate/{code}")
async def validate_invitation(code: str):
    invitation = await invitation_get_by_code(code)
    if not invitation:
        raise HTTPException(status_code=404, detail="Cod de invitație invalid")
    expires_at = invitation.get("expires_at")
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if datetime.now(timezone.utc) > expires_at:
        raise HTTPException(status_code=403, detail="Cod de invitație expirat")
    if invitation.get("uses", 0) >= invitation.get("max_uses", 1):
        raise HTTPException(status_code=403, detail="Codul de invitație a atins limita maximă")
    return {"valid": True, "expires_at": invitation["expires_at"]}

@api_router.get("/auth/check-registration-open")
async def check_registration_open():
    return {"open": (await users_count()) == 0}



# ============ LOCATIONS ROUTES ============

@api_router.get("/locations", response_model=List[Location])
async def get_locations(request: Request, current_user: User = Depends(get_current_user)):
    org_id = get_user_org_id(current_user, request)
    all_locations = await locations_list(org_id=org_id)
    if current_user.role == "manager" and current_user.location_id:
        return [l for l in all_locations if l["id"] == current_user.location_id]
    return all_locations

@api_router.post("/locations", response_model=Location)
async def create_location(location_data: LocationCreate, request: Request, current_user: User = Depends(require_admin)):
    loc_dict = location_data.model_dump()
    loc_dict["organization_id"] = get_user_create_org_id(current_user, request, loc_dict.get("organization_id"))
    location = Location(**loc_dict)
    await location_insert(location.model_dump())
    await log_activity(current_user.id, current_user.full_name, "create", "location", location.id, "INFO", {"name": location.name})
    return location

@api_router.post("/locations/sync-iiko")
async def sync_locations_with_iiko(request: Request, current_user: User = Depends(require_admin)):
    import httpx
    target_org = get_user_create_org_id(current_user, request)
    if folder_id:
        await _ensure_ref_same_org(folder_get_by_id, folder_id, target_org, "Folderul")
    
    async def fetch_orgs(api_key):
        async with httpx.AsyncClient() as client:
            token_resp = await client.post("https://api-eu.syrve.live/api/1/access_token", json={"apiLogin": api_key})
            if token_resp.status_code != 200: return []
            token = token_resp.json().get("token")
            orgs_resp = await client.post(
                "https://api-eu.syrve.live/api/1/organizations",
                headers={"Authorization": f"Bearer {token}"},
                json={"returnAdditionalInfo": True}
            )
            return orgs_resp.json().get("organizations", []) if orgs_resp.status_code == 200 else []

    orgs1 = await fetch_orgs("a1fe30cdeb934aa0af01b6a35244b7f0") # Sushi / Asian
    orgs2 = await fetch_orgs("124d0880f4b44717b69ee21d45fc2656") # Smash
    
    all_orgs = orgs1 + orgs2
    existing_locations = await locations_list(org_id=target_org)
    existing_org_ids = {loc.get("iiko_organization_id") for loc in existing_locations if loc.get("iiko_organization_id")}
    
    added = 0
    for org in all_orgs:
        org_id = org.get("id")
        if org_id not in existing_org_ids:
            import uuid
            new_loc = {
                "id": str(uuid.uuid4()),
                "name": org.get("name"),
                "address": org.get("restaurantAddress", ""),
                "city": "Unknown",
                "status": "active",
                "security_code": "",
                "iiko_organization_id": org_id,
                "timezone": "Europe/Bucharest",
                "organization_id": target_org,
                "created_at": datetime.now(timezone.utc)
            }
            await location_insert(new_loc)
            existing_org_ids.add(org_id)
            added += 1
            
    return {"message": f"{added} locații noi adăugate!", "added": added}

@api_router.get("/locations/{location_id}", response_model=Location)
async def get_location(location_id: str, request: Request, current_user: User = Depends(get_current_user)):
    location = await location_get(location_id)
    if not location:
        raise HTTPException(status_code=404, detail="Location not found")
    _verify_org_access(location, current_user, request, "locația")
    if current_user.role == "manager" and current_user.location_id and location["id"] != current_user.location_id:
        raise HTTPException(status_code=403, detail="Acces permis doar la locația proprie")
    return location

@api_router.put("/locations/{location_id}", response_model=Location)
async def update_location(location_id: str, location_data: LocationCreate, request: Request, current_user: User = Depends(require_admin)):
    existing = await location_get(location_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Location not found")
    _verify_org_access(existing, current_user, request, "locația")
    update_data = location_data.model_dump()
    update_data["organization_id"] = existing.get("organization_id") or getattr(current_user, "organization_id", "default_sushimaster")
    await location_update(location_id, update_data)
    updated = await location_get(location_id)
    await log_activity(current_user.id, current_user.full_name, "update", "location", location_id, "INFO", update_data, organization_id=update_data["organization_id"])
    return updated

@api_router.delete("/locations/{location_id}")
async def delete_location(location_id: str, request: Request, current_user: User = Depends(require_admin)):
    existing = await location_get(location_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Location not found")
    res_org = _verify_org_access(existing, current_user, request, "locația")
    ok = await location_delete(location_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Location not found")
    await log_activity(current_user.id, current_user.full_name, "delete", "location", location_id, "WARNING", {}, organization_id=res_org)
    return {"message": "Location deleted"}

# ============ SCREENS ROUTES ============

@api_router.get("/screens", response_model=List[Screen])
async def get_screens(request: Request, current_user: User = Depends(get_current_user)):
    org_id = get_user_org_id(current_user, request)
    all_screens = await screens_list(org_id=org_id)
    if current_user.role == "manager" and current_user.location_id:
        all_screens = [s for s in all_screens if s["location_id"] == current_user.location_id]
    for s in all_screens:
        s["ws_connected"] = bool(ACTIVE_SCREEN_SOCKETS.get(s.get("id")))
    return all_screens

@api_router.post("/screens", response_model=Screen)
async def create_screen(screen_data: ScreenCreate, request: Request, current_user: User = Depends(require_admin)):
    if await screen_exists_by_slug(screen_data.slug):
        raise HTTPException(status_code=400, detail="Slug already exists")
    screen_dict = screen_data.model_dump()
    target_org = get_user_create_org_id(current_user, request, screen_dict.get("organization_id"))
    if screen_dict.get("location_id"):
        await _ensure_ref_same_org(location_get, screen_dict["location_id"], target_org, "Locația")
    screen_dict["organization_id"] = target_org
    screen = Screen(**screen_dict)
    insert_dict = screen.model_dump()
    # Ensure brand field exists for db insert (legacy column)
    if "brand" not in insert_dict:
        insert_dict["brand"] = None
    await screen_insert(insert_dict)
    await log_activity(current_user.id, current_user.full_name, "create", "screen", screen.id, "INFO", {"name": screen.name, "location_id": screen.location_id}, organization_id=target_org)
    return screen

# MUST be BEFORE /screens/{screen_id} to avoid route conflict
@api_router.get("/screens/thumbnails")
async def get_screens_thumbnails(request: Request, current_user: User = Depends(get_current_user)):
    """Return thumbnail URLs for ALL screens in a single lightweight batch request."""
    org_id = get_user_org_id(current_user, request)
    all_screens = await screens_list(org_id=org_id)
    if current_user.role == "manager" and current_user.location_id:
        all_screens = [s for s in all_screens if s.get("location_id") == current_user.location_id]
    if not all_screens:
        return {}

    screen_ids = [s["id"] for s in all_screens if s.get("id")]
    zones_by_screen = await screen_zones_for_screens(screen_ids)

    playlist_ids = set()
    content_ids = set()
    for zones in zones_by_screen.values():
        for zc in zones:
            if zc.get("content_type") == "playlist" and zc.get("playlist_id"):
                playlist_ids.add(zc["playlist_id"])
            elif zc.get("content_type") == "single_content" and zc.get("content_id"):
                content_ids.add(zc["content_id"])

    playlists_map = await playlists_get_many(list(playlist_ids)) if playlist_ids else {}
    for pl in playlists_map.values():
        if pl and pl.get("items"):
            first_item = pl["items"][0]
            if first_item.get("content_id"):
                content_ids.add(first_item["content_id"])

    content_map = await content_get_many(list(content_ids)) if content_ids else {}

    result = {}
    for screen in all_screens:
        slug = screen.get("slug")
        if not slug:
            continue
        thumb_info = None
        try:
            zones = zones_by_screen.get(screen["id"], [])
            for zc in zones:
                if zc.get("content_type") == "playlist" and zc.get("playlist_id"):
                    playlist = playlists_map.get(zc["playlist_id"])
                    if playlist and playlist.get("items"):
                        first_item = playlist["items"][0]
                        content = content_map.get(first_item.get("content_id"))
                        if content:
                            thumb_url = content.get("thumbnail_url")
                            thumb_info = {
                                "url": thumb_url or content.get("file_url"),
                                "type": "image" if thumb_url else content.get("type", "image")
                            }
                            break
                elif zc.get("content_type") == "single_content" and zc.get("content_id"):
                    content = content_map.get(zc["content_id"])
                    if content:
                        thumb_url = content.get("thumbnail_url")
                        thumb_info = {
                            "url": thumb_url or content.get("file_url"),
                            "type": "image" if thumb_url else content.get("type", "image")
                        }
                        break
        except Exception:
            pass
        result[slug] = thumb_info
    return result

@api_router.get("/screens/{screen_id}", response_model=Screen)
async def get_screen(screen_id: str, request: Request, current_user: User = Depends(get_current_user)):
    screen = await screen_get(screen_id)
    if not screen:
        raise HTTPException(status_code=404, detail="Screen not found")
    _verify_org_access(screen, current_user, request, "ecranul")
    if current_user.role == "manager" and current_user.location_id and screen.get("location_id") != current_user.location_id:
        raise HTTPException(status_code=403, detail="Acces permis doar la ecranele locației proprii")
    screen["ws_connected"] = bool(ACTIVE_SCREEN_SOCKETS.get(screen.get("id")))
    return screen

@api_router.put("/screens/{screen_id}", response_model=Screen)
async def update_screen(screen_id: str, screen_data: ScreenCreate, request: Request, current_user: User = Depends(require_admin)):
    existing = await screen_get(screen_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Screen not found")
    res_org = _verify_org_access(existing, current_user, request, "ecranul")
    data_dict = screen_data.model_dump()
    if data_dict.get("location_id"):
        await _ensure_ref_same_org(location_get, data_dict["location_id"], existing.get("organization_id") or res_org, "Locația")
    data_dict["organization_id"] = existing.get("organization_id") or res_org
    await screen_update(screen_id, data_dict)
    updated = await screen_get(screen_id)
    await log_activity(current_user.id, current_user.full_name, "update", "screen", screen_id, "INFO", data_dict, organization_id=data_dict["organization_id"])
    return updated

@api_router.delete("/screens/{screen_id}")
async def delete_screen(screen_id: str, request: Request, current_user: User = Depends(require_admin)):
    existing = await screen_get(screen_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Screen not found")
    res_org = _verify_org_access(existing, current_user, request, "ecranul")
    ok = await screen_delete(screen_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Screen not found")
    await log_activity(current_user.id, current_user.full_name, "delete", "screen", screen_id, "WARNING", {}, organization_id=res_org)
    return {"message": "Screen deleted"}

# Active WebSocket connections per screen_id for instant TV remote control
ACTIVE_SCREEN_SOCKETS: Dict[str, List[WebSocket]] = {}

_ALLOWED_REMOTE_ACTIONS = {
    "next", "prev", "pause", "resume", "reload", "keepalive",
    "jump_slide", "play_content", "play_playlist", "clear_override"
}

_BRASOV_KEEPALIVE_SLUGS = ("smbv1", "smbv2", "smbv3")


def _get_bucharest_now(utc_now: Optional[datetime] = None) -> datetime:
    """Return local Europe/Bucharest datetime with stdlib fallback if zoneinfo tzdata is absent."""
    utc_dt = utc_now or datetime.now(timezone.utc)
    try:
        from zoneinfo import ZoneInfo
        return utc_dt.astimezone(ZoneInfo("Europe/Bucharest"))
    except Exception:
        # EU DST: last Sunday of March 01:00 UTC .. last Sunday of October 01:00 UTC
        y = utc_dt.year
        mar31 = datetime(y, 3, 31, 1, 0, tzinfo=timezone.utc)
        dst_start = mar31 - timedelta(days=(mar31.weekday() + 1) % 7)
        oct31 = datetime(y, 10, 31, 1, 0, tzinfo=timezone.utc)
        dst_end = oct31 - timedelta(days=(oct31.weekday() + 1) % 7)
        offset_hours = 3 if dst_start <= utc_dt < dst_end else 2
        return utc_dt.astimezone(timezone(timedelta(hours=offset_hours)))


async def _send_brasov_keepalive_once(now_utc: datetime, now_ro: datetime) -> int:
    """Push silent 'keepalive' command to active Brașov screens without disrupting display."""
    sent = 0
    for slug in _BRASOV_KEEPALIVE_SLUGS:
        try:
            scr = await screen_get_by_slug(slug)
            if not scr:
                continue
            sid = scr["id"]
            la = scr.get("last_active")
            if isinstance(la, datetime) and la.tzinfo is None:
                la = la.replace(tzinfo=timezone.utc)
            has_ws = bool(ACTIVE_SCREEN_SOCKETS.get(sid))
            age_sec = (now_utc - la).total_seconds() if isinstance(la, datetime) else 999999
            if not has_ws and age_sec > 180:
                continue

            command = {
                "cmd_id": str(uuid.uuid4())[:12],
                "action": "keepalive",
                "payload": {"schedule": "hourly_10_22", "hour_ro": now_ro.strftime("%H:%M")},
                "issued_at": now_utc.isoformat(),
                "issued_by": "Auto Keepalive (10-22)",
            }
            ws_delivered = await _push_ws_to_screen(sid, {"type": "command", "command": command})
            if ws_delivered == 0 and not scr.get("remote_command"):
                await screen_set_remote_command(sid, command)
            sent += 1
            logger.info(f"Brașov hourly keepalive -> {slug}: ws_delivered={ws_delivered} hour={now_ro.strftime('%H:%M')}")
        except Exception as exc:
            logger.warning(f"Brașov hourly keepalive error for {slug}: {exc}")
    return sent


async def _brasov_hourly_keepalive_loop():
    """Send silent 15-min keepalive between 10:00 and 22:00 Europe/Bucharest to smbv1-3."""
    last_sent_slot_key = None
    boot_pending = True
    await asyncio.sleep(15)
    while True:
        try:
            now_utc = datetime.now(timezone.utc)
            now_ro = _get_bucharest_now(now_utc)
            slot_idx = now_ro.minute // 15
            slot_key = f"{now_ro:%Y-%m-%d-%H}-{slot_idx}"
            in_window = (10 <= now_ro.hour < 22) or (now_ro.hour == 22 and now_ro.minute <= 3)
            on_slot_mark = (now_ro.minute % 15) <= 2
            if in_window and slot_key != last_sent_slot_key and (boot_pending or on_slot_mark):
                last_sent_slot_key = slot_key
                boot_pending = False
                await _send_brasov_keepalive_once(now_utc, now_ro)
            elif not in_window:
                boot_pending = False
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning(f"Brașov 15-min keepalive loop error: {exc}")
        await asyncio.sleep(30)


def _sanitize_telemetry(body: Dict[str, Any], header_ua: str = "") -> tuple:
    client_app = body.get("client_app")
    if isinstance(client_app, str):
        client_app = client_app.strip()[:60] or None
    else:
        client_app = None

    raw_info = body.get("client_info")
    if not isinstance(raw_info, dict):
        raw_info = {}

    clean_info: Dict[str, Any] = {}
    for key, max_len in [
        ("viewport", 40),
        ("active_playlist", 160),
        ("active_slide_title", 180),
        ("active_slide_url", 500),
        ("current_url", 300),
        ("user_agent", 240),
        ("diag", 200),
        ("render_status", 40),
    ]:
        val = raw_info.get(key)
        if val is not None:
            clean_info[key] = str(val).strip()[:max_len]
    if "user_agent" not in clean_info and header_ua:
        clean_info["user_agent"] = header_ua[:240]
    for int_key in ("active_slide_index", "slides_total"):
        if raw_info.get(int_key) is not None:
            try:
                clean_info[int_key] = int(raw_info[int_key])
            except Exception:
                pass
    for bool_key in ("paused", "msx_mode", "is_override"):
        if bool_key in raw_info:
            clean_info[bool_key] = bool(raw_info[bool_key])
    clean_info["last_telemetry_at"] = datetime.now(timezone.utc).isoformat()
    return client_app, clean_info if raw_info or client_app else None


async def _push_ws_to_screen(screen_id: str, message: Dict[str, Any]) -> int:
    sockets = list(ACTIVE_SCREEN_SOCKETS.get(screen_id) or [])
    if not sockets:
        return 0
    delivered = 0
    dead: List[WebSocket] = []
    for ws in sockets:
        try:
            await ws.send_json(message)
            delivered += 1
        except Exception:
            dead.append(ws)
    if dead:
        remaining = [ws for ws in (ACTIVE_SCREEN_SOCKETS.get(screen_id) or []) if ws not in dead]
        if remaining:
            ACTIVE_SCREEN_SOCKETS[screen_id] = remaining
        else:
            ACTIVE_SCREEN_SOCKETS.pop(screen_id, None)
    return delivered


class RemoteCommandRequest(BaseModel):
    action: str
    content_id: Optional[str] = None
    playlist_id: Optional[str] = None
    index: Optional[int] = None


@api_router.post("/screens/{screen_id}/heartbeat")
async def screen_heartbeat(screen_id: str, request: Request):
    body: Dict[str, Any] = {}
    try:
        raw = await request.body()
        if raw:
            parsed = json.loads(raw.decode("utf-8"))
            if isinstance(parsed, dict):
                body = parsed
    except Exception:
        body = {}

    header_ua = request.headers.get("user-agent", "")
    client_app, clean_info = _sanitize_telemetry(body, header_ua)
    await screen_update_heartbeat(
        screen_id,
        "online",
        datetime.now(timezone.utc),
        client_app=client_app,
        client_info=clean_info,
    )

    ack_cmd_id = body.get("ack_cmd_id")
    if ack_cmd_id:
        await screen_clear_remote_command(screen_id, str(ack_cmd_id))

    scr = await screen_get(screen_id)
    pending_cmd = scr.get("remote_command") if scr else None
    return {"message": "Heartbeat received", "pending_command": pending_cmd}


@api_router.post("/screens/{screen_id}/remote-command")
async def send_screen_remote_command(
    screen_id: str,
    cmd_req: RemoteCommandRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ("admin", "manager") and not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Acces permis doar pentru Admin sau Manager")

    action = (cmd_req.action or "").strip().lower()
    if action not in _ALLOWED_REMOTE_ACTIONS:
        raise HTTPException(status_code=400, detail=f"Acțiune invalidă: {action}")

    screen = await screen_get(screen_id)
    if not screen:
        raise HTTPException(status_code=404, detail="Ecranul nu a fost găsit")

    res_org = _verify_org_access(screen, current_user, request, "ecranul")
    screen_org = screen.get("organization_id") or res_org
    if current_user.role == "manager" and current_user.location_id and screen.get("location_id") != current_user.location_id:
        raise HTTPException(status_code=403, detail="Acces permis doar la ecranele locației proprii")

    payload: Dict[str, Any] = {}
    if action == "jump_slide":
        payload["index"] = max(0, int(cmd_req.index or 0))
    elif action == "play_content":
        if not cmd_req.content_id:
            raise HTTPException(status_code=400, detail="Lipsește content_id")
        c = await content_get(cmd_req.content_id)
        if not c:
            raise HTTPException(status_code=404, detail="Conținutul nu a fost găsit")
        _verify_org_access(c, current_user, request, "conținutul")
        if not current_user.is_super_admin and (c.get("organization_id") or "default_sushimaster") != screen_org:
            raise HTTPException(status_code=403, detail="Conținutul aparține altei organizații")
        if current_user.is_super_admin and (c.get("organization_id") or "default_sushimaster") != screen_org:
            raise HTTPException(status_code=400, detail="Conținutul aparține altei organizații decât ecranul")
        payload = {
            "content_id": c["id"],
            "title": c.get("title") or "Conținut Remote",
            "type": c.get("type") or "image",
            "file_url": c.get("file_url") or "",
            "thumbnail_url": c.get("thumbnail_url") or "",
            "duration": int(c.get("duration") or 30),
        }
    elif action == "play_playlist":
        if not cmd_req.playlist_id:
            raise HTTPException(status_code=400, detail="Lipsește playlist_id")
        pl = await playlist_get(cmd_req.playlist_id)
        if not pl:
            raise HTTPException(status_code=404, detail="Playlist-ul nu a fost găsit")
        _verify_org_access(pl, current_user, request, "playlist-ul")
        if (pl.get("organization_id") or "default_sushimaster") != screen_org:
            raise HTTPException(status_code=403, detail="Playlist-ul aparține altei organizații decât ecranul")
        raw_items = pl.get("items") or []
        cids = [it.get("content_id") for it in raw_items if it.get("content_id")]
        cmap = await content_get_many(cids) if cids else {}
        resolved_items = []
        for it in raw_items:
            c = cmap.get(it.get("content_id"))
            if not c or not c.get("file_url"):
                continue
            resolved_items.append({
                "content_id": c["id"],
                "title": c.get("title") or pl.get("name") or "Slide",
                "type": c.get("type") or "image",
                "file_url": c.get("file_url"),
                "thumbnail_url": c.get("thumbnail_url") or "",
                "duration": int(it.get("duration") or c.get("duration") or 10),
            })
        if not resolved_items:
            raise HTTPException(status_code=400, detail="Playlist-ul selectat nu are elemente media valide")
        payload = {
            "playlist_id": pl["id"],
            "playlist_name": pl.get("name") or "Playlist Remote",
            "items": resolved_items,
        }

    command = {
        "cmd_id": str(uuid.uuid4())[:12],
        "action": action,
        "payload": payload,
        "issued_at": datetime.now(timezone.utc).isoformat(),
        "issued_by": current_user.full_name,
    }
    await screen_set_remote_command(screen_id, command)
    ws_delivered = await _push_ws_to_screen(screen_id, {"type": "command", "command": command})
    await log_activity(
        current_user.id,
        current_user.full_name,
        "remote_command",
        "screen",
        screen_id,
        "INFO",
        {"action": action, "ws_delivered": ws_delivered, "cmd_id": command["cmd_id"]},
        organization_id=screen_org,
    )
    return {
        "message": "Comandă trimisă" if ws_delivered > 0 else "Comandă programată pentru următorul heartbeat",
        "ws_delivered": ws_delivered,
        "command": command,
    }


_ALLOWED_LG_BRIDGE_ACTIONS = {
    "turn_on_screen",
    "wake_on_lan",
    "launch_msx",
    "launch_browser",
    "nudge_awake",
    "poll_now",
}


class LgBridgeCommandRequest(BaseModel):
    action: str


def _get_brasov_lg_bridge_token() -> str:
    explicit = os.environ.get("BRASOV_LG_BRIDGE_TOKEN", "").strip()
    if explicit:
        return explicit
    return hmac.new(
        SECRET_KEY.encode("utf-8"),
        b"brasov-lg-bridge-v1",
        hashlib.sha256,
    ).hexdigest()[:40]


def _resolve_public_api_base(request: Request) -> str:
    env_base = os.environ.get("PUBLIC_API_BASE", "").strip().rstrip("/")
    if env_base:
        return env_base
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
    if not host or host.startswith(("127.0.0.1", "localhost")):
        return "https://tv-screen-emer.onrender.com/api"
    proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "https").split(",")[0].strip()
    return f"{proto}://{host}/api"


@api_router.get("/brasov-bridge/setup")
async def brasov_bridge_setup(
    request: Request,
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "admin" and not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Acces permis doar pentru Admin")
    screens = []
    for slug in _BRASOV_KEEPALIVE_SLUGS:
        scr = await screen_get_by_slug(slug)
        if scr:
            screens.append({
                "id": scr["id"],
                "slug": scr["slug"],
                "name": scr.get("name"),
                "lg_bridge_info": scr.get("lg_bridge_info") or {},
            })
    return {
        "api_base": _resolve_public_api_base(request),
        "bridge_token": _get_brasov_lg_bridge_token(),
        "screens": screens,
    }


@api_router.get("/brasov-bridge/download-kit")
async def brasov_bridge_download_kit(
    request: Request,
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "admin" and not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Acces permis doar pentru Admin")
    kit_dir = BASE_DIR / "brasov_lg_bridge"
    if not kit_dir.is_dir():
        raise HTTPException(status_code=404, detail="Kit-ul PowerShell nu a fost găsit pe server")

    buf = io.BytesIO()
    setup_json = json.dumps(
        {
            "api_base": _resolve_public_api_base(request),
            "bridge_token": _get_brasov_lg_bridge_token(),
        },
        indent=2,
    )
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in sorted(kit_dir.iterdir()):
            if not file_path.is_file():
                continue
            if file_path.suffix.lower() not in (".ps1", ".vbs", ".md"):
                continue
            zf.write(file_path, arcname=file_path.name)
        zf.writestr("bridge-setup.json", setup_json)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": 'attachment; filename="LgTvKeepAlive.zip"'},
    )


@api_router.post("/brasov-bridge/sync")
async def brasov_bridge_sync(request: Request):
    incoming_token = (request.headers.get("x-bridge-token") or "").strip()
    expected_token = _get_brasov_lg_bridge_token()
    if not incoming_token or not hmac.compare_digest(incoming_token, expected_token):
        raise HTTPException(status_code=401, detail="Token bridge invalid")

    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Body JSON invalid")
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Payload invalid")

    host = str(body.get("host") or "")[:80].strip()
    bridge_version = str(body.get("bridge_version") or "")[:30].strip()
    raw_acks = body.get("acks") if isinstance(body.get("acks"), dict) else {}
    raw_screens = body.get("screens") if isinstance(body.get("screens"), list) else []

    now_iso = datetime.now(timezone.utc).isoformat()
    pending_commands: Dict[str, Any] = {}
    updated_slugs: List[str] = []

    for item in raw_screens:
        if not isinstance(item, dict):
            continue
        slug = str(item.get("slug") or "").strip().lower()
        if slug not in _BRASOV_KEEPALIVE_SLUGS:
            continue

        clean_info = {
            "bridge_host": host,
            "bridge_version": bridge_version,
            "last_bridge_at": now_iso,
            "ip": str(item.get("ip") or "")[:45],
            "mac": str(item.get("mac") or "")[:24],
            "ssap_port": int(item.get("ssap_port") or 3001),
            "paired": bool(item.get("paired", False)),
            "reachable": bool(item.get("reachable", False)),
            "power_state": str(item.get("power_state") or "unknown")[:40],
            "foreground_app": str(item.get("foreground_app") or "")[:120],
            "nudge_sent": bool(item.get("nudge_sent", False)),
            "turn_on_sent": bool(item.get("turn_on_sent", False)),
            "wol_sent": bool(item.get("wol_sent", False)),
            "in_schedule": bool(item.get("in_schedule", True)),
            "last_error": str(item.get("last_error") or "")[:200],
        }
        ack_id = raw_acks.get(slug)
        scr = await screen_update_lg_bridge_by_slug(
            slug,
            clean_info,
            ack_cmd_id=str(ack_id) if ack_id else None,
        )
        updated_slugs.append(slug)
        if scr and scr.get("lg_bridge_command"):
            pending_commands[slug] = scr["lg_bridge_command"]

    return {
        "ok": True,
        "updated": updated_slugs,
        "pending_commands": pending_commands,
        "server_time": now_iso,
    }


@api_router.post("/screens/{screen_id}/lg-bridge-command")
async def send_lg_bridge_command(
    screen_id: str,
    cmd_req: LgBridgeCommandRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ("admin", "manager") and not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Acces permis doar pentru Admin sau Manager")

    action = (cmd_req.action or "").strip().lower()
    if action not in _ALLOWED_LG_BRIDGE_ACTIONS:
        raise HTTPException(status_code=400, detail=f"Acțiune LG bridge invalidă: {action}")

    screen = await screen_get(screen_id)
    if not screen:
        raise HTTPException(status_code=404, detail="Ecranul nu a fost găsit")
    if (screen.get("slug") or "").lower() not in _BRASOV_KEEPALIVE_SLUGS:
        raise HTTPException(status_code=400, detail="Controlul fizic LG Kiosk este disponibil doar pentru ecranele din Brașov")

    res_org = _verify_org_access(screen, current_user, request, "ecranul")
    screen_org = screen.get("organization_id") or res_org
    if current_user.role == "manager" and current_user.location_id and screen.get("location_id") != current_user.location_id:
        raise HTTPException(status_code=403, detail="Acces permis doar la ecranele locației proprii")

    command = {
        "cmd_id": str(uuid.uuid4())[:12],
        "action": action,
        "issued_at": datetime.now(timezone.utc).isoformat(),
        "issued_by": current_user.full_name,
    }
    await screen_set_lg_bridge_command(screen_id, command)
    await log_activity(
        current_user.id,
        current_user.full_name,
        "lg_bridge_command",
        "screen",
        screen_id,
        "INFO",
        {"action": action, "cmd_id": command["cmd_id"], "slug": screen.get("slug")},
        organization_id=screen_org,
    )
    return {
        "message": "Comanda fizică LG a fost programată pentru Kiosk PC (max ~30s)",
        "command": command,
    }


@api_router.websocket("/ws/screen/{slug}")
async def screen_remote_websocket(websocket: WebSocket, slug: str):
    await websocket.accept()
    screen = await screen_get_by_slug(slug)
    if not screen:
        await websocket.close(code=4004, reason="Screen not found")
        return
    screen_id = screen["id"]
    ACTIVE_SCREEN_SOCKETS.setdefault(screen_id, []).append(websocket)
    try:
        pending = screen.get("remote_command")
        await websocket.send_json({
            "type": "connected",
            "screen_id": screen_id,
            "slug": screen.get("slug"),
            "pending_command": pending,
        })
        while True:
            msg = await websocket.receive_json()
            if not isinstance(msg, dict):
                continue
            mtype = msg.get("type")
            if mtype == "ping":
                await websocket.send_json({"type": "pong", "ts": int(datetime.now(timezone.utc).timestamp() * 1000)})
            elif mtype == "ack" and msg.get("cmd_id"):
                await screen_clear_remote_command(screen_id, str(msg["cmd_id"]))
            elif mtype == "telemetry":
                ua = websocket.headers.get("user-agent", "")
                client_app, clean_info = _sanitize_telemetry(msg, ua)
                await screen_update_heartbeat(
                    screen_id,
                    "online",
                    datetime.now(timezone.utc),
                    client_app=client_app,
                    client_info=clean_info,
                )
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        conns = ACTIVE_SCREEN_SOCKETS.get(screen_id) or []
        if websocket in conns:
            conns.remove(websocket)
        if not conns:
            ACTIVE_SCREEN_SOCKETS.pop(screen_id, None)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(min_length=6)

async def send_reset_email(email: str, token: str):
    reset_link = f"https://tvscreener.netlify.app/reset-password?token={token}"
    
    # Check if SMTP is configured
    if SMTP_USER and SMTP_PASSWORD:
        import smtplib
        from email.message import EmailMessage
        import asyncio
        
        msg = EmailMessage()
        msg.set_content(f"Click the link to reset your password: {reset_link}")
        msg["Subject"] = "Reset Your Password - SushiMaster TV"
        msg["From"] = FROM_EMAIL
        msg["To"] = email
        
        try:
            # Run blocking SMTP call in a thread
            def _send():
                import socket
                
                # Monkey-patch getaddrinfo to force IPv4 (fixes Errno 101 on some containers)
                original_getaddrinfo = socket.getaddrinfo
                def getaddrinfo_ipv4_only(*args, **kwargs):
                    # Force AF_INET (IPv4)
                    new_args = list(args)
                    if len(new_args) >= 3:
                         # family is the 3rd arg (0-indexed 2)
                         new_args[2] = socket.AF_INET
                    elif 'family' in kwargs:
                        kwargs['family'] = socket.AF_INET
                    else:
                        # Append defaults until we can set family
                        # args signature: host, port, family, type, proto, flags
                        while len(new_args) < 2:
                            new_args.append(0) # Should not happen for getaddrinfo(host, port)
                        if len(new_args) == 2:
                            new_args.append(socket.AF_INET)
                    return original_getaddrinfo(*new_args, **kwargs)

                try:
                    # Apply patch
                    socket.getaddrinfo = getaddrinfo_ipv4_only
                    
                    print(f"🔌 Connecting to SMTP {SMTP_HOST}:{SMTP_PORT} (STARTTLS) [IPv4 Forced]...")
                    with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=10) as server:
                        # Debug level
                        server.set_debuglevel(1)
                        server.starttls()
                        server.login(SMTP_USER, SMTP_PASSWORD)
                        server.send_message(msg)
                except Exception as e1:
                    print(f"⚠️ Port {SMTP_PORT} failed ({e1}). Retrying with Port 465 (SSL) [IPv4 Forced]...")
                    # Fallback to 465 (SSL)
                    with smtplib.SMTP_SSL(SMTP_HOST, 465, timeout=10) as server:
                        server.set_debuglevel(1)
                        server.login(SMTP_USER, SMTP_PASSWORD)
                        server.send_message(msg)
                finally:
                    # Restore original
                    socket.getaddrinfo = original_getaddrinfo

            await asyncio.to_thread(_send)
            print(f"📧 Email sent to {email}")
            return "Email sent via SMTP"
        except Exception as e:
            print(f"❌ Failed to send email: {e}")
            # RETHROW so the endpoint knows functionality failed
            raise Exception(f"SMTP Error: {str(e)}")
    else:
        # Log to console
        print(f"🔗 RESET LINK for {email}: {reset_link}")
        return "SMTP not configured (Logged to console)"


async def send_registration_notification(admin_email: str, new_user_name: str, new_user_email: str, invitation_code: str):
    """Send email notification to admin when someone registers via invitation"""
    if not SMTP_USER or not SMTP_PASSWORD:
        print(f"📧 [NOTIFICATION] New registration: {new_user_name} ({new_user_email}) via code {invitation_code}")
        return "SMTP not configured (Logged to console)"
    
    import smtplib
    from email.message import EmailMessage
    import asyncio
    
    msg = EmailMessage()
    msg.set_content(f"""Bună,

Un utilizator nou s-a înregistrat folosind link-ul tău de invitație!

📧 Email: {new_user_email}
👤 Nume: {new_user_name}
🔑 Cod invitație: {invitation_code}

Poți gestiona utilizatorii în panoul de administrare la:
https://tvscreener.netlify.app/users

Cu respect,
Echipa SushiMaster TV Screen
""")
    msg["Subject"] = "🎉 Înregistrare nouă prin invitația ta - SushiMaster TV"
    msg["From"] = FROM_EMAIL
    msg["To"] = admin_email
    
    try:
        # Run blocking SMTP call in a thread (reuse same logic as send_reset_email)
        def _send():
            import socket
            original_getaddrinfo = socket.getaddrinfo
            def getaddrinfo_ipv4_only(*args, **kwargs):
                new_args = list(args)
                if len(new_args) >= 3:
                    new_args[2] = socket.AF_INET
                elif 'family' in kwargs:
                    kwargs['family'] = socket.AF_INET
                else:
                    while len(new_args) < 2:
                        new_args.append(0)
                    if len(new_args) == 2:
                        new_args.append(socket.AF_INET)
                return original_getaddrinfo(*new_args, **kwargs)
            
            try:
                socket.getaddrinfo = getaddrinfo_ipv4_only
                with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=10) as server:
                    server.starttls()
                    server.login(SMTP_USER, SMTP_PASSWORD)
                    server.send_message(msg)
            except Exception as e1:
                # Fallback to SSL port 465
                with smtplib.SMTP_SSL(SMTP_HOST, 465, timeout=10) as server:
                    server.login(SMTP_USER, SMTP_PASSWORD)
                    server.send_message(msg)
            finally:
                socket.getaddrinfo = original_getaddrinfo
        
        await asyncio.to_thread(_send)
        print(f"📧 Registration notification sent to {admin_email}")
        return "Notification sent"
    except Exception as e:
        print(f"⚠️ Failed to send registration notification: {e}")
        # Don't raise - we don't want to block registration if email fails
        return f"Failed: {str(e)}"


@api_router.post("/auth/forgot-password")
async def forgot_password(req: ForgotPasswordRequest):
    try:
        user = await user_get_by_email(req.email)
        if not user:
            # Don't reveal user existence, just fake success
            return {"message": "If the email exists, a reset link has been sent."}
        
        token = str(uuid.uuid4())
        # Expire in 1 hour
        # Use naive datetime because DB column is TIMESTAMP (without timezone)
        expires_at = datetime.utcnow() + timedelta(hours=1)
        
        await password_reset_create(req.email, token, expires_at)
        
        # Send email (and catch SMTP specific errors to show USER)
        try:
            status = await send_reset_email(req.email, token)
            return {"message": f"Success: {status}"}
        except Exception as smtp_err:
             # FOR DEBUGGING: Return the actual error
             raise HTTPException(status_code=500, detail=f"Email Send Failed: {str(smtp_err)}")
             
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Internal Error: {str(e)}")
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Internal Error: {str(e)}")


@api_router.post("/auth/reset-password")
async def reset_password_endpoint(req: ResetPasswordRequest):
    try:
        reset_record = await password_reset_get(req.token)
        if not reset_record:
            raise HTTPException(status_code=400, detail="Invalid or expired token")
            
        expires_at = reset_record["expires_at"]
        
        # Handle case where DB returns string instead of datetime
        if isinstance(expires_at, str):
            # Replace space with T for fromisoformat compatibility if needed
            # Postgres format: YYYY-MM-DD HH:MM:SS.mmmmmm
            try:
                expires_at = datetime.fromisoformat(expires_at.replace(" ", "T"))
            except ValueError:
                # Fallback for other formats
                pass

        # Compare with naive datetime
        # Ensure expires_at is naive if comparing with naive utcnow
        if expires_at.tzinfo:
            expires_at = expires_at.replace(tzinfo=None)

        if expires_at < datetime.utcnow():
            await password_reset_delete(req.token)
            raise HTTPException(status_code=400, detail="Token expired")
            
        # User exists?
        user = await user_get_by_email(reset_record["email"])
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
            
        # Update password
        hashed_password = get_password_hash(req.new_password)
        await user_update_password(reset_record["email"], hashed_password)
        
        # Delete token
        await password_reset_delete(req.token)
        
        return {"message": "Password updated successfully"}
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Internal Reset Error: {str(e)}")

# ============ SCREEN TEMPLATES HELPERS ============

def get_predefined_templates() -> List[dict]:
    return [
        {
            "id": "fullscreen",
            "name": "Full Screen",
            "description": "Single zone covering entire screen",
            "zones": [
                {"id": "zone1", "name": "Main", "x": 0, "y": 0, "width": 100, "height": 100, "type": "menu"}
            ],
            "is_default": True
        },
        {
            "id": "split-horizontal",
            "name": "Split Horizontal",
            "description": "Two zones side by side",
            "zones": [
                {"id": "zone1", "name": "Left", "x": 0, "y": 0, "width": 50, "height": 100, "type": "menu"},
                {"id": "zone2", "name": "Right", "x": 50, "y": 0, "width": 50, "height": 100, "type": "promo"}
            ]
        },
        {
            "id": "split-vertical",
            "name": "Split Vertical",
            "description": "Two zones top and bottom",
            "zones": [
                {"id": "zone1", "name": "Top", "x": 0, "y": 0, "width": 100, "height": 50, "type": "menu"},
                {"id": "zone2", "name": "Bottom", "x": 0, "y": 50, "width": 100, "height": 50, "type": "promo"}
            ]
        },
        {
            "id": "sidebar",
            "name": "Sidebar Layout",
            "description": "Main content with sidebar",
            "zones": [
                {"id": "zone1", "name": "Main", "x": 0, "y": 0, "width": 70, "height": 100, "type": "menu"},
                {"id": "zone2", "name": "Sidebar", "x": 70, "y": 0, "width": 30, "height": 100, "type": "promo"}
            ]
        },
        {
            "id": "triple-vertical",
            "name": "Triple Vertical",
            "description": "Three equal columns side by side",
            "zones": [
                {"id": "zone1", "name": "Left", "x": 0, "y": 0, "width": 33.33, "height": 100, "type": "menu"},
                {"id": "zone2", "name": "Center", "x": 33.33, "y": 0, "width": 33.34, "height": 100, "type": "content"},
                {"id": "zone3", "name": "Right", "x": 66.67, "y": 0, "width": 33.33, "height": 100, "type": "promo"}
            ]
        }
    ]

# ============ SCREEN TEMPLATES ROUTES ============

@api_router.get("/screen-templates", response_model=List[ScreenTemplate])
async def get_screen_templates(current_user: User = Depends(get_current_user)):
    return [ScreenTemplate(**t) for t in get_predefined_templates()]

# ========== CONTENT FOLDERS ENDPOINTS ==========

@api_router.get("/content/folders")
async def list_folders(request: Request, current_user: User = Depends(get_current_user)):
    try:
        logger.info("FETCHING FOLDERS...")
        org_id = get_user_org_id(current_user, request)
        folders = await folder_list(org_id=org_id)
        return folders
    except Exception as e:
        tb = traceback.format_exc()
        logger.error(f"LIST FOLDERS FATAL: {e}\n{tb}")
        return JSONResponse(status_code=500, content={"error": str(e), "traceback": tb})

@api_router.post("/content/folders")
async def create_folder(folder_data: ContentFolderCreate, request: Request, current_user: User = Depends(require_admin)):
    try:
        logger.info(f"CREATING FOLDER: {folder_data.name}")
        folder_id = str(uuid.uuid4())
        org_id = get_user_create_org_id(current_user, request, getattr(folder_data, "organization_id", None))
        f_dict = {
            "id": folder_id,
            "name": folder_data.name,
            "description": folder_data.description,
            "color": folder_data.color or "#6366f1",
            "icon": folder_data.icon or "folder",
            "organization_id": org_id,
            "created_at": datetime.now(timezone.utc)
        }
        await folder_insert(f_dict)
        await log_activity(current_user.id, current_user.full_name, "create", "folder", folder_id, "INFO", {"name": folder_data.name})
        return f_dict
    except Exception as e:
        tb = traceback.format_exc()
        logger.error(f"CREATE FOLDER FATAL: {e}\n{tb}")
        return JSONResponse(status_code=400, content={"error": str(e), "traceback": tb})

@api_router.patch("/content/folders/{folder_id}", response_model=ContentFolder)
async def update_folder(folder_id: str, folder_data: ContentFolderUpdate, request: Request, current_user: User = Depends(require_admin)):
    try:
        existing = await folder_get_by_id(folder_id)
        if not existing:
            raise HTTPException(status_code=404, detail="Folder not found")
        res_org = _verify_org_access(existing, current_user, request, "folderul")
        update_data = folder_data.model_dump(exclude_unset=True)
        if update_data:
            await folder_update(folder_id, update_data)
        updated = await folder_get_by_id(folder_id)
        if not updated:
            raise HTTPException(status_code=404, detail="Folder not found after update")
        await log_activity(current_user.id, current_user.full_name, "update", "folder", folder_id, "INFO", update_data, organization_id=res_org)
        return updated
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Update Folder Error: {e}")
        raise HTTPException(status_code=400, detail=f"Update Error: {str(e)}")

@api_router.delete("/content/folders/{folder_id}")
async def delete_folder(folder_id: str, request: Request, current_user: User = Depends(require_admin)):
    try:
        existing = await folder_get_by_id(folder_id)
        if not existing:
            raise HTTPException(status_code=404, detail="Folder not found")
        res_org = _verify_org_access(existing, current_user, request, "folderul")
        await folder_delete(folder_id)
        await log_activity(current_user.id, current_user.full_name, "delete", "folder", folder_id, "WARNING", {}, organization_id=res_org)
        return JSONResponse(content={"message": "Folder deleted, content moved to root"}, status_code=200)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Delete Folder Error: {e}")
        raise HTTPException(status_code=400, detail=f"Delete Error: {str(e)}") 

@api_router.patch("/content/{content_id}/folder")
async def move_content_to_folder(content_id: str, move_data: MoveToFolder, request: Request, current_user: User = Depends(require_admin)):
    existing = await content_get(content_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Content not found")
    res_org = _verify_org_access(existing, current_user, request, "conținutul")
    if move_data.folder_id:
        folder = await folder_get_by_id(move_data.folder_id)
        if not folder:
            raise HTTPException(status_code=404, detail="Folder not found")
        _verify_org_access(folder, current_user, request, "folderul")
        if not _org_ids_match(existing.get("organization_id"), folder.get("organization_id"), allow_norm=True):
            raise HTTPException(status_code=403, detail="Nu poți muta conținut între organizații diferite")
    await content_update_folder(content_id, move_data.folder_id)
    await log_activity(current_user.id, current_user.full_name, "move", "content", content_id, "INFO", {"to_folder": move_data.folder_id}, organization_id=res_org)
    return JSONResponse(content={"message": "Content moved successfully"}, status_code=200)

@api_router.patch("/content/{content_id}/title")
async def rename_content(content_id: str, update_data: ContentTitleUpdate, request: Request, current_user: User = Depends(require_admin)):
    existing = await content_get(content_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Content not found")
    res_org = _verify_org_access(existing, current_user, request, "conținutul")
    await content_update_title(content_id, update_data.title)
    await log_activity(current_user.id, current_user.full_name, "rename", "content", content_id, "INFO", {"new_title": update_data.title}, organization_id=res_org)
    return JSONResponse(content={"message": "Content renamed successfully"}, status_code=200)

@api_router.patch("/content/{content_id}/brand")
async def update_content_brand(content_id: str, update_data: ContentBrandUpdate, request: Request, current_user: User = Depends(require_admin)):
    existing = await content_get(content_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Content not found")
    _verify_org_access(existing, current_user, request, "conținutul")
    await content_update_brand(content_id, update_data.brand)
    return JSONResponse(content={"message": "Content brands updated successfully"}, status_code=200)

@api_router.post("/content/folders/upload-icon")
async def upload_folder_icon(
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(require_admin)
):
    try:
        # Strict safe raster formats only (no SVG XSS)
        allowed_types = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp']
        if file.content_type not in allowed_types:
            raise HTTPException(status_code=400, detail=f"Tip fișier imagine invalid (acceptăm JPG, PNG, GIF, WEBP): {file.content_type}")
        
        file_bytes = await file.read()
        if len(file_bytes) > 5 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Iconița depășește limita maximă de 5MB.")

        file_ext = Path(file.filename).suffix.lower() if file.filename else '.png'
        if file_ext not in ['.jpg', '.jpeg', '.png', '.gif', '.webp']:
            file_ext = '.png'
        
        org_id = get_user_create_org_id(current_user, request)
        supabase_path = f"{org_id}/icons/{uuid.uuid4()}{file_ext}"
        icon_url = await upload_to_supabase(file_bytes, supabase_path, file.content_type)
        
        return {"id": supabase_path, "url": icon_url}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error uploading folder icon: {e}")
        raise HTTPException(status_code=500, detail=f"Eroare la încărcarea iconiței: {str(e)}")

# ============ CONTENT ROUTES ============

@api_router.get("/content", response_model=List[Content])
async def get_content(request: Request, current_user: User = Depends(get_current_user)):
    org_id = get_user_org_id(current_user, request)
    return await content_list(org_id=org_id)

@api_router.get("/content/{content_id}", response_model=Content)
async def get_content_item(content_id: str, request: Request, current_user: User = Depends(get_current_user)):
    item = await content_get(content_id)
    if not item:
        raise HTTPException(status_code=404, detail="Content not found")
    _verify_org_access(item, current_user, request, "conținutul")
    return item

@api_router.post("/content")
async def create_content(
    files: List[UploadFile] = File(...),
    type: str = Form(...), # image, video
    category: str = Form("other"),
    duration: int = Form(10),
    folder_id: Optional[str] = Form(None),
    brand: Optional[str] = Form(None), # This will be a comma-separated string from the form
    thumbnail: Optional[UploadFile] = File(None),
    request: Request = None,
    current_user: User = Depends(require_admin)
):
    target_org = get_user_create_org_id(current_user, request)
    if folder_id:
        await _ensure_ref_same_org(folder_get_by_id, folder_id, target_org, "Folderul")
    # Parse brands if provided as string
    brand_list = []
    if brand:
        brand_list = [b.strip() for b in brand.split(',') if b.strip()]

    # If a thumbnail was uploaded, store it first
    thumbnail_url_shared = None
    if thumbnail and thumbnail.filename:
        try:
            thumb_bytes = await thumbnail.read()
            thumb_ext = Path(thumbnail.filename).suffix.lower() or '.jpg'
            thumb_filename = f"{target_org}/thumbnails/{uuid.uuid4()}{thumb_ext}"
            thumbnail_url_shared = await upload_to_supabase(thumb_bytes, thumb_filename, thumbnail.content_type or "image/jpeg")
        except Exception as e:
            logger.warning(f"Thumbnail upload failed: {e}")

    created_items = []
    
    for file in files:
        try:
            # Validate file type
            allowed_image_types = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp']
            allowed_video_types = ['video/mp4', 'video/webm']
            
            if type == "image" and file.content_type not in allowed_image_types:
                raise HTTPException(status_code=400, detail=f"Tip fișier imagine invalid: {file.content_type}")
            if type == "video" and file.content_type not in allowed_video_types:
                raise HTTPException(status_code=400, detail=f"Tip fișier video invalid: {file.content_type}")
            
            # Determine save directory and path
            file_type_folder = "images" if type == "image" else "videos"
            
            # Generate unique filename
            file_ext = Path(file.filename).suffix.lower()
            if not file_ext:
                file_ext = '.mp4' if type == "video" else '.jpg'
            unique_filename = f"{uuid.uuid4()}{file_ext}"
            
            # Read file bytes & get size
            file_bytes = await file.read()
            file_size = len(file_bytes)
            
            # Size limits (100MB for video, 20MB for image)
            MAX_VIDEO_SIZE = 100 * 1024 * 1024
            MAX_IMAGE_SIZE = 20 * 1024 * 1024
            
            if type == "video" and file_size > MAX_VIDEO_SIZE:
                raise HTTPException(status_code=400, detail="Fișierul video depășește limita maximă de 100MB.")
            if type == "image" and file_size > MAX_IMAGE_SIZE:
                raise HTTPException(status_code=400, detail="Imaginea depășește limita maximă de 20MB.")
            
            # Upload to Supabase Storage
            supabase_path = f"{target_org}/{file_type_folder}/{unique_filename}"
            file_url = await upload_to_supabase(file_bytes, supabase_path, file.content_type)
            
            # Create content record - Title from filename
            content_title = Path(file.filename).stem

            # Determine thumbnail URL
            if type == "image":
                final_thumbnail_url = file_url
            elif thumbnail_url_shared:
                final_thumbnail_url = thumbnail_url_shared
            else:
                final_thumbnail_url = None

            content_id = str(uuid.uuid4())
            new_content = {
                "id": content_id,
                "title": content_title, 
                "type": type,
                "file_url": file_url,
                "file_size": file_size,
                "duration": duration,
                "category": category,
                "folder_id": folder_id,
                "brand": brand_list,
                "tags": [],
                "thumbnail_url": final_thumbnail_url,
                "autoplay": True,
                "loop": True,
                "playlist_urls": [],
                "organization_id": target_org,
                "created_at": datetime.now(timezone.utc),
                "created_by": current_user.id,
                "created_by_name": current_user.full_name
            }
            
            await content_insert(new_content)
            
            # Log action
            await log_activity(current_user.id, current_user.full_name, "upload", "content", new_content["id"], "INFO", {"title": new_content["title"], "type": new_content["type"]}, organization_id=target_org)
            
            created_items.append(new_content)
            
        except HTTPException:
            raise
        except Exception as e:
            logging.error(f"Error uploading file {file.filename}: {e}")
            raise HTTPException(status_code=500, detail=f"Eroare la procesarea fișierului {file.filename}: {str(e)}")

    return created_items


@api_router.post("/content/external", response_model=Content)
async def create_external_content(content_data: ContentCreate, request: Request, current_user: User = Depends(require_admin)):
    c_dict = content_data.model_dump()
    target_org = get_user_create_org_id(current_user, request, getattr(content_data, "organization_id", None))
    c_dict["organization_id"] = target_org
    c_dict["file_url"] = _validate_external_url(c_dict.get("file_url"))
    if c_dict.get("folder_id"):
        await _ensure_ref_same_org(folder_get_by_id, c_dict["folder_id"], target_org, "Folderul")
    content = Content(**c_dict)
    content.created_by_name = current_user.full_name
    await content_insert(content.model_dump())
    return content

@api_router.get("/content/{content_id}/usage")
async def get_content_usage_info(content_id: str, request: Request, current_user: User = Depends(get_current_user)):
    item = await content_get(content_id)
    if not item:
        raise HTTPException(status_code=404, detail="Content not found")
    res_org = _verify_org_access(item, current_user, request, "conținutul")
    usage = await content_get_usage(content_id, org_id=res_org)
    return usage

@api_router.delete("/content/{content_id}")
async def delete_content_item(content_id: str, request: Request, current_user: User = Depends(require_admin)):
    item = await content_get(content_id)
    if not item:
        raise HTTPException(status_code=404, detail="Content not found")
    res_org = _verify_org_access(item, current_user, request, "conținutul")
    
    # 1. Automatic cleanup from playlists
    await playlist_remove_content_item(content_id)
    
    # 2. Cleanup from screen zones (set to NULL)
    await content_clear_from_screen_zones(content_id)

    file_url = item.get("file_url") or ""
    
    # For Cloudflare R2 URLs, extract key and delete from R2
    if R2_PUBLIC_URL and file_url.startswith(R2_PUBLIC_URL + "/"):
        try:
            r2_key = file_url[len(R2_PUBLIC_URL) + 1:]
            await delete_from_supabase(r2_key)
        except Exception as e:
            print(f"Error deleting from R2: {e}")
    elif ".r2.dev/" in file_url:
        try:
            r2_key = file_url.split(".r2.dev/", 1)[1]
            await delete_from_supabase(r2_key)
        except Exception as e:
            print(f"Error deleting from R2: {e}")
    # For Supabase URLs, extract path and delete
    elif "supabase.co/storage" in file_url:
        # Extract path from URL: https://.../storage/v1/object/public/content/images/file.jpg
        # We want: images/file.jpg
        try:
            path_parts = file_url.split("/content/")
            if len(path_parts) > 1:
                file_path = path_parts[1]
                await delete_from_supabase(file_path)
        except Exception as e:
            print(f"Error deleting from Supabase: {e}")
    
    # Legacy: Delete old local files if they exist
    elif file_url.startswith("/api/uploads/"):
        file_path = ROOT_DIR / file_url.replace("/api/uploads/", "uploads/")
        if file_path.exists():
            file_path.unlink()
    
    await content_delete(content_id)
    
    # Log action
    await log_activity(current_user.id, current_user.full_name, "delete", "content", content_id, "INFO", {"title": item.get("title")}, organization_id=res_org)
    
    return {"message": "Content deleted and cleaned up from playlists/screens"}

# Serve uploaded files
from fastapi.responses import FileResponse

@api_router.get("/uploads/{file_type}/{filename}")
async def serve_upload(file_type: str, filename: str):
    file_path = UPLOAD_DIR / file_type / filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(file_path)


# ============ PLAYLISTS ROUTES ============

@api_router.get("/playlists", response_model=List[Playlist])
async def get_playlists(request: Request, current_user: User = Depends(get_current_user)):
    org_id = get_user_org_id(current_user, request)
    return await playlists_list(org_id=org_id)

def _normalize_ro_datetime(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    from zoneinfo import ZoneInfo
    ro_tz = ZoneInfo("Europe/Bucharest")
    if dt.tzinfo is None:
        return dt.replace(tzinfo=ro_tz)
    return dt.astimezone(ro_tz)

@api_router.post("/playlists", response_model=Playlist)
async def create_playlist(playlist_data: PlaylistCreate, request: Request, current_user: User = Depends(require_admin)):
    playlist_dict = playlist_data.model_dump()
    playlist_dict["start_at"] = _normalize_ro_datetime(playlist_dict.get("start_at"))
    playlist_dict["end_at"] = _normalize_ro_datetime(playlist_dict.get("end_at"))
    playlist_dict["created_by"] = current_user.id
    target_org = get_user_create_org_id(current_user, request, playlist_dict.get("organization_id"))
    for sid in (playlist_dict.get("screen_ids") or []):
        await _ensure_ref_same_org(screen_get, sid, target_org, "Ecranul", allow_missing=True)
    for item in (playlist_dict.get("items") or []):
        if isinstance(item, dict) and item.get("content_id"):
            await _ensure_ref_same_org(content_get, item["content_id"], target_org, "Conținutul", allow_missing=True)
    playlist_dict["organization_id"] = target_org
    playlist = Playlist(**playlist_dict)
    await playlist_insert(playlist.model_dump())
    
    # Log action
    await log_activity(current_user.id, current_user.full_name, "create", "playlist", playlist.id, "INFO", {"name": playlist.name}, organization_id=target_org)
    
    return playlist

@api_router.get("/playlists/{playlist_id}", response_model=Playlist)
async def get_playlist(playlist_id: str, request: Request, current_user: User = Depends(get_current_user)):
    playlist = await playlist_get(playlist_id)
    if not playlist:
        raise HTTPException(status_code=404, detail="Playlist not found")
    _verify_org_access(playlist, current_user, request, "playlist-ul")
    return playlist

@api_router.put("/playlists/{playlist_id}", response_model=Playlist)
async def update_playlist(playlist_id: str, playlist_data: PlaylistCreate, request: Request, current_user: User = Depends(require_admin)):
    existing = await playlist_get(playlist_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Playlist not found")
    res_org = _verify_org_access(existing, current_user, request, "playlist-ul")
    update_data = playlist_data.model_dump()
    update_data["start_at"] = _normalize_ro_datetime(update_data.get("start_at"))
    update_data["end_at"] = _normalize_ro_datetime(update_data.get("end_at"))
    target_org = existing.get("organization_id") or res_org
    for sid in (update_data.get("screen_ids") or []):
        await _ensure_ref_same_org(screen_get, sid, target_org, "Ecranul", allow_missing=True)
    for item in (update_data.get("items") or []):
        if isinstance(item, dict) and item.get("content_id"):
            await _ensure_ref_same_org(content_get, item["content_id"], target_org, "Conținutul", allow_missing=True)
    update_data["organization_id"] = target_org
    await playlist_update(playlist_id, update_data)
    updated = await playlist_get(playlist_id)
    
    # Log action
    await log_activity(current_user.id, current_user.full_name, "update", "playlist", playlist_id, "INFO", {"name": updated.get("name") if isinstance(updated, dict) else updated.name}, organization_id=target_org)
    
    return updated

@api_router.delete("/playlists/{playlist_id}")
async def delete_playlist(playlist_id: str, request: Request, current_user: User = Depends(require_admin)):
    playlist = await playlist_get(playlist_id)
    if not playlist:
        raise HTTPException(status_code=404, detail="Playlist not found")
    res_org = _verify_org_access(playlist, current_user, request, "playlist-ul")
    ok = await playlist_delete(playlist_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Playlist not found")
        
    # Log action
    await log_activity(current_user.id, current_user.full_name, "delete", "playlist", playlist_id, "INFO", {"name": playlist.get("name") if playlist else "Unknown"}, organization_id=res_org)
    
    return {"message": "Playlist deleted"}



# ============ PRODUCTS ROUTES ============

@api_router.get("/products", response_model=List[Product])
async def get_products(request: Request, location_id: Optional[str] = None, current_user: User = Depends(get_current_user)):
    org_id = get_user_org_id(current_user, request)
    all_products = await products_list(org_id=org_id)
    if location_id:
        return [p for p in all_products if p.get("location_id") == location_id]
    return all_products

@api_router.post("/products", response_model=Product)
async def create_product(product_data: ProductCreate, request: Request, current_user: User = Depends(require_admin)):
    prod_dict = product_data.model_dump()
    target_org = get_user_create_org_id(current_user, request, prod_dict.get("organization_id"))
    if prod_dict.get("location_id"):
        await _ensure_ref_same_org(location_get, prod_dict["location_id"], target_org, "Locația")
    prod_dict["organization_id"] = target_org
    product = Product(**prod_dict)
    await product_insert(product.model_dump())
    return product

@api_router.get("/products/{product_id}", response_model=Product)
async def get_product(product_id: str, request: Request, current_user: User = Depends(get_current_user)):
    product = await product_get(product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    _verify_org_access(product, current_user, request, "produsul")
    return product

@api_router.put("/products/{product_id}", response_model=Product)
async def update_product(product_id: str, product_data: ProductCreate, request: Request, current_user: User = Depends(require_admin)):
    existing = await product_get(product_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Product not found")
    res_org = _verify_org_access(existing, current_user, request, "produsul")
    prod_dict = product_data.model_dump()
    if prod_dict.get("location_id"):
        await _ensure_ref_same_org(location_get, prod_dict["location_id"], existing.get("organization_id") or res_org, "Locația")
    await product_update(product_id, prod_dict)
    return await product_get(product_id)

@api_router.post("/products/import-batch", response_model=List[Product])
async def import_products_batch(
    products_data: List[ProductCreate],
    request: Request,
    current_user: User = Depends(require_admin),
):
    imported = []
    org_id = get_user_create_org_id(current_user, request)
    for d in products_data:
        p_dict = d.model_dump()
        if p_dict.get("location_id"):
            await _ensure_ref_same_org(location_get, p_dict["location_id"], org_id, "Locația")
        p_dict["organization_id"] = org_id
        p = Product(**p_dict)
        await product_upsert_by_name(p.model_dump())
        imported.append(p)
    return imported

@api_router.post("/products/sync-iiko/{location_id}")
async def sync_products_with_iiko(location_id: str, request: Request, current_user: User = Depends(require_admin)):
    from iiko_sync import sync_iiko_for_location
    
    loc = await location_get(location_id)
    if not loc:
        raise HTTPException(status_code=404, detail="Location not found")
    target_org = _verify_org_access(loc, current_user, request, "locația")
        
    org_id = loc.get("iiko_organization_id")
    if not org_id:
        raise HTTPException(status_code=400, detail="Location missing IIKO Organization ID")
        
    try:
        count = await sync_iiko_for_location(
            location_id=location_id,
            location_name=loc.get("name", ""),
            org_id=org_id, 
            db_products_list_func=lambda: products_list(org_id=target_org),
            db_product_insert_func=lambda d: product_insert({**d, "organization_id": target_org}),
            db_product_update_func=product_update
        )
        return {"message": "Sincronizare cu succes", "synced_count": count}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@api_router.delete("/products/{product_id}")
async def delete_product(product_id: str, request: Request, current_user: User = Depends(require_admin)):
    existing = await product_get(product_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Product not found")
    _verify_org_access(existing, current_user, request, "produsul")
    ok = await product_delete(product_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Product not found")
    return {"message": "Product deleted"}

# ============ MENU TEMPLATES ROUTES ============

@api_router.get("/menu-templates", response_model=List[MenuTemplate])
async def get_menu_templates(current_user: User = Depends(get_current_user)):
    templates = [
        MenuTemplate(
            id="grid-modern",
            name="Grid Modern",
            layout_type="grid",
            products_per_page=6,
            page_duration=10,
            show_images=True,
            show_descriptions=True
        ),
        MenuTemplate(
            id="list-compact",
            name="List Compact",
            layout_type="list",
            products_per_page=8,
            page_duration=10,
            show_images=False,
            show_descriptions=False
        ),
        MenuTemplate(
            id="carousel",
            name="Carousel",
            layout_type="carousel",
            products_per_page=3,
            page_duration=8,
            show_images=True,
            show_descriptions=True
        )
    ]
    return templates

# ============ DIGITAL MENUS ROUTES ============

@api_router.get("/digital-menus", response_model=List[DigitalMenu])
async def get_digital_menus(request: Request, current_user: User = Depends(get_current_user)):
    org_id = get_user_org_id(current_user, request)
    return await digital_menus_list(org_id=org_id)

@api_router.post("/digital-menus", response_model=DigitalMenu)
async def create_digital_menu(menu_data: DigitalMenuCreate, request: Request, current_user: User = Depends(require_admin)):
    menu_dict = menu_data.model_dump()
    menu_dict["organization_id"] = get_user_create_org_id(current_user, request, menu_dict.get("organization_id"))
    menu = DigitalMenu(**menu_dict)
    await digital_menu_insert(menu.model_dump())
    return menu

@api_router.get("/digital-menus/{menu_id}", response_model=DigitalMenu)
async def get_digital_menu(menu_id: str, request: Request, current_user: User = Depends(get_current_user)):
    menu = await digital_menu_get(menu_id)
    if not menu:
        raise HTTPException(status_code=404, detail="Digital menu not found")
    _verify_org_access(menu, current_user, request, "meniul digital")
    return menu

@api_router.put("/digital-menus/{menu_id}", response_model=DigitalMenu)
async def update_digital_menu(menu_id: str, menu_data: DigitalMenuCreate, request: Request, current_user: User = Depends(require_admin)):
    existing = await digital_menu_get(menu_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Digital menu not found")
    _verify_org_access(existing, current_user, request, "meniul digital")
    await digital_menu_update(menu_id, menu_data.model_dump())
    return await digital_menu_get(menu_id)

@api_router.delete("/digital-menus/{menu_id}")
async def delete_digital_menu(menu_id: str, request: Request, current_user: User = Depends(require_admin)):
    existing = await digital_menu_get(menu_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Digital menu not found")
    _verify_org_access(existing, current_user, request, "meniul digital")
    ok = await digital_menu_delete(menu_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Digital menu not found")
    return {"message": "Digital menu deleted"}

# ============ SCREEN ZONE CONTENT ROUTES ============

@api_router.get("/screen-zones/{screen_id}", response_model=List[ScreenZoneContent])
async def get_screen_zones(screen_id: str, request: Request, current_user: User = Depends(get_current_user)):
    screen = await screen_get(screen_id)
    if not screen:
        raise HTTPException(status_code=404, detail="Screen not found")
    _verify_org_access(screen, current_user, request, "ecranul")
    if current_user.role == "manager" and current_user.location_id and screen.get("location_id") != current_user.location_id:
        raise HTTPException(status_code=403, detail="Acces permis doar la ecranele locației proprii")
    return await screen_zones_list(screen_id)

@api_router.post("/screen-zones", response_model=ScreenZoneContent)
async def create_screen_zone(zone_data: ScreenZoneContentCreate, request: Request, current_user: User = Depends(require_admin)):
    screen = await screen_get(zone_data.screen_id)
    if not screen:
        raise HTTPException(status_code=404, detail="Screen not found")
    screen_org = _verify_org_access(screen, current_user, request, "ecranul")
    if zone_data.content_id:
        await _ensure_ref_same_org(content_get, zone_data.content_id, screen_org, "Conținutul")
    if zone_data.playlist_id:
        await _ensure_ref_same_org(playlist_get, zone_data.playlist_id, screen_org, "Playlist-ul")
    if zone_data.digital_menu_id:
        await _ensure_ref_same_org(digital_menu_get, zone_data.digital_menu_id, screen_org, "Meniul digital")
    await screen_zones_delete_by_screen_and_zone(zone_data.screen_id, zone_data.zone_id)
    zone = ScreenZoneContent(**zone_data.model_dump())
    await screen_zone_insert(zone.model_dump())
    return zone

@api_router.delete("/screen-zones/{zone_id}")
async def delete_screen_zone(zone_id: str, request: Request, current_user: User = Depends(require_admin)):
    zone = await screen_zone_get(zone_id)
    if not zone:
        raise HTTPException(status_code=404, detail="Zone configuration not found")
    screen = await screen_get(zone.get("screen_id"))
    if screen:
        _verify_org_access(screen, current_user, request, "zona ecranului")
    ok = await screen_zone_delete(zone_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Zone configuration not found")
    return {"message": "Zone configuration deleted"}

# ============ SCREEN SYNC ROUTES ============

@api_router.post("/screen-sync")
async def sync_screens(sync_data: ScreenSync, request: Request, current_user: User = Depends(require_admin)):
    sync_group = str(uuid.uuid4())
    target_org = get_user_org_id(current_user, request)

    if not sync_data.screen_ids:
        raise HTTPException(status_code=400, detail="No screens selected")

    # Verify EVERY screen in sync_data belongs to the caller's organization and to a single org
    screen_orgs = set()
    for sid in sync_data.screen_ids:
        s = await screen_get(sid)
        if not s:
            raise HTTPException(status_code=404, detail="Screen not found")
        s_org = _verify_org_access(s, current_user, request, "ecranul")
        screen_orgs.add(s_org)
    if len(screen_orgs) > 1:
        raise HTTPException(status_code=403, detail="Nu poți sincroniza ecrane din organizații diferite")
    group_org = next(iter(screen_orgs))

    leader_screen_id = sync_data.master_screen_id
    if leader_screen_id:
        master_check = await screen_get(leader_screen_id)
        if not master_check:
            raise HTTPException(status_code=404, detail="Leader screen not found")
        _verify_org_access(master_check, current_user, request, "ecranul lider")
        await _ensure_ref_same_org(screen_get, leader_screen_id, group_org, "Ecranul lider")

    if sync_data.content_id:
        if not sync_data.screen_ids:
            raise HTTPException(status_code=400, detail="No screens selected")
        leader_screen_id = sync_data.screen_ids[0]
        content = await content_get(sync_data.content_id)
        if not content:
            raise HTTPException(status_code=404, detail="Content not found")
        _verify_org_access(content, current_user, request, "conținutul")
        await _ensure_ref_same_org(content_get, sync_data.content_id, group_org, "Conținutul")

        await screen_zones_delete_by_screen(leader_screen_id)
        new_zone = {
            "id": str(uuid.uuid4()),
            "screen_id": leader_screen_id,
            "zone_id": "zone1",
            "content_type": "single_content",
            "content_id": sync_data.content_id
        }
        await screen_zone_insert(new_zone)

    if not leader_screen_id:
        if sync_data.screen_ids:
            leader_screen_id = sync_data.screen_ids[0]
        else:
            raise HTTPException(status_code=400, detail="No screens or master specified")

    master_screen = await screen_get(leader_screen_id)
    if not master_screen:
        raise HTTPException(status_code=404, detail="Leader screen not found")
    _verify_org_access(master_screen, current_user, request, "ecranul lider")
        
    tpl = master_screen.get("template_id")
    
    group_name = sync_data.group_name
    if not group_name:
        group_name = f"Group {sync_group[:8]}"

    creator_name = current_user.full_name or current_user.email
    created_at_str = datetime.now(timezone.utc).isoformat()

    if sync_data.sync_type == "simple":
        for sid in sync_data.screen_ids:
            await screen_update_sync(sid, sync_group, 0, tpl, "simple", group_name, sync_data.fit_mode, creator_name, created_at_str)
            
            if sid != leader_screen_id:
                master_zones = await screen_zones_list(leader_screen_id)
                await screen_zones_delete_by_screen(sid)
                for z in master_zones:
                    new_z = {**z, "id": str(uuid.uuid4()), "screen_id": sid}
                    await screen_zone_insert(new_z)
        
        if leader_screen_id in sync_data.screen_ids:
             await screen_update_sync(leader_screen_id, sync_group, 0, tpl, "simple", group_name, sync_data.fit_mode, creator_name, created_at_str)

    elif sync_data.sync_type == "cascade":
        for idx, sid in enumerate(sync_data.screen_ids):
            await screen_update_sync(sid, sync_group, idx, tpl, "cascade", group_name, sync_data.fit_mode, creator_name, created_at_str)
            if sid != leader_screen_id:
                master_zones = await screen_zones_list(leader_screen_id)
                await screen_zones_delete_by_screen(sid)
                for z in master_zones:
                    new_z = {**z, "id": str(uuid.uuid4()), "screen_id": sid}
                    await screen_zone_insert(new_z)
                    
    elif sync_data.sync_type == "matrix":
        actual_sync_type = "matrix"
        if sync_data.grid_cols and sync_data.grid_rows:
            actual_sync_type = f"matrix:{sync_data.grid_cols}x{sync_data.grid_rows}"
            
        for idx, sid in enumerate(sync_data.screen_ids):
            await screen_update_sync(sid, sync_group, idx, tpl, actual_sync_type, group_name, sync_data.fit_mode, creator_name, created_at_str)
            if sid != leader_screen_id:
                master_zones = await screen_zones_list(leader_screen_id)
                await screen_zones_delete_by_screen(sid)
                for z in master_zones:
                    new_z = {**z, "id": str(uuid.uuid4()), "screen_id": sid}
                    await screen_zone_insert(new_z)
                    
    return {"message": f"Screens synchronized with group {sync_group}", "sync_group": sync_group}

@api_router.get("/screen-sync/groups")
async def get_sync_groups(request: Request, current_user: User = Depends(get_current_user)):
    org_id = get_user_org_id(current_user, request)
    groups = await sync_groups_list(org_id=org_id)
    if current_user.role == "manager" and current_user.location_id:
        all_screens = await screens_list(org_id=org_id)
        manager_screen_ids = [s["id"] for s in all_screens if s["location_id"] == current_user.location_id]
        
        filtered_groups = []
        for g in groups:
            # Check if group['screen_ids'] subset of manager_screen_ids
            g_ids = g.get("screen_ids") or []
            if g_ids and all(sid in manager_screen_ids for sid in g_ids):
                filtered_groups.append(g)
        return filtered_groups
    return groups

@api_router.delete("/screen-sync/groups/{group_id}")
async def unsync_group(group_id: str, request: Request, current_user: User = Depends(require_admin)):
    group_screens = await screens_by_sync_group(group_id)
    if not group_screens:
        raise HTTPException(status_code=404, detail="Sync group not found")
    for s in group_screens:
        _verify_org_access(s, current_user, request, "grupul de sincronizare")
    
    for s in group_screens:
        await screen_update_sync(s["id"], None, 0, s.get("template_id"), "simple", None)
        await screen_zones_delete_by_screen(s["id"])
        
    return {"message": "Group unsynced"}

@api_router.put("/screen-sync/groups/{group_id}")
async def update_sync_group(group_id: str, data: ScreenSyncUpdate, request: Request, current_user: User = Depends(require_admin)):
    current_group_screens = await screens_by_sync_group(group_id)
    for s in current_group_screens:
        _verify_org_access(s, current_user, request, "grupul de sincronizare")
    org_id = get_user_org_id(current_user, request)

    # 1. Update Screen Selection if provided
    active_screen_ids = [s["id"] for s in current_group_screens]
    
    if data.screen_ids is not None:
        new_ids = data.screen_ids
        screen_orgs = { (s.get("organization_id") or "default_sushimaster") for s in current_group_screens }
        for sid in new_ids:
            sc = await screen_get(sid)
            if not sc:
                raise HTTPException(status_code=404, detail="Screen not found")
            s_org = _verify_org_access(sc, current_user, request, "ecranul")
            screen_orgs.add(s_org)
        if len(screen_orgs) > 1:
            raise HTTPException(status_code=403, detail="Nu poți include ecrane din organizații diferite")
        
        # Identify removed screens
        removed_ids = set(active_screen_ids) - set(new_ids)
        for rid in removed_ids:
            # Reset sync for removed screens
            await screen_update_sync(rid, None, 0, None, "simple", None)
            await screen_zones_delete_by_screen(rid)
            
        # Identify added or kept screens
        active_screen_ids = new_ids
        
    # Get the actual screen objects for the active set (tenant-scoped)
    all_screens = await screens_list(org_id=org_id)
    group_screens = []
    for sid in active_screen_ids:
        s = next((x for x in all_screens if x["id"] == sid), None)
        if s:
            _verify_org_access(s, current_user, request, "ecranul")
            group_screens.append(s)
            
    if not group_screens:
         return {"message": "Group updated (empty)"}

    # Determine leader
    leader = group_screens[0]
    leader_id = leader["id"]
    
    # Get properties
    existing_leader = current_group_screens[0] if current_group_screens else None
    
    # Determine new configuration
    # If data.sync_type is provided, use it. Else use existing.
    new_sync_type = data.sync_type if data.sync_type else (existing_leader.get("sync_type", "simple") if existing_leader else "simple")
    
    # Handle Matrix Grid dimensions
    # If switching to Matrix or updating Matrix, check for grid cols/rows
    if new_sync_type == "matrix":
        # Extract existing dims if available
        # existing sync_type might be "matrix:2x2"
        existing_raw_type = existing_leader.get("sync_type", "") if existing_leader else ""
        existing_cols = 2
        existing_rows = 1
        if "matrix:" in existing_raw_type:
            try:
                dims = existing_raw_type.split(":")[1].split("x")
                existing_cols = int(dims[0])
                existing_rows = int(dims[1])
            except:
                pass
        
        # Prefer new data, fallback to existing
        cols = data.grid_cols if data.grid_cols else existing_cols
        rows = data.grid_rows if data.grid_rows else existing_rows
        
        # Construct actual sync type string
        final_sync_type = f"matrix:{cols}x{rows}"
    else:
        final_sync_type = new_sync_type

    current_template_id = existing_leader.get("template_id") if existing_leader else None
    current_group_name = data.group_name if data.group_name is not None else (existing_leader.get("sync_group_name") if existing_leader else f"Group {group_id[:8]}")

    # 2. Update Group Name & Sync Config
    for idx, s in enumerate(group_screens):
        await screen_update_sync(
            s["id"], 
            group_id, 
            idx, 
            current_template_id, 
            final_sync_type, 
            current_group_name,
            data.fit_mode if data.fit_mode is not None else s.get("sync_fit_mode", "cover")
        )

    # 3. Update Content
    if data.content_id:
        content = await content_get(data.content_id)
        if not content:
            raise HTTPException(status_code=404, detail="Content not found")
        _verify_org_access(content, current_user, request, "conținutul")
        leader_org = leader.get("organization_id") or "default_sushimaster"
        await _ensure_ref_same_org(content_get, data.content_id, leader_org, "Conținutul")
            
        await screen_zones_delete_by_screen(leader_id)
        new_zone = {
            "id": str(uuid.uuid4()),
            "screen_id": leader_id,
            "zone_id": "zone1",
            "content_type": "single_content",
            "content_id": data.content_id
        }
        await screen_zone_insert(new_zone)
        
        master_zones = [new_zone]
        for s in group_screens:
            if s["id"] == leader_id:
                continue
                
            await screen_zones_delete_by_screen(s["id"])
            for z in master_zones:
                new_z = {**z, "id": str(uuid.uuid4()), "screen_id": s["id"]}
                await screen_zone_insert(new_z)
                
    elif data.screen_ids is not None and existing_leader:
         # Sync content from old leader to new screens if content_id wasn't changed
         src_zones = await screen_zones_list(existing_leader["id"])
         if src_zones:
             for s in group_screens:
                 await screen_zones_delete_by_screen(s["id"])
                 for z in src_zones:
                     new_z = {**z, "id": str(uuid.uuid4()), "screen_id": s["id"]}
                     await screen_zone_insert(new_z)
                
    return {"message": "Group updated"}

# ============ PUBLIC DISPLAY ROUTES ============

def _parse_playlist_dt(val: Any) -> Optional[datetime]:
    if not val:
        return None
    from zoneinfo import ZoneInfo
    ro_tz = ZoneInfo("Europe/Bucharest")
    if isinstance(val, datetime):
        return val.replace(tzinfo=ro_tz) if val.tzinfo is None else val.astimezone(ro_tz)
    if isinstance(val, str):
        try:
            s = val.strip()
            if s.endswith("Z"):
                s = s[:-1] + "+00:00"
            dt = datetime.fromisoformat(s)
            return dt.replace(tzinfo=ro_tz) if dt.tzinfo is None else dt.astimezone(ro_tz)
        except Exception:
            return None
    return None


def _is_playlist_currently_active(playlist: Dict[str, Any]) -> bool:
    if not playlist:
        return False
    if playlist.get("status") == "inactive":
        return False
    if not playlist.get("is_scheduled"):
        return True
    from zoneinfo import ZoneInfo
    now_ro = datetime.now(ZoneInfo("Europe/Bucharest"))
    start_dt = _parse_playlist_dt(playlist.get("start_at"))
    end_dt = _parse_playlist_dt(playlist.get("end_at"))
    if start_dt and now_ro < start_dt:
        return False
    if end_dt and now_ro > end_dt:
        return False
    return True


async def _enrich_playlist_items(playlist: Dict[str, Any]) -> Dict[str, Any]:
    raw_items = playlist.get("items") or []
    c_ids = [it.get("content_id") for it in raw_items if it.get("content_id")]
    c_map = await content_get_many(c_ids)
    items = []
    for it in raw_items:
        c = c_map.get(it.get("content_id"))
        if c:
            item_dur = it.get("duration") or it.get("duration_override") or c.get("duration") or 10
            items.append({**c, "duration": item_dur, "duration_override": item_dur})
    return {**playlist, "content_items": items}


@api_router.get("/display/{slug}")
async def get_display_data(slug: str, security_code: Optional[str] = None):
    screen = await screen_get_by_slug(slug)
    if not screen:
        raise HTTPException(status_code=404, detail="Screen not found")
    location = await location_get(screen["location_id"]) if screen.get("location_id") else None
    if location and location.get("security_code"):
        if not security_code or security_code != location["security_code"]:
            raise HTTPException(status_code=403, detail="Security code required")


    # Get template from predefined list
    available_templates = get_predefined_templates()
    template = next((t for t in available_templates if t["id"] == screen.get("template_id")), None) if screen.get("template_id") else None
    
    # CRITICAL FIX: If template lookup fails but we have zones_config, construct a fallback template
    # This ensures the frontend always has zone definitions to render
    zones_config = await screen_zones_list(screen["id"])
    if not template and zones_config:
        logger.warning(f"Template '{screen.get('template_id')}' not found for screen {slug}, constructing fallback from zones_config")
        # Build a synthetic template from the zones_config
        template = {
            "id": screen.get("template_id", "custom"),
            "name": "Custom Layout",
            "description": "Dynamically generated from zone configuration",
            "zones": []
        }
        # Map zones_config to template zones with default positioning
        for idx, zc in enumerate(zones_config):
            zone_id = zc.get("zone_id", f"zone{idx+1}")
            # Try to infer positioning from common patterns
            if len(zones_config) == 1:
                # Single zone = fullscreen
                template["zones"].append({"id": zone_id, "name": "Main", "x": 0, "y": 0, "width": 100, "height": 100, "type": "content"})
            elif len(zones_config) == 2:
                # Two zones = sidebar (70/30 split)
                if idx == 0:
                    template["zones"].append({"id": zone_id, "name": "Main", "x": 0, "y": 0, "width": 70, "height": 100, "type": "content"})
                else:
                    template["zones"].append({"id": zone_id, "name": "Sidebar", "x": 70, "y": 0, "width": 30, "height": 100, "type": "content"})
            else:
                # Multiple zones = grid layout
                cols = 2
                rows = (len(zones_config) + 1) // 2
                row = idx // cols
                col = idx % cols
                width = 100 // cols
                height = 100 // rows
                template["zones"].append({
                    "id": zone_id,
                    "name": f"Zone {idx+1}",
                    "x": col * width,
                    "y": row * height,
                    "width": width,
                    "height": height,
                    "type": "content"
                })
    

    for zc in zones_config:
        if zc.get("content_type") == "digital_menu" and zc.get("digital_menu_id"):
            menu = await digital_menu_get(zc["digital_menu_id"])
            if menu:
                products = []
                for pid in menu.get("selected_products") or []:
                    p = await product_get(pid)
                    if p:
                        products.append(p)
                cat_prods = await products_by_category(menu.get("selected_categories") or [])
                products.extend(cat_prods)
                menu = {**menu, "products": products}
                zc["digital_menu"] = menu
        elif zc.get("content_type") == "playlist" and zc.get("playlist_id"):
            playlist = await playlist_get(zc["playlist_id"])
            if playlist and _is_playlist_currently_active(playlist):
                zc["playlist"] = await _enrich_playlist_items(playlist)
            else:
                zc["playlist"] = None
        elif zc.get("content_type") == "single_content" and zc.get("content_id"):
            c = await content_get(zc["content_id"])
            if c:
                zc["content"] = c
    
    # ============ SCHEDULED PLAYLIST OVERRIDE (start_at / end_at) ============
    try:
        screen_id_str = str(screen["id"])
        sched_playlists = await playlists_scheduled_active()
        matching_sched = []
        for sp in sched_playlists:
            sp_screens = [str(sid) for sid in (sp.get("screen_ids") or [])]
            if screen_id_str in sp_screens and _is_playlist_currently_active(sp):
                matching_sched.append(sp)
        if matching_sched:
            # Prioritize playlists with an explicit end_at window, then latest start_at
            matching_sched.sort(
                key=lambda x: (
                    1 if x.get("end_at") else 0,
                    str(x.get("start_at") or ""),
                    str(x.get("created_at") or "")
                ),
                reverse=True
            )
            chosen_sp = matching_sched[0]
            current_pid = zones_config[0].get("playlist_id") if zones_config else None
            has_active_zone_pl = bool(zones_config and zones_config[0].get("playlist"))
            if chosen_sp["id"] != current_pid or not has_active_zone_pl:
                enriched_sp = await _enrich_playlist_items(chosen_sp)
                fit_m = zones_config[0].get("fit_mode", "cover") if zones_config else "cover"
                zones_config = [{
                    "zone_id": "zone1",
                    "content_type": "playlist",
                    "playlist_id": chosen_sp["id"],
                    "fit_mode": fit_m,
                    "playlist": enriched_sp
                }]
    except Exception as e:
        logger.warning(f"Scheduled playlist check failed for screen {slug}: {e}")
    
    # Get sync group info if applicable
    sync_info = None
    if screen.get("sync_group"):
        group_screens = await screens_by_sync_group(screen["sync_group"])
        sync_info = {
            "group_id": screen["sync_group"],
            "total_screens": len(group_screens),
            "sync_type": screen.get("sync_type", "simple"),
            "my_index": screen.get("cascade_offset", 0),
            "fit_mode": screen.get("sync_fit_mode", "cover"),
            "screens": [{"id": s["id"], "index": s.get("cascade_offset", 0)} for s in group_screens]
        }
        
        # Parse grid dims if matrix
        st = screen.get("sync_type", "")
        if st and st.startswith("matrix:"):
            try:
                dims = st.split(":")[1].split("x")
                sync_info["grid_cols"] = int(dims[0])
                sync_info["grid_rows"] = int(dims[1])
            except:
                pass
    
    # ============ HAPPY HOUR OVERRIDE ============
    happy_hour_override = None
    try:
        active_happy_hours = await happy_hours_active_now()
        screen_id = screen["id"]
        for hh in active_happy_hours:
            hh_screen_ids = hh.get("screen_ids") or []
            if screen_id in hh_screen_ids:
                # This screen has an active happy hour — override zones_config
                override_zones = []
                if hh.get("content_type") == "playlist" and hh.get("playlist_id"):
                    playlist = await playlist_get(hh["playlist_id"])
                    if playlist:
                        playlist = await _enrich_playlist_items(playlist)
                        override_zones.append({
                            "zone_id": "zone1",
                            "content_type": "playlist",
                            "playlist_id": hh["playlist_id"],
                            "playlist": playlist
                        })
                elif hh.get("content_id"):
                    content = await content_get(hh["content_id"])
                    if content:
                        override_zones.append({
                            "zone_id": "zone1",
                            "content_type": "single_content",
                            "content_id": hh["content_id"],
                            "content": content
                        })
                
                if override_zones:
                    zones_config = override_zones
                    happy_hour_override = {
                        "id": str(hh.get("id", "")),
                        "name": hh.get("name", "Happy Hour"),
                        "start_time": str(hh.get("start_time", "")),
                        "end_time": str(hh.get("end_time", ""))
                    }
                    # Use fullscreen template for happy hour
                    template = {
                        "id": "happy-hour-override",
                        "name": "Happy Hour",
                        "zones": [{"id": "zone1", "name": "Main", "x": 0, "y": 0, "width": 100, "height": 100, "type": "content"}]
                    }
                break
    except Exception as e:
        logger.warning(f"Happy hour check failed for screen {slug}: {e}")
    
    # Enrich screen with brand logo_url if logo overlay enabled
    if screen.get("logo_enabled") and screen.get("logo_brand_id"):
        logo_brand = await brand_get(screen["logo_brand_id"])
        if logo_brand and logo_brand.get("logo_url"):
            screen["logo_url"] = logo_brand["logo_url"]

    return {
        "screen": screen, 
        "template": template, 
        "zones_config": zones_config, 
        "sync_info": sync_info,
        "happy_hour_active": happy_hour_override,
        "server_time_ms": int(datetime.now(timezone.utc).timestamp() * 1000)
    }


@api_router.get("/msx/slideshow/{slug}")
async def get_msx_slideshow(slug: str, security_code: Optional[str] = None):
    """Return active slides in Media Station X native slideshow JSON format."""
    data = await get_display_data(slug, security_code=security_code)
    screen = data.get("screen") or {}
    msx_items = []
    for z in data.get("zones_config") or []:
        pl = z.get("playlist") or {}
        for item in pl.get("content_items") or []:
            url = item.get("file_url")
            if not url:
                continue
            item_type = item.get("type") or "image"
            dur = int(item.get("duration_override") or item.get("duration") or 10)
            msx_items.append({
                "type": "default",
                "layout": "0,0,12,6",
                "image": url,
                "imageFiller": "cover",
                "title": item.get("title") or screen.get("name") or slug,
                "playerLabel": item.get("title") or screen.get("name") or slug,
                "duration": max(4, dur),
                "action": f"video:{url}" if item_type == "video" else "image:context",
            })
        single = z.get("content") or {}
        if single.get("file_url"):
            url = single["file_url"]
            dur = int(single.get("duration") or 10)
            msx_items.append({
                "type": "default",
                "layout": "0,0,12,6",
                "image": url,
                "imageFiller": "cover",
                "title": single.get("title") or screen.get("name") or slug,
                "playerLabel": single.get("title") or screen.get("name") or slug,
                "duration": max(4, dur),
                "action": f"video:{url}" if single.get("type") == "video" else "image:context",
            })
    return {
        "type": "pages",
        "headline": screen.get("name") or slug,
        "template": {
            "type": "default",
            "layout": "0,0,12,6",
            "imageFiller": "cover",
            "action": "image:context",
        },
        "items": msx_items,
    }


# ============ DEDICATED BRASOV ANTI-STANDBY H.264 VIDEO ENGINE ============
# Generates a single looping 1080p H.264+AAC MP4 per playlist hash so consumer LG webOS 6.0 TVs
# use hardware VDEC playback (suppressing screensaver/idle sleep) with zero repeated egress.
BV_RENDER_DIR = Path(tempfile.gettempdir()) / "tv_bv_renders"
BV_RENDER_DIR.mkdir(parents=True, exist_ok=True)
_BV_VIDEO_CACHE: Dict[str, Dict[str, Any]] = {}
_BV_GLOBAL_RENDER_LOCK = asyncio.Lock()


def _bv_resolve_source_image_sync(url: str) -> bytes:
    clean_url = (url or "").strip()
    # Read locally stored upload files directly without HTTP overhead when applicable
    if "/api/uploads/" in clean_url:
        rel = clean_url.split("/api/uploads/", 1)[1].split("?", 1)[0].lstrip("/")
        local_src = UPLOAD_DIR / rel
        if local_src.exists() and local_src.is_file():
            return local_src.read_bytes()

    cache_key = hashlib.sha256(clean_url.encode("utf-8")).hexdigest()[:20]
    src_cache = BV_RENDER_DIR / f"src_{cache_key}.bin"
    if src_cache.exists() and src_cache.stat().st_size > 100:
        return src_cache.read_bytes()

    # Keep total source cache bounded
    existing_srcs = sorted(BV_RENDER_DIR.glob("src_*.bin"), key=lambda p: p.stat().st_mtime)
    while len(existing_srcs) >= 24:
        old_p = existing_srcs.pop(0)
        try:
            old_p.unlink()
        except Exception:
            pass

    req = urllib.request.Request(clean_url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=25) as r:
        data = r.read()
    if len(data) < 100:
        raise RuntimeError(f"Downloaded image too small: {len(data)} bytes")
    try:
        src_cache.write_bytes(data)
    except Exception:
        pass
    return data


def _bv_prepare_slide_jpeg(raw_bytes: bytes, dest_path: Path, orientation: str, fit_mode: str) -> None:
    from io import BytesIO
    rot_deg = 0
    try:
        rot_deg = int(str(orientation or "0")) % 360
    except Exception:
        rot_deg = 0

    tw, th = (1080, 1920) if rot_deg in (90, 270) else (1920, 1080)
    with Image.open(BytesIO(raw_bytes)) as img:
        img = img.convert("RGB")
        sw, sh = img.size
        if sw <= 0 or sh <= 0:
            raise RuntimeError("Invalid image dimensions")

        if fit_mode == "contain":
            scale = min(tw / sw, th / sh)
            nw, nh = max(1, int(round(sw * scale))), max(1, int(round(sh * scale)))
            resized = img.resize((nw, nh), Image.Resampling.LANCZOS)
            canvas = Image.new("RGB", (tw, th), (0, 0, 0))
            canvas.paste(resized, ((tw - nw) // 2, (th - nh) // 2))
        else:
            scale = max(tw / sw, th / sh)
            nw, nh = max(tw, int(round(sw * scale))), max(th, int(round(sh * scale)))
            resized = img.resize((nw, nh), Image.Resampling.LANCZOS)
            left = (nw - tw) // 2
            top = (nh - th) // 2
            canvas = resized.crop((left, top, left + tw, top + th))

        if rot_deg == 90:
            canvas = canvas.rotate(-90, expand=True)
        elif rot_deg == 180:
            canvas = canvas.rotate(-180, expand=True)
        elif rot_deg == 270:
            canvas = canvas.rotate(-270, expand=True)

        canvas.save(dest_path, "JPEG", quality=92, optimize=True)


def _bv_build_mp4_sync(
    slug: str,
    render_hash: str,
    slides: List[Dict[str, Any]],
    orientation: str,
    fit_mode: str,
    out_mp4: Path,
) -> None:
    import imageio_ffmpeg

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    total_dur = sum(int(s["duration"]) for s in slides)
    with tempfile.TemporaryDirectory() as td:
        td_path = Path(td)
        concat_entries: List[str] = []

        def _encode_unit(jpg_path: Path, unit_sec: int, out_seg: Path) -> None:
            gop = str(max(24, unit_sec * 24))
            subprocess.run(
                [
                    ffmpeg_exe, "-y", "-threads", "1", "-filter_threads", "1", "-filter_complex_threads", "1",
                    "-loop", "1", "-framerate", "24", "-t", str(unit_sec), "-i", str(jpg_path),
                    "-r", "24", "-c:v", "libx264", "-preset", "ultrafast", "-tune", "stillimage",
                    "-x264-params", "threads=1:rc-lookahead=0:sync-lookahead=0:ref=1:bframes=0:scenecut=0",
                    "-profile:v", "main", "-level", "4.1", "-crf", "24", "-pix_fmt", "yuv420p",
                    "-g", gop, "-video_track_timescale", "24000",
                    str(out_seg),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
            )

        for idx, slide in enumerate(slides):
            raw = _bv_resolve_source_image_sync(slide["file_url"])
            jpg = td_path / f"slide_{idx}.jpg"
            _bv_prepare_slide_jpeg(raw, jpg, orientation, fit_mode)
            dur = max(4, int(slide["duration"]))
            if dur <= 12:
                seg = td_path / f"seg_{idx}_u{dur}.mp4"
                _encode_unit(jpg, dur, seg)
                concat_entries.append(f"file '{seg}'")
            else:
                q, rem = divmod(dur, 10)
                seg10 = td_path / f"seg_{idx}_u10.mp4"
                _encode_unit(jpg, 10, seg10)
                concat_entries.extend([f"file '{seg10}'"] * q)
                if rem > 0:
                    segr = td_path / f"seg_{idx}_u{rem}.mp4"
                    _encode_unit(jpg, rem, segr)
                    concat_entries.append(f"file '{segr}'")

        concat_file = td_path / "concat.txt"
        concat_file.write_text("\n".join(concat_entries), encoding="utf-8")
        tmp_out = td_path / "final.mp4"
        subprocess.run(
            [
                ffmpeg_exe, "-y", "-threads", "1",
                "-f", "concat", "-safe", "0", "-i", str(concat_file),
                "-f", "lavfi", "-t", str(total_dur), "-i", "anullsrc=r=44100:cl=stereo",
                "-shortest", "-c:v", "copy", "-c:a", "aac", "-b:a", "32k",
                "-movflags", "+faststart", str(tmp_out),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        shutil.move(str(tmp_out), str(out_mp4))


async def _ensure_bv_playlist_video(slug: str) -> Dict[str, Any]:
    safe_slug = re.sub(r"[^a-zA-Z0-9_-]", "", slug or "")
    if not safe_slug:
        raise HTTPException(status_code=400, detail="Invalid slug")

    data = await get_display_data(safe_slug)
    screen = data.get("screen") or {}
    zones = data.get("zones_config") or []
    z0 = zones[0] if zones else {}
    orientation = str(screen.get("orientation") or "0")
    fit_mode = str(z0.get("fit_mode") or "cover")
    has_web_effects = False

    raw_slides: List[Dict[str, Any]] = []
    playlist_name = ""
    for z in zones:
        pl = z.get("playlist") or {}
        if pl.get("content_items"):
            playlist_name = playlist_name or pl.get("name") or ""
            for ci in pl["content_items"]:
                if (ci.get("type") or "").lower() != "image" or not ci.get("file_url"):
                    return {"mode": "slideshow", "reason": "non_image_item", "slug": safe_slug}
                raw_slides.append({
                    "id": ci.get("id") or ci.get("content_id") or "",
                    "title": ci.get("title") or "Slide",
                    "file_url": ci["file_url"],
                    "thumbnail_url": ci.get("thumbnail_url") or ci["file_url"],
                    "duration": max(4, int(ci.get("duration_override") or ci.get("duration") or 10)),
                })
        single = z.get("content") or {}
        if single.get("file_url"):
            if (single.get("type") or "").lower() != "image":
                return {"mode": "slideshow", "reason": "non_image_single", "slug": safe_slug}
            playlist_name = playlist_name or single.get("title") or ""
            raw_slides.append({
                "id": single.get("id") or z.get("content_id") or "",
                "title": single.get("title") or "Slide",
                "file_url": single["file_url"],
                "thumbnail_url": single.get("thumbnail_url") or single["file_url"],
                "duration": max(4, int(single.get("duration") or 10)),
            })

    if not raw_slides or len(raw_slides) > 20:
        return {"mode": "slideshow", "reason": "empty_or_too_many", "slug": safe_slug}

    # Build deterministic timeline metadata for instant slide tracking & jump_slide
    timeline: List[Dict[str, Any]] = []
    acc = 0
    for idx, s in enumerate(raw_slides):
        dur = int(s["duration"])
        timeline.append({
            "index": idx,
            "id": s["id"],
            "title": s["title"],
            "file_url": s["file_url"],
            "thumbnail_url": s["thumbnail_url"],
            "duration": dur,
            "start_sec": acc,
            "end_sec": acc + dur,
        })
        acc += dur

    spec_payload = {
        "slides": [(s["file_url"], s["duration"]) for s in raw_slides],
        "orientation": orientation,
        "fit_mode": fit_mode,
        "ver": 3,
    }
    render_hash = hashlib.sha256(json.dumps(spec_payload, sort_keys=True).encode("utf-8")).hexdigest()[:16]
    r2_key = f"tv-bv-renders/{safe_slug}_{render_hash}.mp4"
    local_filename = f"{safe_slug}_{render_hash}.mp4"
    local_mp4 = BV_RENDER_DIR / local_filename

    # 1. Fast path: in-memory server cache hit (0 network calls, 0 CPU)
    cached = _BV_VIDEO_CACHE.get(safe_slug)
    if cached and cached.get("hash") == render_hash:
        return {
            **cached,
            "slides": timeline,
            "playlist_name": playlist_name or screen.get("name") or safe_slug,
            "has_web_effects": has_web_effects,
        }

    # 2. Check Cloudflare R2 head_object or render strictly once under global lock
    async with _BV_GLOBAL_RENDER_LOCK:
        cached = _BV_VIDEO_CACHE.get(safe_slug)
        if cached and cached.get("hash") == render_hash:
            return {
                **cached,
                "slides": timeline,
                "playlist_name": playlist_name or screen.get("name") or safe_slug,
                "has_web_effects": has_web_effects,
            }

        use_r2 = bool(s3_client and R2_PUBLIC_URL)
        r2_exists = False
        if use_r2:
            def _head_r2():
                try:
                    s3_client.head_object(Bucket=R2_BUCKET_NAME, Key=r2_key)
                    return True
                except Exception:
                    return False
            r2_exists = await asyncio.to_thread(_head_r2)

        if not r2_exists and not (local_mp4.exists() and local_mp4.stat().st_size > 10000):
            try:
                await asyncio.to_thread(
                    _bv_build_mp4_sync,
                    safe_slug,
                    render_hash,
                    raw_slides,
                    orientation,
                    fit_mode,
                    local_mp4,
                )
            except Exception as e:
                logger.error(f"[TV-BV Video] MP4 render failed for {safe_slug}: {e}")
                return {"mode": "slideshow", "reason": f"render_error: {e}", "slug": safe_slug}

            if use_r2:
                def _upload_and_prune():
                    body_bytes = local_mp4.read_bytes()
                    s3_client.put_object(
                        Bucket=R2_BUCKET_NAME,
                        Key=r2_key,
                        Body=body_bytes,
                        ContentType="video/mp4",
                        CacheControl="public, max-age=31536000, immutable",
                    )
                    # Clean older rendered MP4 versions for this screen from R2
                    try:
                        listed = s3_client.list_objects_v2(Bucket=R2_BUCKET_NAME, Prefix=f"tv-bv-renders/{safe_slug}_")
                        for obj in listed.get("Contents") or []:
                            k = obj.get("Key")
                            if k and k != r2_key:
                                s3_client.delete_object(Bucket=R2_BUCKET_NAME, Key=k)
                    except Exception:
                        pass
                    try:
                        local_mp4.unlink()
                    except Exception:
                        pass
                await asyncio.to_thread(_upload_and_prune)
                r2_exists = True
            else:
                # Prune old local renders when running without R2
                for old_f in BV_RENDER_DIR.glob(f"{safe_slug}_*.mp4"):
                    if old_f != local_mp4:
                        try:
                            old_f.unlink()
                        except Exception:
                            pass

        if use_r2 and r2_exists:
            video_url = f"/supabase-media/{r2_key}"
            direct_video_url = f"{R2_PUBLIC_URL}/{r2_key}"
        else:
            video_url = f"/api/tv-bv/local-video/{local_filename}"
            direct_video_url = video_url

        result = {
            "mode": "mp4",
            "slug": safe_slug,
            "hash": render_hash,
            "video_url": video_url,
            "direct_video_url": direct_video_url,
            "duration": acc,
            "playlist_name": playlist_name or screen.get("name") or safe_slug,
            "slides": timeline,
            "has_web_effects": has_web_effects,
        }
        _BV_VIDEO_CACHE[safe_slug] = result
        return result


@api_router.get("/tv-bv/playlist-video/{slug}")
async def get_bv_playlist_video(slug: str):
    """Return cached 1080p H.264+AAC MP4 URL + slide timeline for Brasov screens."""
    return await _ensure_bv_playlist_video(slug)


@api_router.get("/tv-bv/local-video/{filename}")
async def serve_bv_local_video(filename: str):
    if not re.fullmatch(r"[a-zA-Z0-9_-]+\.mp4", filename or ""):
        raise HTTPException(status_code=400, detail="Invalid filename")
    path = BV_RENDER_DIR / filename
    if not path.exists() or not path.is_file():
        raise HTTPException(status_code=404, detail="Video not found")
    return FileResponse(
        path,
        media_type="video/mp4",
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


@api_router.get("/tv-bv/msx-video/{slug}.mp4")
async def redirect_bv_msx_native_video(slug: str, request: Request):
    """Record heartbeat when MSX fetches native video and redirect straight to R2 zero-egress MP4."""
    info = await _ensure_bv_playlist_video(slug)
    if info.get("mode") != "mp4":
        raise HTTPException(status_code=404, detail="Playlist cannot be rendered as pure MP4")
    screen = await screen_get_by_slug(slug)
    if screen:
        await screen_update_heartbeat(
            screen["id"],
            "online",
            datetime.now(timezone.utc),
            client_app="Media Station X (Video Nativ)",
            client_info={
                "active_playlist": info.get("playlist_name") or "Video Nativ",
                "active_slide_title": f"Video Loop ({len(info.get('slides') or [])} slide-uri)",
                "slides_total": len(info.get("slides") or []),
                "msx_mode": True,
            },
        )
    target = info.get("direct_video_url") or info.get("video_url")
    if target and target.startswith("/"):
        base = str(request.base_url).rstrip("/")
        target = f"{base}{target}"
    return RedirectResponse(url=target, status_code=307)



@api_router.get("/dashboard/stats")
async def get_dashboard_stats(request: Request, current_user: User = Depends(get_current_user)):
    org_id = get_user_org_id(current_user, request)
    location_id = current_user.location_id if current_user.role == "manager" else None
    
    return {
        "locations": await locations_count(location_id, org_id=org_id),
        "screens": await screens_count(location_id, org_id=org_id),
        "online_screens": await screens_count_online(location_id, org_id=org_id),
        "products": await products_count(org_id=org_id),
        "content": await content_count(org_id=org_id),
    }

# ============ AUDIO HELPERS ============
STORAGE_BUCKET_AUDIO = "audio"

async def upload_audio_to_supabase(file_bytes: bytes, file_path: str, content_type: str) -> str:
    """Upload audio file to Supabase Storage 'audio' bucket and return public URL"""
    if not supabase:
        raise HTTPException(status_code=500, detail="Supabase not configured")
    try:
        supabase.storage.from_(STORAGE_BUCKET_AUDIO).upload(
            file_path,
            file_bytes,
            {"content-type": content_type, "upsert": "true"}
        )
        return supabase.storage.from_(STORAGE_BUCKET_AUDIO).get_public_url(file_path)
    except Exception as e:
        print(f"Supabase audio upload error: {e}")
        raise HTTPException(status_code=500, detail=f"Storage upload failed: {str(e)}")

async def delete_audio_from_supabase(file_path: str):
    if not supabase: return
    try:
        supabase.storage.from_(STORAGE_BUCKET_AUDIO).remove([file_path])
    except Exception as e:
        print(f"Supabase audio delete error: {e}")

# ============ AUDIO MODELS ============
class AudioPlaylistCreate(BaseModel):
    name: str
    location_id: Optional[str] = None
    ad_frequency: Optional[int] = 3
    description: Optional[str] = None

class AudioPlaylist(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    location_id: Optional[str] = None
    ad_frequency: int = 3
    description: Optional[str] = None
    organization_id: str = "default_sushimaster"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    location_name: Optional[str] = None

# ============ AUDIO ROUTES ============

@api_router.post("/audio/playlists", response_model=AudioPlaylist)
async def create_audio_playlist_endpoint(data: AudioPlaylistCreate, request: Request, current_user: User = Depends(require_admin)):
    payload = data.model_dump()
    target_org = get_user_create_org_id(current_user, request)
    if payload.get("location_id"):
        await _ensure_ref_same_org(location_get, payload["location_id"], target_org, "Locația")
    payload["organization_id"] = target_org
    playlist = AudioPlaylist(**payload)
    await audio_playlist_create(playlist.model_dump())
    return playlist

@api_router.get("/audio/playlists", response_model=List[AudioPlaylist])
async def list_audio_playlists(request: Request, current_user: User = Depends(get_current_user)):
    org_id = get_user_org_id(current_user, request)
    return await audio_playlists_list(org_id=org_id)

@api_router.get("/audio/playlists/{id}")
async def get_audio_playlist_details(id: str, request: Request, current_user: User = Depends(get_current_user)):
    pl = await audio_playlist_get(id)
    if not pl:
        raise HTTPException(status_code=404, detail="Playlist not found")
    _verify_org_access(pl, current_user, request, "playlist-ul audio")
    tracks = await audio_tracks_by_playlist(id)
    pl["tracks"] = tracks
    return pl

@api_router.put("/audio/playlists/{id}")
async def update_audio_playlist_endpoint(id: str, data: AudioPlaylistCreate, request: Request, current_user: User = Depends(require_admin)):
    existing = await audio_playlist_get(id)
    if not existing:
        raise HTTPException(status_code=404, detail="Playlist not found")
    res_org = _verify_org_access(existing, current_user, request, "playlist-ul audio")
    payload = data.model_dump()
    if payload.get("location_id"):
        await _ensure_ref_same_org(location_get, payload["location_id"], existing.get("organization_id") or res_org, "Locația")
    await audio_playlist_update(id, payload)
    return {"message": "Updated"}

@api_router.delete("/audio/playlists/{id}")
async def delete_audio_playlist_endpoint(id: str, request: Request, current_user: User = Depends(require_admin)):
    existing = await audio_playlist_get(id)
    if not existing:
        raise HTTPException(status_code=404, detail="Playlist not found")
    _verify_org_access(existing, current_user, request, "playlist-ul audio")
    tracks = await audio_tracks_by_playlist(id)
    for track in tracks:
        url = track.get("url", "")
        if "supabase" in url and "/audio/" in url:
            try:
                path = url.split("/audio/")[1]
                await delete_audio_from_supabase(path)
            except:
                pass
    ok = await audio_playlist_delete(id)
    if not ok:
        raise HTTPException(status_code=404, detail="Playlist not found")
    return {"message": "Playlist deleted"}

@api_router.post("/audio/upload")
async def upload_audio_track_endpoint(
    request: Request,
    playlist_id: str = Form(...),
    title: str = Form(...),
    type: str = Form("music"), # music / ad
    file: UploadFile = File(None),
    youtube_url: str = Form(None),
    current_user: User = Depends(require_admin)
):
    pl = await audio_playlist_get(playlist_id)
    if not pl:
        raise HTTPException(status_code=404, detail="Playlist not found")
    pl_org = _verify_org_access(pl, current_user, request, "playlist-ul audio")
    
    track_id = str(uuid.uuid4())
    final_url = ""
    source_type = "file"
    duration = 0
    
    if youtube_url and len(youtube_url) > 5:
        final_url = _validate_external_url(youtube_url)
        source_type = "youtube"
    elif file:
        file_ext = Path(file.filename).suffix.lower() or ".mp3"
        unique_filename = f"{pl_org}/audio/{uuid.uuid4()}{file_ext}"
        try:
            file_bytes = await file.read()
            final_url = await upload_audio_to_supabase(file_bytes, unique_filename, file.content_type or "audio/mpeg")
        except Exception as e:
             raise HTTPException(status_code=500, detail=f"Upload failed: {e}")
    else:
        raise HTTPException(status_code=400, detail="Must provide file or YouTube URL")

    track_data = {
        "id": track_id,
        "playlist_id": playlist_id,
        "title": title,
        "url": final_url,
        "type": type,
        "source_type": source_type,
        "duration": duration,
        "position": 0,
        "created_at": datetime.now(timezone.utc)
    }
    await audio_track_insert(track_data)
    return track_data

@api_router.delete("/audio/tracks/{track_id}")
async def delete_audio_track_endpoint(track_id: str, request: Request, current_user: User = Depends(require_admin)):
    track = await audio_track_get(track_id)
    if not track:
        raise HTTPException(status_code=404, detail="Track not found")
    pl = await audio_playlist_get(track.get("playlist_id"))
    if pl:
        _verify_org_access(pl, current_user, request, "piesa audio")
    ok = await audio_track_delete(track_id)
    if not ok:
         raise HTTPException(status_code=404, detail="Track not found")
    return {"message": "Track deleted"}

@api_router.get("/public/audio-player/{playlist_id}")
async def get_public_player_data(playlist_id: str):
    pl = await audio_playlist_get(playlist_id)
    if not pl:
        raise HTTPException(status_code=404, detail="Playlist not found")
    tracks = await audio_tracks_by_playlist(playlist_id)
    return {"playlist": pl, "tracks": tracks}



# FINAL DEBUG Wed Feb 11 16:00:00 2026
# TRACEBACK ENABLED BUILD
# Happy Hour API Endpoints

@api_router.get("/happy-hours")
async def get_happy_hours(request: Request, current_user: dict = Depends(get_current_user)):
    """Get all happy hour schedules"""
    org_id = get_user_org_id(current_user, request)
    schedules = await happy_hour_list(org_id=org_id)
    return schedules

@api_router.get("/happy-hours/active")
async def get_active_happy_hours():
    """Get currently active happy hour schedules (public endpoint)"""
    schedules = await happy_hours_active_now()
    return schedules

@api_router.get("/happy-hours/{schedule_id}")
async def get_happy_hour(schedule_id: str, request: Request, current_user: User = Depends(get_current_user)):
    """Get a single happy hour schedule"""
    schedule = await happy_hour_get(schedule_id)
    if not schedule:
        raise HTTPException(status_code=404, detail="Happy hour schedule not found")
    _verify_org_access(schedule, current_user, request, "programul Happy Hour")
    return schedule

@api_router.post("/happy-hours")
async def create_happy_hour(data: dict, request: Request, current_user: User = Depends(get_current_user)):
    """Create a new happy hour schedule"""
    if current_user.role not in ["super_admin", "admin"] and not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Admin access required")
    
    target_org = get_user_create_org_id(current_user, request, data.get("organization_id"))
    for lid in (data.get("location_ids") or []):
        await _ensure_ref_same_org(location_get, lid, target_org, "Locația", allow_missing=True)
    for sid in (data.get("screen_ids") or []):
        await _ensure_ref_same_org(screen_get, sid, target_org, "Ecranul", allow_missing=True)
    if data.get("content_id"):
        await _ensure_ref_same_org(content_get, data["content_id"], target_org, "Conținutul", allow_missing=True)
    if data.get("playlist_id"):
        await _ensure_ref_same_org(playlist_get, data["playlist_id"], target_org, "Playlist-ul", allow_missing=True)
    data['created_by'] = current_user.id
    data['organization_id'] = target_org
    schedule = await happy_hour_insert(data)
    
    # Log action
    await log_activity(current_user.id, current_user.full_name, "create", "happy_hour", schedule.get("id"), "INFO", {"name": schedule.get("name")}, organization_id=target_org)
    
    return schedule

@api_router.put("/happy-hours/{schedule_id}")
async def update_happy_hour(schedule_id: str, data: dict, request: Request, current_user: User = Depends(get_current_user)):
    """Update an existing happy hour schedule"""
    if current_user.role not in ["super_admin", "admin"] and not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Admin access required")
    existing = await happy_hour_get(schedule_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Happy hour schedule not found")
    res_org = _verify_org_access(existing, current_user, request, "programul Happy Hour")
    for lid in (data.get("location_ids") or []):
        await _ensure_ref_same_org(location_get, lid, res_org, "Locația", allow_missing=True)
    for sid in (data.get("screen_ids") or []):
        await _ensure_ref_same_org(screen_get, sid, res_org, "Ecranul", allow_missing=True)
    if data.get("content_id"):
        await _ensure_ref_same_org(content_get, data["content_id"], res_org, "Conținutul", allow_missing=True)
    if data.get("playlist_id"):
        await _ensure_ref_same_org(playlist_get, data["playlist_id"], res_org, "Playlist-ul", allow_missing=True)
    
    schedule = await happy_hour_update(schedule_id, data)
    if not schedule:
        raise HTTPException(status_code=404, detail="Happy hour schedule not found")
        
    # Log action
    await log_activity(current_user.id, current_user.full_name, "update", "happy_hour", schedule_id, "INFO", {"name": schedule.get("name")}, organization_id=res_org)
    
    return schedule

@api_router.delete("/happy-hours/{schedule_id}")
async def delete_happy_hour(schedule_id: str, request: Request, current_user: User = Depends(get_current_user)):
    """Delete a happy hour schedule"""
    if current_user.role not in ["super_admin", "admin"] and not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Admin access required")
    existing = await happy_hour_get(schedule_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Happy hour schedule not found")
    res_org = _verify_org_access(existing, current_user, request, "programul Happy Hour")
    
    await happy_hour_delete(schedule_id)
    
    # Log action
    await log_activity(current_user.id, current_user.full_name, "delete", "happy_hour", schedule_id, "INFO", organization_id=res_org)
    
    return {"message": "Happy hour schedule deleted successfully"}

# ============ ACTIVITY LOGS ROUTES ============

@api_router.get("/activity-logs")
async def get_logs(
    request: Request,
    entity_type: Optional[str] = None, 
    level: Optional[str] = None, 
    user_id: Optional[str] = None,
    location_id: Optional[str] = None,
    limit: int = 50, 
    offset: int = 0, 
    current_user: User = Depends(get_current_user)
):
    """Fetch activity logs (Super Admin and Admin only)"""
    if current_user.role not in ["super_admin", "admin"]:
        raise HTTPException(status_code=403, detail="Admin access required")
    org_id = get_user_org_id(current_user, request)
    return await get_activity_logs(entity_type, level, user_id, location_id, limit, offset, org_id=org_id)

@api_router.post("/activity-logs/report")
async def report_activity(data: dict, request: Request):
    """Report an activity from the client-side (unauthenticated or unverified)"""
    # Details from the client
    action = data.get("action", "client_event")
    details = data.get("details", {})
    entity_type = data.get("entity_type")
    entity_id = data.get("entity_id")
    level = data.get("level", "INFO")
    
    # Optional screen info if provided
    user_id = data.get("user_id") # could be screen_id
    user_name = data.get("user_name", "Client App")
    
    await log_activity(user_id, user_name, action, entity_type, entity_id, level, details)
    return {"status": "ok"}


# ============ BRANDS ROUTES ============

@api_router.get("/brands", response_model=List[Brand])
async def get_brands(request: Request, current_user: User = Depends(get_current_user)):
    org_id = get_user_org_id(current_user, request)
    return await brands_list(org_id=org_id)

@api_router.post("/brands", response_model=Brand)
async def create_brand(brand_data: BrandCreate, request: Request, current_user: User = Depends(require_admin)):
    b_dict = brand_data.model_dump()
    b_dict["organization_id"] = get_user_create_org_id(current_user, request, b_dict.get("organization_id"))
    brand = Brand(**b_dict)
    await brand_insert(brand.model_dump())
    return brand

@api_router.get("/brands/{brand_id}", response_model=Brand)
async def get_brand(brand_id: str, request: Request, current_user: User = Depends(get_current_user)):
    brand = await brand_get(brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    _verify_org_access(brand, current_user, request, "brandul")
    return brand

@api_router.put("/brands/{brand_id}", response_model=Brand)
async def update_brand_endpoint(brand_id: str, brand_data: BrandCreate, request: Request, current_user: User = Depends(require_admin)):
    existing = await brand_get(brand_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Brand not found")
    _verify_org_access(existing, current_user, request, "brandul")
    await brand_update(brand_id, brand_data.model_dump())
    return await brand_get(brand_id)

@api_router.post("/brands/{brand_id}/logo")
async def upload_brand_logo(
    brand_id: str,
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(require_admin)
):
    """Upload logo image for a brand"""
    existing = await brand_get(brand_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Brand not found")
    res_org = _verify_org_access(existing, current_user, request, "brandul")
    
    allowed_types = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp']
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail=f"Tip fișier invalid: {file.content_type}")
    
    file_bytes = await file.read()
    if len(file_bytes) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Logo-ul depășește limita de 10MB.")
    file_ext = Path(file.filename).suffix.lower() if file.filename else '.png'
    if file_ext not in ['.jpg', '.jpeg', '.png', '.gif', '.webp']:
        file_ext = '.png'
    unique_filename = f"{uuid.uuid4()}{file_ext}"
    supabase_path = f"{res_org}/brands/{unique_filename}"
    
    logo_url = await upload_to_supabase(file_bytes, supabase_path, file.content_type)
    await brand_update(brand_id, {**existing, "logo_url": logo_url})
    
    return {"logo_url": logo_url}

@api_router.delete("/brands/{brand_id}")
async def delete_brand_endpoint(brand_id: str, request: Request, current_user: User = Depends(require_admin)):
    existing = await brand_get(brand_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Brand not found")
    _verify_org_access(existing, current_user, request, "brandul")
    ok = await brand_delete(brand_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Brand not found")
    return {"message": "Brand deleted"}

# ============ BILLING ROUTES (Super Admin only) ============

class BillingConfigUpdate(BaseModel):
    price_per_screen: float = 0
    currency: str = "EUR"
    notes: str = ""

@api_router.get("/billing/summary")
async def get_billing_summary(
    request: Request,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    current_user: User = Depends(get_super_admin)
):
    org_id = get_user_org_id(current_user, request)
    config = await billing_config_get()
    locations = await billing_summary(date_from=date_from, date_to=date_to, org_id=org_id)
    price = float(config.get("price_per_screen", 0)) if config else 0
    total_screens = sum(loc.get("screen_count", 0) for loc in locations)
    return {
        "config": config,
        "locations": locations,
        "total_screens": total_screens,
        "total_monthly": round(total_screens * price, 2),
    }

@api_router.get("/billing/config")
async def get_billing_config(current_user: User = Depends(get_super_admin)):
    return await billing_config_get()

@api_router.put("/billing/config")
async def update_billing_config(data: BillingConfigUpdate, current_user: User = Depends(get_super_admin)):
    await billing_config_upsert(data.model_dump())
    await log_activity(current_user.id, current_user.full_name, "update", "billing_config", "default", "INFO", data.model_dump())
    return {"message": "Configurație billing actualizată"}

# Include the router in the main app AFTER all routes are defined
app.include_router(api_router)

# FINAL PERMISSIVE CORS SETUP - outermost middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)

if __name__ == "__main__":
    pass
