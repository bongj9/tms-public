# 운영 → 로컬 테스트 DB 동기화 (매일 17:10 자동)

운영(192.0.2.10 도커 MariaDB)의 **전체 데이터**를 매일 저녁 5시 10분에 로컬 테스트 DB로 복사합니다.
마스킹 없음(요청대로 전부). SSH + `docker exec mariadb-dump` → 로컬 컨테이너 복원 방식.

## 한 번만 하는 셋업

### 1. 설정 파일 작성
```bash
cd ops/db-sync
cp sync.env.example sync.env
# sync.env 열어서 PROD_SSH, PROD_DB_ROOT_PW, LOCAL_DB_ROOT_PW 채우기
#   - PROD_DB_ROOT_PW: 운영 서버 .env 의 DB_ROOT_PASSWORD
#   - LOCAL_DB_ROOT_PW: 이 repo .env 의 DB_ROOT_PASSWORD
```

### 2. 운영 서버에 SSH 키 등록 (비번 없이 자동 실행되게)
```bash
ssh-copy-id tera@192.0.2.10   # 최초 1회 비번 입력
ssh tera@192.0.2.10 'echo ok' # 비번 없이 ok 나오면 성공
```
> SSH 사용자(`tera`)는 `docker` 명령을 쓸 수 있어야 합니다(docker 그룹 또는 sudo 불필요 설정).

### 3. 수동 1회 테스트 (스케줄 걸기 전에 동작 확인)
```bash
bash ops/db-sync/sync-prod-to-local.sh
# 로그: ~/tis-db-backups/sync.log
```

### 4. 매일 17:10 자동 실행 등록 (launchd)
```bash
cp ops/db-sync/com.teratec.tis.dbsync.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.teratec.tis.dbsync.plist
launchctl list | grep tis.dbsync   # 등록 확인
```
끄려면: `launchctl unload ~/Library/LaunchAgents/com.teratec.tis.dbsync.plist`

## 자주 묻는 것

- **내가 매번 돌려야 하나요?** 아니요. launchd 등록 후엔 매일 17:10 자동 실행됩니다.
- **맥이 꺼져 있으면?** 그날은 건너뜁니다. 잠자기(슬립) 상태였으면 깨어날 때 1회 보충 실행됩니다.
- **사내망 밖(재택 등)이면?** 192.0.2.10 에 접근 못 하므로 실패(로그에 기록). 다음 날 정상 실행.
- **로컬 변경분은?** 매 실행마다 운영 데이터로 **전체 덮어쓰기** 됩니다(테스트 DB라 OK).
- **수동으로 지금 돌리기:** `bash ops/db-sync/sync-prod-to-local.sh`

## 안전장치
- 덤프가 비어 있으면(네트워크 끊김 등) **복원하지 않고 중단** → 기존 로컬 DB 보존.
- `--single-transaction` 으로 운영 무잠금 일관 스냅샷(운영 영향 최소).
- 덤프는 `~/tis-db-backups/` 에 gzip 보관(최근 `KEEP`개, 기본 14개 롤링).
