-- V018 — 부품 카테고리 마스터 테이블
-- 코드/enum 박힌 카테고리를 데이터로 끌어내 화면에서 추가/삭제/정렬/색상을 관리하기 위한 첫 단계.
-- 이번 V018 에서는 마스터 테이블만 신설하고 시드만 채운다. 실제 part.category / product_part.category_snapshot
-- ENUM 컬럼 타입 변경(VARCHAR 화)은 V019 에서 진행한다.

CREATE TABLE part_category (
    id              BIGINT NOT NULL AUTO_INCREMENT,
    code            VARCHAR(30) NOT NULL,
    label           VARCHAR(80) NOT NULL,
    display_order   INT NOT NULL DEFAULT 0,
    color_token     VARCHAR(30) NULL,
    cable_subtype   TINYINT(1) NOT NULL DEFAULT 0,
    deleted_at      DATETIME(6) NULL,
    created_at      DATETIME(6) NOT NULL DEFAULT NOW(6),
    updated_at      DATETIME(6) NOT NULL DEFAULT NOW(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_part_category_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

-- 현재 PartCategory enum 18종을 그대로 시드.
-- color_token 은 styles-*.css 의 .is-{token} 매핑과 동일. cable 변종은 cable_subtype=1.
-- 범용 CABLE 항목은 V015 이전 레거시 호환용으로만 두고 deleted_at 으로 비활성화 → 신규 등록 옵션엔 안 뜸.
-- code 는 part.category 와 표기 일치(소문자). 프론트엔드 ComponentCategory 도 동일 표기.
INSERT INTO part_category (code, label, display_order, color_token, cable_subtype, deleted_at) VALUES
    ('platform',   '플랫폼',      0,  'platform',   0, NULL),
    ('cpu',        'CPU',         1,  'cpu',        0, NULL),
    ('ram',        'RAM',         2,  'ram',        0, NULL),
    ('gpu',        'GPU',         3,  'gpu',        0, NULL),
    ('npu',        'NPU',         4,  'npu',        0, NULL),
    ('ssd',        'SSD',         5,  'ssd',        0, NULL),
    ('hdd',        'HDD',         6,  'hdd',        0, NULL),
    ('odd',        'ODD',         7,  'odd',        0, NULL),
    ('raid',       'RAID',        8,  'raid',       0, NULL),
    ('nic',        'NIC',         9,  'nic',        0, NULL),
    ('mcp',        'MCP',         10, 'mcp',        0, NULL),
    ('riser',      '라이저',      11, 'riser',      0, NULL),
    ('raid_cable', 'RAID 케이블', 12, 'raid_cable', 1, NULL),
    ('gpu_cable',  'GPU 케이블',  13, 'gpu_cable',  1, NULL),
    ('npu_cable',  'NPU 케이블',  14, 'npu_cable',  1, NULL),
    ('sw',         'S/W',         15, 'sw',         0, NULL),
    ('other',      '기타',        16, 'other',      0, NULL),
    ('cable',      '케이블',      99, 'cable',      0, NOW(6));
