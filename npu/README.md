# NPU 서버 — Qwen3-8B 서빙 (리벨리온 ATOM)

AI 도우미(TAI)가 부르는 LLM 서버. TMS 코드·DB 는 여기 오지 않는다.
TAI 가 `http://<이 서버>:8000/v1/chat/completions` 로 문장만 보내고 답만 받는다.

## 0. 채울 값 (서버 사양 확정 후)
| 항목 | 위치 | 비고 |
|---|---|---|
| 카드 장수 | `docker-compose.yml` devices, `compile.py` TENSOR_PARALLEL | 둘이 같아야 함 |
| vllm-rbln 이미지 태그 | `docker-compose.yml` image | 리벨리온 개발자 포털 |
| RAM 상한 | `docker-compose.yml` mem_limit | 8B: 32g↑, 32B: 96g↑ |
| 이 서버 IP | TAI 의 `.env` 의 `LLM_URL` | |

## 1. OS 준비 (로키/우분투 어느 쪽이든)
1. 고정 IP, SSH.
2. 리벨리온 드라이버 설치(포털에서 OS·커널 맞는 패키지) → 재부팅 → `rbln-stat` 으로 카드 인식 확인.
3. 도커 설치. `docker run --rm --device /dev/rbln0 <이미지> rbln-stat` 로 컨테이너 안에서도 보이는지 확인.

## 2. 파일 넣기
```bash
# 맥에서
scp -r npu/ root@<NPU서버>:/opt/npu
```

## 3. 컴파일 (한 번, 10~30분)
```bash
cd /opt/npu
docker compose run --rm llm python /models/compile.py
ls models/Qwen3-8B-rbln     # 결과 폴더 확인
```
인터넷이 막힌 서버면 맥에서 `huggingface-cli download Qwen/Qwen3-8B` 로 받아 `hf-cache` 볼륨 위치에 넣는다.

## 4. 서빙
```bash
docker compose up -d
docker compose logs -f llm          # "Uvicorn running on 0.0.0.0:8000" 까지
curl -s localhost:8000/v1/models    # qwen3-8b 보이면 성공
```
도구 호출 확인(TAI 가 쓰는 방식):
```bash
curl -s localhost:8000/v1/chat/completions -H 'Content-Type: application/json' -d '{
  "model":"qwen3-8b",
  "messages":[{"role":"user","content":"타래시스템 2025년 납품 검색해줘"}],
  "tools":[{"type":"function","function":{"name":"searchDeliveries","parameters":{"type":"object","properties":{"customerName":{"type":"string"},"fromDate":{"type":"string"},"toDate":{"type":"string"}}}}}],
  "chat_template_kwargs":{"enable_thinking":false}
}'
```
응답에 `tool_calls` 가 있고 `arguments` 가 JSON 이면 된다. 글로 "searchDeliveries 를 호출..." 이라고 오면 `--tool-call-parser` 가 안 먹은 것.

## 5. TAI 연결
AI 도우미는 TMS 가 아니라 별도 서비스 TAI(같은 서버의 `/opt/TAI` 스택, 포트 8090)가 부른다.
1. TAI 서버(192.0.2.10) → NPU 서버 8000 포트 방화벽 허용.
2. `/opt/TAI/.env` 에 `LLM_URL=http://<NPU서버>:8000` 추가 → `docker compose up -d tai`.
3. `curl -s localhost:8090/tai/api/health` 가 `"llm":"enabled"` 면 연결된 것.
   TMS 화면 오른쪽 아래 ✨ 버튼을 눌러 물어본다.

## 운영
- 모델 교체: `compile.py` 의 MODEL_ID 바꿔 3번 재실행 → compose 의 경로·`--served-model-name` 수정 → `up -d`.
- 32B 로 올릴 때: 카드 3~5장, mem_limit 96g↑, TENSOR_PARALLEL=카드 수.
- 상태: `docker compose ps`, `curl localhost:8000/metrics`.
