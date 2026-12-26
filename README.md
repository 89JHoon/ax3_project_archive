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
- 브라우저 쿠키로 방문자를 구분한다. 작성자 이름은 본인이 입력하며 신원을 보증하지 않는다.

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
