from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..services import mistake_service
from .auth import get_current_user

router = APIRouter()


class MistakeCreateRequest(BaseModel):
    word: str = Field(..., min_length=1, max_length=100)
    meaning: Optional[str] = Field(None, description="词库中不存在的自定义词需要填写释义")
    phonetic: Optional[str] = None
    example: Optional[str] = None
    level: Optional[int] = Field(None, ge=1, le=5)


class MistakeImportRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=20000)
    source: Optional[str] = Field("import", pattern="^(import|ocr)$", description="import=批量导入，ocr=手写识别导入")


class MasterRequest(BaseModel):
    mastered: bool = True


class GenerateBankRequest(BaseModel):
    size: int = Field(30, ge=10, le=100, description="生成词库总词数")
    fresh_ratio: float = Field(0.4, ge=0, le=0.8, description="同难度强化词占比，0 表示只用错题")
    title: Optional[str] = Field(None, max_length=80)


@router.get("/")
def list_mistakes(
    status_filter: str = Query("all", alias="status", pattern="^(all|active|mastered)$"),
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = mistake_service.list_mistakes(db, user.id, status_filter)
    return {"success": True, "data": data}


@router.post("/")
def add_mistake(request: MistakeCreateRequest, user=Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        item = mistake_service.add_manual_mistake(
            db, user.id, request.word, request.meaning, request.phonetic, request.example, request.level, source="manual"
        )
        db.commit()
        db.refresh(item)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return {
        "success": True,
        "message": "已加入错题本",
        "data": {
            "mistake": mistake_service.serialize_mistake(item),
            "stats": mistake_service.get_stats(db, user.id),
        },
    }


@router.post("/import")
def import_mistakes(request: MistakeImportRequest, user=Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        result = mistake_service.import_mistakes(db, user.id, request.text, source=request.source or 'import')
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return {
        "success": True,
        "message": f"已导入 {result['added']} 个错词",
        "data": {**result, "stats": mistake_service.get_stats(db, user.id)},
    }


@router.post("/generate-bank")
def generate_bank(request: GenerateBankRequest, user=Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        data = mistake_service.generate_bank(db, user.id, request.size, request.fresh_ratio, request.title)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return {"success": True, "message": "AI 强化词库已生成", "data": data}


@router.get("/generated-books")
def generated_books(user=Depends(get_current_user), db: Session = Depends(get_db)):
    return {"success": True, "data": mistake_service.list_generated_books(db, user.id)}


@router.post("/{mistake_id}/master")
def set_master(mistake_id: int, request: MasterRequest, user=Depends(get_current_user), db: Session = Depends(get_db)):
    item = mistake_service.set_mastered(db, user.id, mistake_id, request.mastered)
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="错题记录不存在")
    return {
        "success": True,
        "message": "已标记为掌握" if request.mastered else "已移回待巩固",
        "data": {
            "mistake": mistake_service.serialize_mistake(item),
            "stats": mistake_service.get_stats(db, user.id),
        },
    }


@router.delete("/{mistake_id}")
def delete_mistake(mistake_id: int, user=Depends(get_current_user), db: Session = Depends(get_db)):
    if not mistake_service.delete_mistake(db, user.id, mistake_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="错题记录不存在")
    return {"success": True, "message": "已从错题本移除", "data": {"stats": mistake_service.get_stats(db, user.id)}}