#!/usr/bin/env bash
#
# 운영(192.0.2.10 도커 MariaDB) → 로컬 테스트 DB 동기화.
# 방식: SSH 로 운영 서버 접속 → `docker exec ... mariadb-dump` 로 전체 덤프(스트리밍)
#       → 로컬에서 gzip 보관 → 로컬 테스트 컨테이너에 복원.
# 마스킹 없음(요청대로 전체 복사). 매일 저녁 5시 10분 launchd 가 호출(아래 plist).
#
# 설정값은 같은 폴더의 sync.env 에 분리(.gitignore 처리). 비밀번호를 커밋하지 않기 위함.

set -euo pipefail

# launchd 는 PATH 가 빈약하므로 직접 보강(brew/도커/시스템 경로).
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ ! -f "$SCRIPT_DIR/sync.env" ]]; then
  echo "[ERROR] $SCRIPT_DIR/sync.env 가 없습니다. sync.env.example 를 복사해 채우세요." >&2
  exit 1
fi
# shellcheck disable=SC1091
source "$SCRIPT_DIR/sync.env"

: "${PROD_SSH:?sync.env 에 PROD_SSH 설정 필요 (예: tera@192.0.2.10)}"
: "${PROD_DB_CONTAINER:=inventory-db}"
: "${PROD_DB_NAME:=inventory_db}"
: "${PROD_DB_ROOT_PW:?sync.env 에 PROD_DB_ROOT_PW 설정 필요}"
: "${LOCAL_DB_CONTAINER:=inventory-db}"
: "${LOCAL_DB_ROOT_PW:?sync.env 에 LOCAL_DB_ROOT_PW 설정 필요}"
: "${BACKUP_DIR:=$HOME/tis-db-backups}"
: "${KEEP:=14}"   # 보관할 덤프 개수(일 단위). 14 = 최근 2주.

mkdir -p "$BACKUP_DIR"
LOG="$BACKUP_DIR/sync.log"
TS="$(date +%Y%m%d_%H%M%S)"
DUMP="$BACKUP_DIR/prod_${TS}.sql.gz"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" | tee -a "$LOG"; }

log "동기화 시작 → $DUMP"

# 1) 운영 덤프 (SSH + docker exec). MYSQL_PWD 로 비번을 ps 노출 없이 전달.
#    --single-transaction: InnoDB 무잠금 일관 스냅샷 / --databases: CREATE DATABASE/USE 포함 → 복원 시 DB 지정 불필요.
if ! ssh -o BatchMode=yes -o ConnectTimeout=15 "$PROD_SSH" \
      "docker exec -e MYSQL_PWD='$PROD_DB_ROOT_PW' -i '$PROD_DB_CONTAINER' \
       mariadb-dump -uroot --single-transaction --routines --triggers --events \
       --databases '$PROD_DB_NAME'" 2>>"$LOG" | gzip > "$DUMP"; then
  log "[ERROR] 운영 덤프 실패 — 네트워크/SSH/컨테이너 확인. (사내망 연결돼 있나요?)"
  rm -f "$DUMP"
  exit 1
fi

# 덤프가 비어있지 않은지(부분 실패 방지) 확인 후에만 복원.
if [[ ! -s "$DUMP" ]] || [[ "$(gzip -dc "$DUMP" | head -c 1 | wc -c)" -eq 0 ]]; then
  log "[ERROR] 덤프가 비어있음 — 복원 중단(기존 로컬 DB 보존)."
  rm -f "$DUMP"
  exit 1
fi
log "덤프 완료 ($(du -h "$DUMP" | cut -f1)). 로컬 복원 시작…"

# 2) 로컬 테스트 컨테이너에 복원 (전체 덮어쓰기).
if ! gzip -dc "$DUMP" | docker exec -e MYSQL_PWD="$LOCAL_DB_ROOT_PW" -i "$LOCAL_DB_CONTAINER" \
      mariadb -uroot 2>>"$LOG"; then
  log "[ERROR] 로컬 복원 실패 — 로컬 도커(db) 가 떠 있나요? (docker compose up -d db)"
  exit 1
fi

# 3) 오래된 덤프 정리(최근 KEEP 개만 유지).
ls -1t "$BACKUP_DIR"/prod_*.sql.gz 2>/dev/null | tail -n +"$((KEEP + 1))" | xargs rm -f 2>/dev/null || true

log "동기화 완료 ✅ (보관 $DUMP)"
