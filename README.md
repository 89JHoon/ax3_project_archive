# AX³ Project Archive

두 터미널에서 각각 실행한다. 로컬 DB는 backend/archive.db에 생성된다.

```sh
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn main:app --port 8013
```

```sh
cd frontend
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3013 --webpack
```

- http://127.0.0.1:3013/admin 은 백엔드를 시작할 때 환경변수 ADMIN_KEY를 지정한 경우에만 사용할 수 있다. 운영용 비밀 값은 저장소에 넣지 않는다.
- 백엔드 DATABASE_URL에 PostgreSQL 접속 주소를 지정하면 빈 테이블로 시작한다. 운영 전 Supabase API에서 테이블 공개 권한을 제한한다.
- 프론트엔드 API_ORIGIN은 백엔드 주소로 빌드 전에 지정한다. 로컬 기본값은 http://127.0.0.1:8013 이다.
- 프로젝트 열람은 공개한다. 참여하려면 Google 로그인 후 트랙과 구분을 선택하고 이름을 등록해야 한다. 구분과 수강 여부는 별도로 검증하지 않는다.

## 개발 흐름

- 초기 버전은 develop에서 관리한다. main은 출시 시점에 사용할 배포 브랜치다.
- develop에서 feature/<기능> 또는 fix/<문제> 브랜치를 만든다.
- 변경 목적, 검증 결과, UI 변경 전후 화면을 PR에 기록한다.
- develop 대상 PR에서 프론트엔드 빌드와 API 테스트를 통과하고 리뷰 후 병합한다.
- 출시 전 실제 운영 DB 연결, 관리자 권한, 공개 범위와 예시 데이터 제거를 확인한다.

### 로컬 검증

- frontend에서 `npm ci` 후 `npm run build` 실행
- backend에서 `.venv/bin/python -m pip install -r requirements-dev.txt` 후 `.venv/bin/python -m unittest -v` 실행
- API 테스트는 독립적인 임시 SQLite DB를 사용한다.

## AX3 백엔드 구조

[AX3 4계층 교안](https://app.notion.com/p/b2e709f0309e828dabe401ad71611145)에 따라 작품과 참여 기능을 `backend/src/archive`에 모았다.

| 계층 | 담당 역할 |
| --- | --- |
| presentation | FastAPI 라우터, Pydantic 요청·응답, 관리자 인증, 방문자 쿠키 |
| application | ArchiveService가 공개 여부, 방문자 처리, 저장 순서와 트랜잭션 관리 |
| domain | Message가 공백, 다른 프로젝트에 대한 답글을 거부하고 원글 분류를 상속 |
| infrastructure | SQLAlchemy 모델, 비동기 세션과 쿼리, 기존 테이블 호환 처리 |

예를 들어 답글 요청은 routes.participate에서 시작한다. ArchiveService가 원글을 읽고 Message.create가 분류를 정한다. 로그인 세션에 연결된 수강생만 글을 남길 수 있다. API 문서는 http://127.0.0.1:8013/docs 에서 확인한다.

### 환경 설정과 인증

- backend/.env.example을 backend/.env로 복사한다. 시스템 환경변수가 파일보다 우선한다.
- DATABASE_URL을 비우면 로컬 SQLite를 사용한다. PostgreSQL은 psycopg 비동기 드라이버를 사용하며 예시 자료를 추가하지 않는다. DB 전환은 기존 데이터 이전과 별개다.
- 전용 Supabase DB의 PostgreSQL 연결 문자열을 사용한다. 첫 기동 시 테이블 생성 권한과 기존 comments 테이블에 category 컬럼을 추가할 권한이 필요할 수 있다. 운영 전 Supabase Data API에 테이블이 노출되지 않도록 설정한다.
- 관리 화면은 ADMIN_KEY로 POST /admin/token을 호출한다. 최고 관리자 작업에는 발급된 30분짜리 Bearer JWT를 사용한다. ADMIN_KEY 미설정 시 권한 부여와 회수가 불가능하다. 운영 환경에서는 별도로 생성한 JWT_SECRET을 모든 서버에 동일하게 설정한다. 비워 두면 프로세스별 임시 키를 사용한다.
- 프론트엔드는 frontend/.env.example을 참고해 API_ORIGIN을 설정한다. DB와 관리자 비밀 값은 백엔드에만 둔다.

### 추가 검증

- frontend에서 npm run lint, npm run format:check, npm run build를 실행한다.
- backend에서 가상환경을 활성화하고 ruff check main.py src tests 및 ruff format --check main.py src tests를 실행한다.
- python -m unittest -v는 SQLite로 독립적인 테스트를 실행한다. TEST_POSTGRES_URL을 설정하면 PostgreSQL에 테스트 데이터를 기록하므로 반드시 폐기 가능한 테스트 전용 DB를 지정한다. CI에서는 임시 PostgreSQL 서비스를 사용한다.

### Google 로그인

1. [Google 인증 설정](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)에 따라 웹 애플리케이션용 클라이언트를 생성한다. 승인된 JavaScript 원본에 로컬 프론트엔드 주소 http://localhost:3013 과 배포 시 사용할 HTTPS 원본을 등록한다.
2. backend/.env의 GOOGLE_CLIENT_ID에 클라이언트 ID를 입력하고 백엔드를 재시작한다. 클라이언트 시크릿은 사용하지 않는다. 개발 시 Python 3.11 이상을 권장한다.
3. http://localhost:3013/login 에서 확인한다. 설정 전에는 열람만 가능하다.

Google ID 토큰은 서버에서 검증하며 계정 식별자와 선택한 트랙명, 구분 및 입력한 이름을 저장한다. 이메일, 프로필 사진, Google 토큰은 저장하지 않는다. 등록 전 세션은 10분, 완료 후에는 30일간 유효하다. 관리자는 /admin에서 수강생 목록을 볼 수 있다. 과거 비회원 글은 그대로 보존하고 신규 계정에 자동 귀속하지 않는다.

### 프로필 선택지와 작성자 정보

관리 화면에서 교육 트랙과 구분을 추가한다. 구분은 매니저, 튜터, 수강생으로 시작하며 관리 권한과 독립적이다. 구분이 없는 기존 회원은 /login에서 기존 트랙을 유지하거나 새 트랙을 선택하고 구분을 저장하면 참여할 수 있다. 새 글과 댓글에는 작성 당시의 트랙명, 이름, 구분이 공개된다. 과거 글에 트랙이나 구분을 소급해서 표시하지 않는다.

### 프로젝트 관리

`/admin`에서 관리 키로 접속한다. 프로젝트 탭에서 이름·팀과 차수로 검색하고 등록 또는 수정할 수 있다. 신규 등록에는 배포 URL과 대표 이미지 URL이 필요하다. 공개를 해제하면 목록과 배너에서 숨겨진다.

삭제하면 프로젝트가 휴지통으로 이동하며 댓글과 좋아요는 보존된다. 휴지통에서 복원한 프로젝트는 비공개 상태다. 다시 게시하려면 수정 화면에서 공개를 선택하고 저장한다.

### 회원별 관리 권한

관리 키로 접속한 최고 관리자만 회원 · 설정에서 권한을 부여하거나 회수할 수 있다. 이름과 구분은 회원이 직접 입력하므로 권한을 부여하기 전에 내 정보에 표시되는 회원 코드를 당사자와 대조한다.

- 일반 회원은 프로젝트를 관리할 수 없다. 기존 회원과 신규 가입자의 기본 권한이다.
- 본인 프로젝트 관리자는 Google 로그인 후 자신이 등록한 프로젝트만 조회·수정·삭제·복원할 수 있다.
- 전체 관리자는 모든 프로젝트와 회원 목록, 트랙 및 구분 설정에 접근할 수 있다. 권한 변경은 할 수 없다.

권한을 받은 회원은 로그인 후 관리 메뉴에서 로그인한 계정으로 관리하기를 선택한다. 서버는 요청마다 권한을 확인한다. 일반 회원으로 변경해도 기존 프로젝트의 소유권은 유지된다. 권한 기능 도입 전의 프로젝트와 관리 키로 등록한 프로젝트는 특정 회원에게 자동 귀속되지 않는다.

### 공동 관리 및 활동 알림

프로젝트에 대표 이미지 URL을 입력하거나 최대 3MB의 JPG, PNG, WebP 파일을 선택한다. 업로드한 파일은 서버에서 JPEG로 변환해 DB에 저장하며 공개 프로젝트에 한해 제공한다.

등록자와 전체 관리자는 프로젝트 목록의 공동 관리자 설정에서 관리 권한이 있는 회원의 10자리 코드를 입력해 공동 수정을 허용하거나 해제할 수 있다. 공동 관리자는 공개 상태를 변경할 수 있다. 프로젝트 삭제와 공동 관리자 지정은 등록자 및 전체 관리자에게만 허용한다.

회원은 본인 댓글을 수정·삭제할 수 있다. 전체 관리자는 댓글 관리에서 공개 프로젝트의 댓글을 삭제할 수 있다. 삭제된 글의 내용은 지우고 답글의 연결은 유지한다.

로그인 후 /me에서 내 프로젝트와 좋아요, 작성한 글을 모아 본다. /notifications에서는 프로젝트의 새 질문 및 답글과 내 글에 달린 직접 답글을 확인한다. 본인의 활동은 제외한다. 관리 키로 생성된 프로젝트는 개인 소유자가 없으므로 알림을 받을 공동 관리자를 지정한다. 상단 종 아이콘은 화면이 활성화된 동안 30초마다 읽지 않은 알림 수를 갱신한다.

### 대시보드와 모바일 점검

전체 관리자와 최고 관리자는 관리 화면 첫 탭에서 가입 회원 수, 프로젝트 공개 상태별 수, 주제별 공개 프로젝트 수와 좋아요·댓글 순위를 볼 수 있다. 댓글 통계는 삭제되지 않은 글과 답글을 합산한다. 본인 프로젝트 관리자는 전체 통계에 접근할 수 없다.

로컬 프론트엔드를 3013 포트에서 실행하고 Chrome이 설치된 환경에서 `cd frontend && node tests/mobile.mjs`를 실행한다. 가상 API 응답으로 모바일 레이아웃을 검사하므로 실제 회원이나 프로젝트를 변경하지 않는다.

운영 설정과 출시 점검 순서는 [배포 안내](DEPLOYMENT.md)를 참고한다.
