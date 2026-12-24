from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.check_in import CheckIn
from ..schemas.auth import UserResponse
from .auth import get_current_user

router = APIRouter()


def calculate_reward(streak_days: int) -> int:
    daily_reward = 10 + min(streak_days - 1, 6) * 5
    milestone_bonus = 20 if streak_days % 7 == 0 else 0
    return daily_reward + milestone_bonus


def serialize_status(db: Session, user, today: date):
    latest = db.query(CheckIn).filter(CheckIn.user_id == user.id).order_by(CheckIn.checkin_date.desc()).first()
    total_checkins = db.query(CheckIn).filter(CheckIn.user_id == user.id).count()
    checked_today = bool(latest and latest.checkin_date == today)
    current_streak = latest.streak_days if latest else 0

    if checked_today:
        next_streak = current_streak
        today_reward = latest.reward_score
    elif latest and latest.checkin_date == today - timedelta(days=1):
        next_streak = current_streak + 1
        today_reward = calculate_reward(next_streak)
    else:
        next_streak = 1
        today_reward = calculate_reward(1)

    return {
        "checked_today": checked_today,
        "current_streak": current_streak,
        "next_streak": next_streak,
        "today_reward": today_reward,
        "total_checkins": total_checkins,
        "last_checkin_date": latest.checkin_date if latest else None,
    }


@router.get("/status")
def get_checkin_status(user=Depends(get_current_user), db: Session = Depends(get_db)):
    today = date.today()
    return {
        "success": True,
        "data": serialize_status(db, user, today),
    }


@router.post("/")
def check_in(user=Depends(get_current_user), db: Session = Depends(get_db)):
    today = date.today()
    existing = db.query(CheckIn).filter(
        CheckIn.user_id == user.id,
        CheckIn.checkin_date == today,
    ).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="今天已经签到过了"
        )

    yesterday = db.query(CheckIn).filter(
        CheckIn.user_id == user.id,
        CheckIn.checkin_date == today - timedelta(days=1),
    ).first()
    streak_days = yesterday.streak_days + 1 if yesterday else 1
    reward_score = calculate_reward(streak_days)

    record = CheckIn(
        user_id=user.id,
        checkin_date=today,
        streak_days=streak_days,
        reward_score=reward_score,
    )
    user.total_score += reward_score

    db.add(record)
    db.commit()
    db.refresh(user)

    return {
        "success": True,
        "message": "签到成功",
        "data": {
            **serialize_status(db, user, today),
            "reward_score": reward_score,
            "user": UserResponse.from_orm(user),
        },
    }
