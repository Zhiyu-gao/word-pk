from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..services import vocab_test_service
from .auth import get_current_user

router = APIRouter()


class VocabTestStartRequest(BaseModel):
    length: int = Field(15, ge=10, le=20, description="测试题量：10 题快速 / 15 题标准 / 20 题精准")


class VocabTestAnswerRequest(BaseModel):
    word_id: int = Field(..., ge=1)
    selected: str = Field(..., min_length=1, max_length=200)


class VocabTestBookRequest(BaseModel):
    size: int = Field(40, ge=20, le=80, description="生成的专属词库词数")
    title: Optional[str] = Field(None, max_length=80)


@router.post("/start")
def start_vocab_test(
    request: VocabTestStartRequest,
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        data = vocab_test_service.start_test(db, user.id, request.length)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return {"success": True, "data": data}


@router.post("/{session_id}/answer")
def answer_vocab_test(
    session_id: int,
    request: VocabTestAnswerRequest,
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        data = vocab_test_service.answer_question(
            db, user.id, session_id, request.word_id, request.selected
        )
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return {"success": True, "data": data}


@router.get("/{session_id}/result")
def vocab_test_result(
    session_id: int,
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        data = vocab_test_service.get_result(db, user.id, session_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return {"success": True, "data": data}


@router.post("/{session_id}/book")
def generate_vocab_test_book(
    session_id: int,
    request: VocabTestBookRequest,
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        data = vocab_test_service.generate_vocab_book(
            db, user.id, session_id, request.size, request.title
        )
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return {"success": True, "message": "专属词库已生成", "data": data}
