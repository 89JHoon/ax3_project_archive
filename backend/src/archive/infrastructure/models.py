from sqlalchemy import JSON, Boolean, Column, ForeignKey, Integer, LargeBinary, String
from sqlalchemy.orm import declarative_base, deferred

Base = declarative_base()


class Project(Base):
    __tablename__ = "projects"
    id = Column(Integer, primary_key=True)
    title = Column(String)
    stage = Column(Integer)
    team = Column(Integer)
    team_name = Column(String(40))
    description = Column(String)
    link = Column(String)
    cover = Column(String)
    owner = Column(String)
    deleted = Column(Boolean, nullable=False, server_default="0")
    published = Column(Boolean, default=True)


class ProjectDetails(Base):
    __tablename__ = "project_details"
    project_id = Column(ForeignKey("projects.id"), primary_key=True)
    data = Column(JSON, nullable=False)


class Visitor(Base):
    __tablename__ = "visitors"
    token = Column(String, primary_key=True)
    name = Column(String)


class Like(Base):
    __tablename__ = "likes"
    project = Column(ForeignKey("projects.id"), primary_key=True)
    visitor = Column(ForeignKey("visitors.token"), primary_key=True)


class Comment(Base):
    __tablename__ = "comments"
    id = Column(Integer, primary_key=True)
    project = Column(ForeignKey("projects.id"))
    visitor = Column(ForeignKey("visitors.token"))
    track = Column(String(80))
    role = Column(String(80))
    body = Column(String)
    parent = Column(ForeignKey("comments.id"))

    category = Column(String(12), nullable=False, server_default="question")


class Student(Base):
    __tablename__ = "students"
    subject = Column(String, primary_key=True)
    pending_role = Column(String(80))
    consent_version = Column(String(20))
    consent_at = Column(Integer)
    suspended = Column(Boolean, nullable=False, server_default="0")
    deleted_at = Column(Integer)
    original_name = Column(String)
    permission = Column(String(16), nullable=False, server_default="member")
    visitor = Column(ForeignKey("visitors.token"), unique=True, nullable=False)
    role = Column(String(80))
    track = Column(String(80), nullable=False)


class LoginSession(Base):
    __tablename__ = "login_sessions"
    digest = Column(String, primary_key=True)
    subject = Column(String, nullable=False)
    expires = Column(Integer, nullable=False, index=True)


class AppliedMigration(Base):
    __tablename__ = "archive_migrations"
    name = Column(String, primary_key=True)


class ProfileOption(Base):
    __tablename__ = "profile_options"
    id = Column(Integer, primary_key=True)
    kind = Column(String(10), nullable=False)
    label = Column(String(80), nullable=False)
    unique_key = Column(String(256), nullable=False, unique=True)


class Topic(Base):
    __tablename__ = "project_topics"
    id = Column(Integer, primary_key=True)
    number = Column(Integer, unique=True)
    title = Column(String(60), unique=True, nullable=False)
    description = Column(String(300), nullable=False)


class FeatureImage(Base):
    __tablename__ = "feature_images"
    id = Column(String, primary_key=True)
    project = Column(ForeignKey("projects.id"), index=True, nullable=False)
    position = Column(Integer, nullable=False)
    data = Column(LargeBinary, nullable=False)


class CoverImage(Base):
    __tablename__ = "cover_images"
    project = Column(ForeignKey("projects.id"), primary_key=True)
    data = Column(LargeBinary, nullable=False)


class Collaborator(Base):
    __tablename__ = "collaborators"
    project = Column(ForeignKey("projects.id"), primary_key=True)
    visitor = Column(ForeignKey("visitors.token"), primary_key=True)


class Notification(Base):
    __tablename__ = "notifications"
    recipient = Column(ForeignKey("visitors.token"), primary_key=True)
    comment = Column(ForeignKey("comments.id"), primary_key=True)
    seen = Column(Boolean, nullable=False, default=False)


class NameChange(Base):
    __tablename__ = "name_changes"
    id = Column(Integer, primary_key=True)
    visitor = Column(ForeignKey("visitors.token"), nullable=False, index=True)
    previous = Column(String, nullable=False)
    current = Column(String, nullable=False)
    changed_at = Column(Integer, nullable=False)


class MemberEvent(Base):
    __tablename__ = "member_events"
    id = Column(Integer, primary_key=True)
    member = Column(String, nullable=False, index=True)
    actor = Column(String, nullable=False)
    action = Column(String, nullable=False)
    created = Column(Integer, nullable=False)


class Announcement(Base):
    __tablename__ = "announcements"
    id = Column(Integer, primary_key=True)
    title = Column(String(100), nullable=False)
    body = Column(String, nullable=False)
    updated = Column(Integer, nullable=False)


class Report(Base):
    __tablename__ = "reports"
    id = Column(Integer, primary_key=True)
    reporter = Column(ForeignKey("visitors.token"), nullable=False)
    project = Column(ForeignKey("projects.id"), nullable=False)
    comment = Column(ForeignKey("comments.id"))
    reason = Column(String(40), nullable=False)
    created = Column(Integer, nullable=False)
    status = Column(String(20), nullable=False)
    active_key = Column(String, unique=True)


class Inquiry(Base):
    __tablename__ = "inquiries"
    id = Column(String(32), primary_key=True)
    owner = Column(ForeignKey("visitors.token"), index=True)
    email = Column(String(254), nullable=False, index=True)
    name = Column(String(50), nullable=False)
    track = Column(String(80), nullable=False)
    category = Column(String(32), nullable=False)
    title = Column(String(100), nullable=False)
    status = Column(String(20), nullable=False)
    created = Column(Integer, nullable=False)
    updated = Column(Integer, nullable=False, index=True)
    unread_root = Column(Boolean, nullable=False)
    unread_user = Column(Boolean, nullable=False)
    image = deferred(Column(LargeBinary))


class InquiryPost(Base):
    __tablename__ = "inquiry_posts"
    id = Column(Integer, primary_key=True)
    inquiry = Column(
        ForeignKey("inquiries.id", ondelete="CASCADE"), nullable=False, index=True
    )
    staff = Column(Boolean, nullable=False)
    body = Column(String, nullable=False)
    created = Column(Integer, nullable=False)


class InquiryAccess(Base):
    __tablename__ = "inquiry_access"
    key = Column(String(64), primary_key=True)
    email = Column(String(254), nullable=False)
    proof = Column(String(64))
    attempts = Column(Integer, nullable=False, default=0)
    expires = Column(Integer, nullable=False)


class InquiryMail(Base):
    __tablename__ = "inquiry_mail"
    id = Column(String(32), primary_key=True)
    inquiry = Column(ForeignKey("inquiries.id", ondelete="CASCADE"), nullable=False)
    staff = Column(Boolean, nullable=False)
    attempts = Column(Integer, nullable=False, default=0)
    due = Column(Integer, nullable=False)


class InquiryReceipt(Base):
    __tablename__ = "inquiry_receipts"
    key = Column(String(64), primary_key=True)
    inquiry = Column(
        ForeignKey("inquiries.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # Permanent receipt until ticket deletion, or a short-lived browser session.
    expires = Column(Integer, index=True)
