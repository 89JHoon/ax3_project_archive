# AX³ 운영 배포 안내

## 1. 데이터베이스

운영 전용 PostgreSQL과 별도의 테스트 DB를 준비한다. 운영 연결에는 TLS를 사용한다. Supabase를 쓰면 Data API에서 아카이브 테이블에 대한 익명 접근과 일반 회원 접근을 차단한다. 브라우저는 Next.js의 `/api` 경로를 통해서만 데이터에 접근한다.

배포 직전 DB를 백업한다. 첫 API 시작 시 테이블과 필요한 열을 생성하므로 해당 DB 사용자의 스키마 권한을 확인한다. PostgreSQL에는 예시 프로젝트를 넣지 않는다. 기존 로컬 SQLite 자료는 자동으로 이전되지 않는다. 테스트용 `TEST_POSTGRES_URL`에는 운영 연결 정보를 넣지 않는다.

## 2. FastAPI

배포 루트는 `backend`이며 Python 3.11 기준이다. 컨테이너 배포는 저장소 루트에서 `docker build -t ax3-api backend`로 빌드한다. 이미지에는 로컬 DB나 환경 파일을 포함하지 않는다. 컨테이너 없이 실행할 경우 `backend`에서 다음 명령을 사용한다.

```sh
python -m pip install -r requirements.txt
python -m uvicorn main:app --host 0.0.0.0 --port "${PORT:-8000}"
```

운영 서비스의 환경변수 관리 화면에서 다음 값을 설정한다.

| 변수 | 설정 |
| --- | --- |
| APP_ENV | production |
| DATABASE_URL | 전용 PostgreSQL 연결 문자열. sslmode는 require, verify-ca 또는 verify-full |
| ADMIN_KEY | 최고 관리자용으로 별도 생성한 32자 이상 임의 문자열 |
| JWT_SECRET | 모든 인스턴스에 공통으로 적용하는 별도 32바이트 이상 임의 값 |
| GOOGLE_CLIENT_ID | 웹 클라이언트 ID |

관리 키와 서명 키는 각각 `openssl rand -hex 32`로 따로 생성한다. 운영 비밀 값은 저장소와 프론트엔드에 넣지 않는다. 운영 API에 HTTPS 주소를 연결하고 상태 검사 경로를 `/health`로 설정한다. DB 연결이 정상인 경우 200을 반환한다.

## 3. Next.js와 로그인

프론트엔드 루트는 `frontend`이며 Node.js 22에서 `npm ci`, `npm run build` 순으로 실행한다. 직접 호스팅하면 `npm start`로 실행한다. Vercel에서는 Next.js 프로젝트의 루트로 `frontend`를 지정한다.

빌드 전에 `APP_ENV=production`, `SITE_ORIGIN=https://archive.example.org`, `API_ORIGIN=https://api.example.org`를 실제 도메인으로 설정한다. 두 주소 모두 경로를 붙이지 않는다. 변경 후 다시 빌드한다. 도메인 DNS 및 인증서는 실제 호스팅 서비스의 연결 정보를 따른다. 3MB 이미지가 JSON으로 인코딩되므로 프록시 요청 본문 한도는 5MB 이상을 권장한다.

Google Cloud의 웹 OAuth 클라이언트에서 승인된 JavaScript 원본에 프론트엔드의 실제 HTTPS 원본을 등록한다. 로그인 테스트 계정과 앱 공개 범위도 확인한다. 미리보기 환경에는 테스트 DB와 별도 인증 설정을 사용한다.

## 4. 출시 전 확인 및 복구

저장소 루트에서 실제 주소로 점검한다.

```sh
node scripts/check-deployment.mjs https://archive.example.org
```

점검 도구는 주요 페이지, API 연결, 인증 쿠키 설정과 비로그인 접근 차단을 확인한다. 실제 Google 계정으로 로그인·로그아웃하고 테스트 프로젝트의 등록, 이미지 업로드, 비공개 전환, 권한 회수와 알림도 확인한다. 장애 시 이전 정상 프론트엔드와 API 버전으로 복귀하고 DB 변경의 호환성을 검토한다. 데이터 복구가 필요하면 백업을 별도 DB에 복원해 검증한 다음 연결을 전환한다.
