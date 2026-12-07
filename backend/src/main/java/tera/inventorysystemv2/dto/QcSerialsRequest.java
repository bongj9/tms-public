package tera.inventorysystemv2.dto;

import java.util.List;

/**
 * QC 스크립트가 서버에서 수집한 부품 시리얼 번호 + 담당자 정보를 전송하는 요청 DTO.
 * PATCH /api/products/{productCode}/qc-serials
 *
 * Phase 3 확장:
 *   - mainboardSerialNo / systemUuid / sourceFileName : 제품 본체의 핵심 식별키 3종 저장
 *   - assembleUserId / assembleUserName               : 조립 담당자 동기화
 *   - QcPartSerial 필드명 통일: serialNo→hardwareSerialNo, slotName→slotPosition,
 *                               internalPartCode→companyAssetTag
 */
public record QcSerialsRequest(
        /** 영업담당자 ID (ID로 조회할 경우) */
        Long salesOwnerUserId,
        /** QC담당자 ID (ID로 조회할 경우) */
        Long qcUserId,
        /** 조립 담당자 ID (Phase 3 신규) */
        Long assembleUserId,

        /** 영업담당자 이름 (스크립트 입력 — ID 없을 때 이름으로 조회) */
        String salesOwnerName,
        /** QC담당자 이름 (스크립트 입력 — ID 없을 때 이름으로 조회) */
        String qcUserName,
        /** 조립 담당자 이름 (Phase 3 신규 — ID 없을 때 이름으로 조회) */
        String assembleUserName,

        /** 시스템 시리얼 (dmidecode -s system-serial-number). product.system_serial_no 저장. */
        String systemSerialNo,
        /** 메인보드 시리얼 (Phase 3 신규 — product.mainboard_serial_no 저장, 핵심 식별키). */
        String mainboardSerialNo,
        /** dmidecode 시스템 UUID (Phase 3 신규 — product.system_uuid 저장). */
        String systemUuid,
        /** QC 스크립트 원본 파일명 (Phase 3 신규 — product.source_file_name 저장). */
        String sourceFileName,

        /** 하드웨어에서 자동 수집한 부품 시리얼 목록 */
        List<QcPartSerial> serials,

        /**
         * 수집 사양 JSON (B안 신규 — optional). 납품이력 서버 상세에서 스펙 txt 드롭 시
         * 프론트가 파싱한 사양(CPU/RAM/디스크/NIC/GPU/RAID)을 JSON.stringify 한 문자열.
         * QC 스크립트는 이 필드를 보내지 않으므로 null 허용(무해). 값이 있으면 product.collectedSpec 에 verbatim 저장.
         */
        String collectedSpec,

        /**
         * 수집 사양 원본 txt (신규 — optional). 드롭한 스펙 txt 의 "원본 전체 텍스트"를 그대로 보낸 값.
         * collectedSpec(파싱 JSON)과 별개로 product.collectedSpecRaw 에 verbatim 저장한다.
         * QC 스크립트는 이 필드를 보내지 않으므로 null 허용(무해).
         */
        String collectedSpecRaw
) {
    public record QcPartSerial(
            /** 부품 카테고리 (cpu, ram, ssd, hdd, nic, gpu 등) */
            String category,
            /** 하드웨어 시리얼 번호 (기존 serialNo). */
            String hardwareSerialNo,
            /** 슬롯 위치 (기존 slotName — 예: CPU_0, DIMM_A1, PCI_1). */
            String slotPosition,
            /** lshw/dmidecode 등에서 가져온 장치명 */
            String deviceName,
            /** 사내 자산 번호 (기존 internalPartCode). */
            String companyAssetTag
    ) {}
}
