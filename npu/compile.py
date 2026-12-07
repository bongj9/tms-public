"""Qwen3-8B → 리벨리온 NPU 바이너리 컴파일. 한 번만 실행한다(10~30분).

  docker compose run --rm llm python /models/compile.py

옵션을 바꾸면(시퀀스 길이·배치·카드 수) 다시 실행해야 한다.
컴파일 시 정한 값은 '상한' 이다. 짧은 요청은 짧게 처리되고, 배치 초과 요청은 vllm 이 줄을 세운다.
"""
import os
from optimum.rbln import RBLNAutoModelForCausalLM

MODEL_ID = os.environ.get("MODEL_ID", "Qwen/Qwen3-8B")
OUT_DIR = os.environ.get("OUT_DIR", "/models/Qwen3-8B-rbln")
# 카드 장수. docker-compose.yml devices 개수와 같아야 한다.
TENSOR_PARALLEL = int(os.environ.get("TENSOR_PARALLEL", "1"))
# TMS 대화: 시스템 프롬프트 + 도구 설명 + 최근 20 메시지 + 검색 결과 20행 ≈ 4~6K. 16K 면 여유.
MAX_SEQ_LEN = int(os.environ.get("MAX_SEQ_LEN", "16384"))
# 동시 처리 요청 수. 사내 12명 기준 4 면 충분, 카드 여유 있으면 8.
BATCH_SIZE = int(os.environ.get("BATCH_SIZE", "4"))

print(f"compile {MODEL_ID} -> {OUT_DIR} (tp={TENSOR_PARALLEL}, seq={MAX_SEQ_LEN}, batch={BATCH_SIZE})")
model = RBLNAutoModelForCausalLM.from_pretrained(
    MODEL_ID,
    export=True,
    rbln_max_seq_len=MAX_SEQ_LEN,
    rbln_batch_size=BATCH_SIZE,
    rbln_tensor_parallel_size=TENSOR_PARALLEL,
)
model.save_pretrained(OUT_DIR)
print("done:", OUT_DIR)
