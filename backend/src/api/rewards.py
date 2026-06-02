from datetime import date, timedelta
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.check_in import CheckIn
from ..models.reward_prize import RewardPrize
from ..models.reward_redemption import RewardRedemption
from ..schemas.auth import UserResponse
from .auth import get_current_admin, get_current_user

router = APIRouter()

IPHONE_COST_UNIT = "9999999999999999999999999999999"

PRIZES = [
    {
        "id": "makeup_card",
        "name": "补签卡",
        "cost_points": "100",
        "cost_label": "100 积分",
        "description": "兑换后自动补签最近 30 天内离今天最近的一天，补签不额外奖励积分。",
        "delivery_note": "已自动补签",
        "is_active": True,
        "display_order": 1,
    },
    {
        "id": "random_book",
        "name": "随机一本书",
        "cost_points": "1000000",
        "cost_label": "100万积分",
        "description": "随机书籍奖品，兑换成功后进入发放记录。",
        "delivery_note": "已记录，等待管理员发放随机书籍",
        "is_active": True,
        "display_order": 2,
    },
    {
        "id": "notebook",
        "name": "笔记本",
        "cost_points": "10000000",
        "cost_label": "1000万积分",
        "description": "实体笔记本奖品，兑换成功后进入发放记录。",
        "delivery_note": "已记录，等待管理员发放笔记本",
        "is_active": True,
        "display_order": 3,
    },
    {
        "id": "iphone12",
        "name": "iPhone 12",
        "cost_points": str(int(IPHONE_COST_UNIT) * 10_000),
        "cost_label": f"{IPHONE_COST_UNIT}万积分",
        "description": "传说级兑奖目标，兑换成功后进入发放记录。",
        "delivery_note": "已记录，等待管理员确认 iPhone 12 发放",
        "is_active": True,
        "display_order": 4,
    },
]


class PrizeMutation(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    cost_points: str = Field(..., min_length=1, max_length=80)
    cost_label: str | None = Field(None, max_length=100)
    description: str = Field(..., min_length=1, max_length=255)
    delivery_note: str | None = Field(None, max_length=255)
    is_active: bool = True
    display_order: int = 100

    @field_validator("cost_points")
    @classmethod
    def validate_cost_points(cls, value: str):
        cleaned = value.strip()
        if not cleaned.isdigit() or int(cleaned) <= 0:
            raise ValueError("积分必须是正整数")
        return cleaned


class PrizeStatusUpdate(BaseModel):
    is_active: bool


def ensure_default_prizes(db: Session):
    for item in PRIZES:
        prize = db.query(RewardPrize).filter(RewardPrize.id == item["id"]).first()
        if prize:
            continue
        db.add(RewardPrize(**item))
    db.commit()


def serialize_prize(prize: RewardPrize, user_score: int | None = None):
    cost_points = int(prize.cost_points)
    data = {
        "id": prize.id,
        "name": prize.name,
        "cost_points": prize.cost_points,
        "cost_label": prize.cost_label,
        "description": prize.description,
        "delivery_note": prize.delivery_note,
        "is_active": prize.is_active,
        "display_order": prize.display_order,
        "created_at": prize.created_at,
        "updated_at": prize.updated_at,
    }
    if user_score is not None:
        data["can_redeem"] = user_score >= cost_points
    return data


def get_prize_or_404(db: Session, prize_id: str, active_only: bool = False):
    query = db.query(RewardPrize).filter(RewardPrize.id == prize_id)
    if active_only:
        query = query.filter(RewardPrize.is_active.is_(True))
    prize = query.first()
    if not prize:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="奖品不存在或已下架",
        )
    return prize


def build_prize_from_payload(payload: PrizeMutation, prize_id: str | None = None):
    cost_label = payload.cost_label or f"{payload.cost_points} 积分"
    delivery_note = payload.delivery_note or "已记录，等待管理员发放"
    return {
        "id": prize_id or f"prize_{uuid4().hex[:12]}",
        "name": payload.name,
        "cost_points": payload.cost_points,
        "cost_label": cost_label,
        "description": payload.description,
        "delivery_note": delivery_note,
        "is_active": payload.is_active,
        "display_order": payload.display_order,
    }


def serialize_redemption(record: RewardRedemption):
    return {
        "id": record.id,
        "prize_id": record.prize_id,
        "prize_name": record.prize_name,
        "cost_points": record.cost_points,
        "status": record.status,
        "note": record.note,
        "created_at": record.created_at,
    }


def recalculate_checkin_streaks(db: Session, user):
    records = db.query(CheckIn).filter(CheckIn.user_id == user.id).order_by(CheckIn.checkin_date.asc()).all()
    streak = 0
    previous_day = None
    for record in records:
        if previous_day and record.checkin_date == previous_day + timedelta(days=1):
            streak += 1
        else:
            streak = 1
        record.streak_days = streak
        previous_day = record.checkin_date

    latest = records[-1] if records else None
    user.streak = latest.streak_days if latest else 0
    return latest


def apply_makeup_checkin(db: Session, user):
    today = date.today()
    existing_dates = {
        item.checkin_date
        for item in db.query(CheckIn).filter(CheckIn.user_id == user.id).all()
    }

    makeup_date = None
    for offset in range(1, 31):
        candidate = today - timedelta(days=offset)
        if candidate not in existing_dates:
            makeup_date = candidate
            break

    if not makeup_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="最近30天没有可补签的日期",
        )

    record = CheckIn(
        user_id=user.id,
        checkin_date=makeup_date,
        streak_days=1,
        reward_score=0,
    )
    db.add(record)
    db.flush()
    recalculate_checkin_streaks(db, user)
    return makeup_date


@router.get("/prizes")
def list_prizes(user=Depends(get_current_user), db: Session = Depends(get_db)):
    ensure_default_prizes(db)
    user_score = int(user.total_score or 0)
    prizes = (
        db.query(RewardPrize)
        .filter(RewardPrize.is_active.is_(True))
        .order_by(RewardPrize.display_order.asc(), RewardPrize.created_at.asc())
        .all()
    )
    return {
        "success": True,
        "data": {
            "total_score": user_score,
            "prizes": [serialize_prize(prize, user_score) for prize in prizes],
        },
    }


@router.get("/history")
def redemption_history(user=Depends(get_current_user), db: Session = Depends(get_db)):
    records = (
        db.query(RewardRedemption)
        .filter(RewardRedemption.user_id == user.id)
        .order_by(RewardRedemption.created_at.desc(), RewardRedemption.id.desc())
        .limit(50)
        .all()
    )
    return {
        "success": True,
        "data": [serialize_redemption(record) for record in records],
    }


@router.get("/admin/prizes")
def admin_list_prizes(_admin=Depends(get_current_admin), db: Session = Depends(get_db)):
    ensure_default_prizes(db)
    prizes = db.query(RewardPrize).order_by(RewardPrize.display_order.asc(), RewardPrize.created_at.asc()).all()
    return {
        "success": True,
        "data": [serialize_prize(prize) for prize in prizes],
    }


@router.post("/admin/prizes")
def admin_create_prize(payload: PrizeMutation, _admin=Depends(get_current_admin), db: Session = Depends(get_db)):
    ensure_default_prizes(db)
    prize = RewardPrize(**build_prize_from_payload(payload))
    db.add(prize)
    db.commit()
    db.refresh(prize)
    return {
        "success": True,
        "message": "商品已创建",
        "data": serialize_prize(prize),
    }


@router.put("/admin/prizes/{prize_id}")
def admin_update_prize(prize_id: str, payload: PrizeMutation, _admin=Depends(get_current_admin), db: Session = Depends(get_db)):
    ensure_default_prizes(db)
    prize = get_prize_or_404(db, prize_id)
    updates = build_prize_from_payload(payload, prize_id=prize.id)
    for key, value in updates.items():
        if key != "id":
            setattr(prize, key, value)
    db.commit()
    db.refresh(prize)
    return {
        "success": True,
        "message": "商品已更新",
        "data": serialize_prize(prize),
    }


@router.put("/admin/prizes/{prize_id}/status")
def admin_update_prize_status(prize_id: str, payload: PrizeStatusUpdate, _admin=Depends(get_current_admin), db: Session = Depends(get_db)):
    ensure_default_prizes(db)
    prize = get_prize_or_404(db, prize_id)
    prize.is_active = payload.is_active
    db.commit()
    db.refresh(prize)
    return {
        "success": True,
        "message": "商品已上架" if prize.is_active else "商品已下架",
        "data": serialize_prize(prize),
    }


@router.post("/redeem/{prize_id}")
def redeem_prize(prize_id: str, user=Depends(get_current_user), db: Session = Depends(get_db)):
    ensure_default_prizes(db)
    prize = get_prize_or_404(db, prize_id, active_only=True)

    cost_points = int(prize.cost_points)
    if int(user.total_score or 0) < cost_points:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="积分不足，先去学习或挑战赚积分吧",
        )

    note = prize.delivery_note
    if prize_id == "makeup_card":
        makeup_date = apply_makeup_checkin(db, user)
        note = f"已自动补签 {makeup_date.isoformat()}"

    user.total_score = int(user.total_score or 0) - cost_points
    record = RewardRedemption(
        user_id=user.id,
        prize_id=prize.id,
        prize_name=prize.name,
        cost_points=str(cost_points),
        status="completed",
        note=note,
    )
    db.add(record)
    db.commit()
    db.refresh(user)
    db.refresh(record)

    return {
        "success": True,
        "message": f"兑换成功：{prize.name}",
        "data": {
            "redemption": serialize_redemption(record),
            "user": UserResponse.from_orm(user),
        },
    }
