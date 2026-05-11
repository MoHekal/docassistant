import os
import uuid
import aiofiles
from pathlib import Path
from fastapi import UploadFile, HTTPException
from app.core.config import settings


ALLOWED_MIME_TYPES = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "text/plain": "txt",
    "text/markdown": "md",
}


class StorageService:
    def __init__(self):
        self.upload_dir = Path(settings.UPLOAD_DIR)
        self.upload_dir.mkdir(parents=True, exist_ok=True)

    def _workspace_dir(self, workspace_id: uuid.UUID) -> Path:
        path = self.upload_dir / str(workspace_id)
        path.mkdir(parents=True, exist_ok=True)
        return path

    async def save_upload(self, file: UploadFile, workspace_id: uuid.UUID) -> dict:
        """Save an uploaded file and return storage metadata."""
        content = await file.read()
        file_size = len(content)

        if file_size > settings.MAX_FILE_SIZE_MB * 1024 * 1024:
            raise HTTPException(
                status_code=413,
                detail=f"File too large. Maximum size is {settings.MAX_FILE_SIZE_MB}MB"
            )

        # Validate content type
        mime_type = file.content_type or "application/octet-stream"
        if mime_type not in ALLOWED_MIME_TYPES:
            raise HTTPException(
                status_code=415,
                detail=f"Unsupported file type: {mime_type}. Allowed: PDF, DOCX, TXT, MD"
            )

        # Generate unique filename
        ext = ALLOWED_MIME_TYPES[mime_type]
        unique_name = f"{uuid.uuid4()}.{ext}"
        workspace_dir = self._workspace_dir(workspace_id)
        file_path = workspace_dir / unique_name

        # Save to disk
        async with aiofiles.open(file_path, "wb") as f:
            await f.write(content)

        return {
            "filename": unique_name,
            "original_name": file.filename,
            "file_path": str(file_path),
            "file_size": file_size,
            "mime_type": mime_type,
        }

    async def delete_file(self, file_path: str) -> bool:
        """Delete a file from storage."""
        path = Path(file_path)
        if path.exists():
            path.unlink()
            return True
        return False

    def get_file_path(self, file_path: str) -> Path:
        return Path(file_path)


storage_service = StorageService()
