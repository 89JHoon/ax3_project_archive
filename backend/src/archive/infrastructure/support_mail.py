import asyncio
import logging
from time import time

import requests
from sqlalchemy import delete, select

from .models import Inquiry, InquiryAccess, InquiryMail


def configured(settings):
    return bool(
        settings.resend_api_key
        and settings.support_to
        and settings.support_from
        and settings.support_origin.startswith("https://")
    )


def deliver(settings, recipient, subject, text, key):
    if not configured(settings):
        return False
    try:
        r = requests.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": "Bearer " + settings.resend_api_key,
                "Idempotency-Key": key,
            },
            json={
                "from": settings.support_from,
                "to": [recipient],
                "subject": subject,
                "text": text,
            },
            timeout=8,
            allow_redirects=False,
        )
        return r.status_code in (200, 201)
    except requests.RequestException:
        return False


async def flush(state):
    now = int(time())
    async with state.sessions.begin() as db:
        await db.execute(delete(InquiryAccess).where(InquiryAccess.expires <= now))
        if not configured(state.settings):
            return
        job = await db.scalar(
            select(InquiryMail)
            .where(InquiryMail.due <= now, InquiryMail.attempts < 8)
            .order_by(InquiryMail.due)
            .limit(1)
            .with_for_update(skip_locked=True)
        )
        if not job:
            return
        ticket = await db.get(Inquiry, job.inquiry)
        if not ticket:
            await db.delete(job)
            return
        settings = state.settings
        subject = (
            "새 문의 또는 추가 질문이 도착했어요"
            if job.staff
            else "문의에 답변 또는 상태 변경이 있어요"
        )
        url = settings.support_origin + "/support" + ("?inbox=1" if job.staff else "")
        ok = await asyncio.to_thread(
            deliver,
            settings,
            settings.support_to if job.staff else ticket.email,
            "[AX³] " + subject,
            subject
            + ".\n개인정보 보호를 위해 자세한 내용은 사이트에서 확인해 주세요.\n"
            + url,
            job.id,
        )
        if ok:
            await db.delete(job)
        else:
            job.attempts += 1
            job.due = now + 30 * 2**job.attempts
            logging.warning("문의 알림 메일 발송 실패 (시도 %s)", job.attempts)
        return True


async def worker(state):
    while True:
        try:
            if await flush(state):
                continue
        except Exception:
            logging.error("문의 메일 작업 실패")
        await asyncio.sleep(30)
