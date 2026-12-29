from typing import Literal, Optional, Union

from pydantic import (
    BaseModel,
    Field,
    HttpUrl,
    field_validator,
    model_serializer,
    model_validator,
)


class TeamMember(BaseModel):
    model_config = {"str_strip_whitespace": True}
    name: str = Field(min_length=1, max_length=50)
    tasks: str = Field("", max_length=500)
    leader: bool = False
    student_id: Optional[str] = Field(None, pattern=r"^[a-f0-9]{32}$")

    @model_serializer(mode="wrap")
    def serialize_member(self, handler):
        data = handler(self)
        if self.student_id is None:
            data.pop("student_id", None)
        return data

    @model_validator(mode="before")
    @classmethod
    def legacy_tasks(cls, values):
        if isinstance(values, dict) and not values.get("tasks") and values.get("role"):
            return {**values, "tasks": values["role"]}
        return values


class Details(BaseModel):
    overview: str = ""
    members: list[Union[str, TeamMember]] = Field(default_factory=list, max_length=50)
    stack: list[str] = Field(default_factory=list, max_length=50)
    features: list[str] = Field(default_factory=list, max_length=30)
    github: Optional[HttpUrl] = None

    notion: Optional[HttpUrl] = None

    @model_serializer(mode="wrap")
    def serialize_details(self, handler):
        data = handler(self)
        if "overview" not in self.model_fields_set:
            data.pop("overview", None)
        return data

    @field_validator("notion")
    @classmethod
    def notion_page(cls, value):
        if value:
            host = value.host or ""
            if (
                value.scheme != "https"
                or value.username
                or value.password
                or not any(
                    host == domain or host.endswith("." + domain)
                    for domain in ("notion.so", "notion.site", "notion.com")
                )
            ):
                raise ValueError("Notion 페이지의 HTTPS 주소를 입력하세요.")
        return value

    @field_validator("github")
    @classmethod
    def github_repository(cls, value):
        if value and (
            value.scheme != "https"
            or value.host != "github.com"
            or value.username
            or value.password
            or value.query
            or value.fragment
            or len(value.path.strip("/").split("/")) != 2
        ):
            raise ValueError("GitHub 저장소의 HTTPS 주소를 입력하세요.")
        return value


class Action(BaseModel):
    body: str = Field("", max_length=800)
    category: Literal["question", "cheer", "suggestion"] = "question"
    parent: int = 0
    like: bool = False


class Entry(BaseModel):
    gallery: Optional[list[str]] = Field(None, max_length=5)

    @field_validator("title", "description", mode="before")
    @classmethod
    def nonempty(cls, value):
        if isinstance(value, str) and not value.strip():
            raise ValueError("내용을 입력하세요.")
        return value.strip() if isinstance(value, str) else value

    title: str = Field(min_length=1, max_length=80)
    stage: int = Field(ge=1, le=2147483647)
    team: int = Field(ge=1)
    team_name: Optional[str] = Field(None, max_length=40)

    @field_validator("team_name")
    @classmethod
    def clean_team_name(cls, value):
        return (value or "").strip() or None

    description: str
    link: Optional[HttpUrl] = None
    image: Optional[str] = Field(None, max_length=4194304)
    cover: Optional[HttpUrl] = None
    published: bool = True
    details: Optional[Details] = None


class ProjectView(BaseModel):
    gallery: list[str] = Field(default_factory=list)
    id: int
    title: str
    stage: int
    team: int
    team_name: Optional[str]
    description: str
    link: Optional[str]
    cover: str
    published: bool
    details: Optional[Details]


class CommentEdit(BaseModel):
    model_config = {"str_strip_whitespace": True}
    body: str = Field(min_length=1, max_length=800)


class CommentView(BaseModel):
    mine: bool
    deleted: bool = False
    track: Optional[str]
    role: Optional[str]
    id: int
    name: str
    body: str
    parent: Optional[int]
    category: str


class ItemView(BaseModel):
    project: ProjectView
    likes: int
    liked: bool
    comments: list[CommentView]


class TopicInput(BaseModel):
    model_config = {"str_strip_whitespace": True}
    number: Optional[int] = Field(None, ge=1, le=999)
    title: str = Field(min_length=1, max_length=60)
    description: str = Field(min_length=1, max_length=300)


class TopicView(TopicInput):
    id: int


class ArchiveView(BaseModel):
    topics: list[TopicView]
    permission: str
    track: Optional[str]
    role: Optional[str]
    name: str
    items: list[ItemView]


class ManagedProject(ProjectView):
    shared: bool
    deleted: bool


class AdminView(BaseModel):
    project: ManagedProject
    names: list[str]
