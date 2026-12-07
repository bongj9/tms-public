#!/usr/bin/env bash
# 블루그린 배포. 사용자 요청이 끊기지 않게 백엔드와 화면을 바꾼다.
#   1) 백엔드 이미지와 화면 파일을 먼저 빌드한다. 테스트·타입 검사가 실패하면 아무것도 바꾸지 않는다
#   2) 지금 쉬고 있는 색(blue/green)으로 새 백엔드를 띄운다
#   3) 새 색이 DB까지 정상(readiness)이 될 때까지 기다린다. 실패하면 옛 색이 계속 일하고 배포만 실패한다
#   4) nginx 가 새 색으로 보내도록 upstream 파일을 바꾸고 reload 한다 (처리 중인 요청은 끊지 않는다)
#   5) 옛 색을 끈다. stop_grace_period 동안 하던 요청을 마치고 내려간다(우아한 종료)
#   6) 화면 파일(ops/bluegreen/web)을 새 것으로 바꾼다. nginx 는 그대로 떠 있다
# 주의: 새 색이 실패해 옛 색이 계속 일하더라도, 새 색이 이미 적용한 DB 마이그레이션은 되돌리지 않는다.
#       그래서 마이그레이션은 옛 버전과도 맞게 "추가 → 다음 배포에서 정리" 로 나눈다 (tis-flyway-migration).
# 실행: 저장소 루트에서 ops/deploy-bluegreen.sh (GitHub Actions deploy.yml 이 부른다)
set -euo pipefail
cd "$(dirname "$0")/.."

UPSTREAM=ops/bluegreen/upstream.conf
WEB=ops/bluegreen/web
# 마운트할 폴더는 미리 만든다. 없으면 docker 가 root 소유로 만들어 배포 사용자가 못 쓴다
mkdir -p "$WEB" uploads
for d in ops/bluegreen "$WEB" uploads; do
  [ -w "$d" ] || { echo "[bluegreen] $d 에 쓸 수 없다 (소유자 확인: ls -ld $d)" >&2; exit 1; }
done

active=$(grep -oE 'backend-(blue|green)' "$UPSTREAM" 2>/dev/null || true)
# upstream 파일이 없어졌어도 지금 돌고 있는 색을 새 버전으로 덮어쓰지 않게, 떠 있는 컨테이너로 확인한다
[ -n "$active" ] || active=$(docker ps --format '{{.Names}}' | grep -oE 'backend-(blue|green)$' | head -1 || true)
if [ "$active" = backend-blue ]; then next=backend-green; else next=backend-blue; fi
echo "[bluegreen] 지금: ${active:-없음} → 새 버전: $next"

# nginx 가 보낼 곳. resolve: 그 색 컨테이너가 다시 떠서 IP 가 바뀌어도 nginx 가 새 IP 를 찾아간다
upstream_line() { echo "upstream tms_backend { zone tms_backend 64k; server $1:8080 resolve; }"; }

# 새 연결을 받는 nginx 작업 프로세스 번호 ("is shutting down" 으로 바뀐 옛 워커는 빠진다)
workers() { docker compose exec -T frontend sh -c "ps -o pid,args | awk '/nginx: worker process\$/{print \$1}'"; }

# reload 는 신호만 보내고 바로 돌아온다. 그 직후 잠깐은 옛 워커가 새 연결을 계속 받아 옛 색으로 보낸다.
# 이때 옛 색을 끄면 그 요청이 502(Connection refused)가 된다. 옛 워커가 모두 물러날 때까지 기다린다
wait_old_workers() {
  local cur
  for _ in $(seq 1 50); do
    # 결과를 먼저 받아 둔다 (pipefail 에서 'workers | grep -q' 는 SIGPIPE 로 잘못 실패할 수 있다)
    cur=$(workers)
    grep -qxF -f <(printf '%s\n' $OLD_WORKERS) <<<"$cur" || return 0
    sleep 0.2
  done
  echo "[bluegreen] 경고: 10초가 지나도 옛 nginx 워커가 남아 있다" >&2
}

# nginx 가 보낼 색을 바꾼다. 파일 쓰기·문법 검사·reload 중 하나라도 실패하면 파일을 원래대로 돌려
# 파일에 적힌 색과 nginx 가 실제로 보내는 색이 어긋나지 않게 한다
# (if 안에서 불리는 함수는 set -e 가 꺼지므로 실패를 하나씩 직접 확인한다)
point_to() {
  local before
  before=$(cat "$UPSTREAM" 2>/dev/null || true)
  if upstream_line "$1" > "$UPSTREAM" && grep -q "$1" "$UPSTREAM" \
     && docker compose exec -T frontend nginx -t \
     && OLD_WORKERS=$(workers) \
     && docker compose exec -T frontend nginx -s reload; then
    wait_old_workers
    return 0
  fi
  if [ -n "$before" ]; then echo "$before" > "$UPSTREAM"; else rm -f "$UPSTREAM"; fi
  return 1
}

# 화면 파일 교체. 해시 이름 조각(assets)을 먼저 넣고, index.html 은 마지막에 이름 바꾸기(mv)로 한 번에 바꾼다.
# 옛 조각은 바로 지우지 않아 이미 열려 있는 화면이 나중에 옛 조각을 받으러 와도 404 가 나지 않는다.
# ponytail: 30일 지난 조각만 정리. 30일 넘게 새로고침 안 한 탭은 새로고침이 필요하다
publish_web() {
  [ -d "$WEB.new" ] || return 0
  mv "$WEB.new/index.html" "$WEB.index.html"
  cp -R "$WEB.new/." "$WEB/"
  mv -f "$WEB.index.html" "$WEB/index.html"
  rm -rf "$WEB.new"
  find "$WEB/assets" -type f -mtime +30 -delete 2>/dev/null || true
}

# 공용 서비스. 설정이 그대로면 compose 가 건드리지 않는다
docker compose up -d db prometheus grafana telegraf

docker compose build "$next"
rm -rf "$WEB.new"
docker build -f frontend-web/Dockerfile --target dist --output "type=local,dest=$WEB.new" .

docker compose up -d --no-deps --force-recreate "$next"

echo "[bluegreen] $next 준비 확인 (최대 180초)"
ready=""
cid=$(docker compose ps -aq "$next")
for i in $(seq 1 60); do
  if docker compose exec -T "$next" curl -fs http://localhost:8080/actuator/health/readiness >/dev/null 2>&1; then
    ready=1; echo "[bluegreen] $next 준비 완료 ($((i * 3))초)"; break
  fi
  # 기동 중 죽으면 docker 가 다시 띄우며 재시작 횟수가 오른다. 180초를 다 기다리지 않고 바로 멈춘다
  if [ "$(docker inspect -f '{{.RestartCount}}' "$cid" 2>/dev/null || echo 0)" -gt 0 ]; then
    echo "[bluegreen] $next 가 기동 중 종료됐다" >&2; break
  fi
  sleep 3
done
if [ -z "$ready" ]; then
  echo "[bluegreen] $next 가 준비되지 않아 배포를 멈춘다. ${active:-옛 버전}이 계속 요청을 받는다" >&2
  docker compose logs --tail 200 "$next" >&2 || true
  docker compose stop "$next" || true
  exit 1
fi

# 블루그린 전환 첫 배포에만: 예전 단일 백엔드(inventory-backend)가 240:8080 을 잡고 있으면 내린다.
# 이 한 번은 nginx 가 8080 을 넘겨받으려고 다시 만들어질 때까지 끊기니 사용자가 없는 시간에 한다.
# 예전 컨테이너 안에만 있던 업로드 파일(납품 PDF·이슈 첨부)은 공용 폴더로 옮긴 뒤에 지운다.
# ponytail: 첫 전환이 끝나면 이 블록은 다시 실행되지 않는다. 다음 PR 에서 지워도 된다
if docker container inspect inventory-backend >/dev/null 2>&1; then
  echo "[bluegreen] 예전 단일 백엔드(inventory-backend) 정리"
  docker stop -t 5 inventory-backend >/dev/null
  # 업로드 폴더는 첫 업로드 때 생긴다. 폴더가 있을 때만 옮긴다
  if docker cp inventory-backend:/app/uploads - >/dev/null 2>&1; then
    if ! docker cp inventory-backend:/app/uploads/. uploads/; then
      echo "[bluegreen] 업로드 파일 복사 실패. 예전 백엔드를 다시 켜고 멈춘다" >&2
      docker start inventory-backend >/dev/null || true
      docker compose stop "$next" || true
      exit 1
    fi
  fi
  docker rm inventory-backend >/dev/null
fi

# 처음엔 upstream 파일과 화면 파일이 있어야 nginx 가 뜬다
[ -f "$UPSTREAM" ] || upstream_line "$next" > "$UPSTREAM"
[ -f "$WEB/index.html" ] || publish_web
# compose 정의(이미지·포트·마운트)가 바뀐 경우에만 nginx 를 다시 만든다(몇 초 끊김, 블루그린 첫 전환 때).
# 화면과 nginx 설정만 바뀐 평소 배포에서는 그대로 두고 reload 로 반영한다
docker compose up -d --no-deps frontend

if ! point_to "$next"; then
  echo "[bluegreen] nginx 전환 실패 (nginx 설정 문법 오류일 수 있다: nginx/default.conf)" >&2
  if [ -n "$active" ] && point_to "$active"; then
    docker compose stop "$next" || true
    echo "[bluegreen] $active 가 계속 요청을 받는다" >&2
  else
    echo "[bluegreen] 되돌리기도 실패. 두 색을 그대로 두니 ops/bluegreen/upstream.conf 와 nginx 를 직접 확인할 것" >&2
  fi
  exit 1
fi

# 전환이 끝나면 옛 색을 바로 끈다. 두 색이 오래 함께 돌면 매일 00:10 작업이 두 번 실행된다
if [ -n "$active" ]; then
  echo "[bluegreen] $active 종료 (처리 중인 요청을 마치고 내려간다)"
  docker compose stop "$active"
fi

publish_web

# 감시 대상 목록(monitoring/prometheus.yml)이 바뀌었을 때만 Prometheus 를 다시 만든다.
# 파일 하나만 마운트해서, git 이 파일을 새로 만들면 신호(HUP)로는 새 내용을 못 읽는다
if ! docker compose exec -T prometheus cat /etc/prometheus/prometheus.yml | cmp -s - monitoring/prometheus.yml; then
  docker compose up -d --no-deps --force-recreate prometheus
fi
echo "[bluegreen] 완료: 지금 요청은 $next 가 받는다"
