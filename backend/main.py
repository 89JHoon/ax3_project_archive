import os
from secrets import token_urlsafe
from fastapi import FastAPI, HTTPException, Request, Response, Depends
from pydantic import BaseModel, Field, HttpUrl
from sqlalchemy import create_engine, Column, Integer, String, Boolean, ForeignKey, select
from sqlalchemy.orm import declarative_base, Session

url = os.getenv("DATABASE_URL", "sqlite:///archive.db").replace("postgresql://","postgresql+psycopg://")
engine = create_engine(url, pool_pre_ping=True)
Base = declarative_base()
app = FastAPI()

class Project(Base):
    __tablename__ = "projects"
    id = Column(Integer, primary_key=True)
    title = Column(String)
    stage = Column(Integer)
    team = Column(Integer)
    description = Column(String)
    link = Column(String)
    cover = Column(String)
    published = Column(Boolean, default=True)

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
    body = Column(String)
    parent = Column(ForeignKey("comments.id"))

Base.metadata.create_all(engine)
with Session(engine) as db:
    if url.startswith("sqlite") and not db.scalar(select(Project)):
        for i,(title,team,desc) in enumerate([
            ("KANT Coffee",2,"취향에 맞춰 음료 옵션을 고르고 미리 주문하는 커피 서비스"),
            ("Pace Club",5,"러닝 기록을 공유하고 함께 달릴 친구를 찾는 커뮤니티"),
            ("Sillage",3,"향의 노트를 비교하며 나에게 맞는 향수를 찾는 쇼핑몰")]):
            db.add(Project(title=title,stage=1,team=team,description=desc,cover=str(i)))
        db.commit()

def session():
    with Session(engine) as db:
        yield db

def admin(request: Request):
    key = os.getenv("ADMIN_KEY")
    if not key or request.headers.get("authorization") != "Bearer "+key:
        raise HTTPException(403, "관리자 인증이 필요해요.")

@app.get("/archive")
def archive(request: Request, db=Depends(session)):
    token = request.cookies.get("ax","")
    user = db.get(Visitor,token)
    projects = []
    for p in db.scalars(select(Project).where(Project.published).order_by(Project.id.desc())):
        likes = list(db.scalars(select(Like.visitor).where(Like.project==p.id)))
        comments = db.execute(select(Comment.id,Comment.body,Comment.parent,Visitor.name)
            .join(Visitor,Visitor.token==Comment.visitor).where(Comment.project==p.id).order_by(Comment.id))
        projects.append(dict(project=p,likes=len(likes),liked=token in likes,comments=comments.mappings().all()))
    return {"name":user.name if user else "", "items":projects}

class Action(BaseModel):
    name: str = Field("",max_length=24)
    body: str = Field("",max_length=800)
    parent: int = 0
    like: bool = False

@app.post("/participate/{pid}")
def participate(pid:int, a:Action, request:Request, response:Response, db=Depends(session)):
    p = db.get(Project,pid)
    if not p or not p.published:
        raise HTTPException(404)
    token = request.cookies.get("ax","")
    if a.name.strip():
        token = token_urlsafe(32)
        db.add(Visitor(token=token,name=a.name.strip()))
        db.flush()
        response.set_cookie("ax",token,httponly=True,samesite="lax",max_age=2592000,
                            secure=request.headers.get("x-forwarded-proto")=="https")
    elif not db.get(Visitor,token):
        raise HTTPException(401,"이름을 입력해 주세요.")
    if a.like:
        old = db.get(Like,(pid,token))
        if old:
            db.delete(old)
        else:
            db.add(Like(project=pid,visitor=token))
    else:
        if not a.body.strip():
            raise HTTPException(422)
        if a.parent:
            parent = db.get(Comment,a.parent)
            if not parent or parent.project!=pid or parent.parent:
                raise HTTPException(400)
        db.add(Comment(project=pid,visitor=token,body=a.body.strip(),parent=a.parent or None))
    db.commit()
    return True

class Entry(BaseModel):
    title: str = Field(min_length=1,max_length=80)
    stage: int = Field(ge=1,le=5)
    team: int = Field(ge=1)
    description: str
    link: HttpUrl
    cover: HttpUrl
    published: bool = True

@app.get("/manage",dependencies=[Depends(admin)])
def manage(db=Depends(session)):
    return [dict(project=p,names=list(db.scalars(select(Visitor.name).join(Like).where(Like.project==p.id)))) for p in db.scalars(select(Project))]

@app.post("/manage",dependencies=[Depends(admin)])
def save(entry:Entry,pid:int=0,db=Depends(session)):
    p = db.get(Project,pid) if pid else Project()
    if not p:
        raise HTTPException(404)
    for k,v in entry.model_dump(mode="json").items():
        setattr(p,k,v)
    db.add(p)
    db.commit()
    return p.id
