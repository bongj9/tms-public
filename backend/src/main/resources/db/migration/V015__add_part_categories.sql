-- V015 — 부품 카테고리 5종 추가
-- RAID/GPU/NPU 전용 케이블, ODD, S/W

ALTER TABLE part
    MODIFY COLUMN category enum(
        'CABLE',
        'CPU',
        'GPU',
        'GPU_CABLE',
        'HDD',
        'NIC',
        'NPU',
        'NPU_CABLE',
        'ODD',
        'OTHER',
        'PLATFORM',
        'RAID',
        'RAID_CABLE',
        'RAM',
        'RISER',
        'SSD',
        'SW'
    ) NOT NULL;

ALTER TABLE product_part
    MODIFY COLUMN category_snapshot enum(
        'CABLE',
        'CPU',
        'GPU',
        'GPU_CABLE',
        'HDD',
        'NIC',
        'NPU',
        'NPU_CABLE',
        'ODD',
        'OTHER',
        'PLATFORM',
        'RAID',
        'RAID_CABLE',
        'RAM',
        'RISER',
        'SSD',
        'SW'
    ) NOT NULL;
