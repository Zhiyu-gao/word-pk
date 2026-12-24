"""手写错题本 / 生词本拍照识别接口。"""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..services import ocr_service
from ..services.ocr_service import OCRUnavailableError
from .auth import get_current_user

router = APIRouter()


@router.get("/status")
def ocr_status():
    info = ocr_service.get_ocr_status()
    return {
        "success": True,
        "data": {
            "online": info["online"],
            "model": info["model"],
            "base_url": info["base_url"],
            "engine": info["engine"],
        },
    }


@router.post("/handwriting")
async def recognize_handwriting(
    file: UploadFile = File(..., description="手写错题本/生词本照片（JPG/PNG/WebP）"),
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """上传一张手写本照片，识别出候选单词列表（只识别不写库，由前端确认后再导入错题本/词汇本）。"""
    try:
        data = await file.read(ocr_service.MAX_IMAGE_BYTES + 1)
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="读取图片失败，请重试")
    if len(data) > ocr_service.MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"图片太大了，请压缩到 {ocr_service.MAX_IMAGE_BYTES // 1024 // 1024}MB 以内",
        )
    try:
        result = ocr_service.recognize_handwriting(db, data)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except OCRUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))

    count = result["count"]
    corrected = sum(1 for item in result["words"] if item.get("corrected_from"))
    outside = sum(1 for item in result["words"] if not item.get("in_dictionary"))
    parts = [f"识别到 {count} 个单词"]
    if corrected:
        parts.append(f"{corrected} 个已按词库自动纠正")
    if outside:
        parts.append(f"{outside} 个不在词库、需补释义")
    return {
        "success": True,
        "message": "，".join(parts),
        "data": result,
    }