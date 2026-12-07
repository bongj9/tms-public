package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import tera.inventorysystemv2.domain.AsServiceType;
import tera.inventorysystemv2.domain.AsStatus;

/**
 * Phase 3: memo / receivedAt 제거. 전 필드 optional (부분 업데이트).
 *
 * 대상 제품 변경: productId 를 주면 해당 제품으로 연관을 교체(없는 id 면 404).
 *   * 자유 텍스트(freeProductInfo)도 수정 가능. 단 productId 로 실제 제품을 연결하면 product 연결이 우선한다.
 */
public record AsRequestUpdateRequest(
        String issueSummary,
        AsStatus status,
        LocalDateTime resolvedAt,

        // 대상 제품 교체용. null 이면 변경 안 함(기존 product 유지). 값이 있으면 그 제품으로 교체.
        Long productId,
        // 기존 A/S 건에 추가할 납품 서버 id 목록. null/빈 배열이면 추가하지 않는다.
        List<Long> addProductIds,
        // 기존 A/S 건에서 연결 해제할 서버 id 목록. null/빈 배열이면 제거하지 않는다.
        List<Long> removeProductIds,
        // 자유 입력 메모 수정용. null 이면 변경 안 함.
        String freeProductInfo,
        // 작업 위치 수정용. null 이면 변경 안 함, 빈 문자열이면 저장값을 비운다.
        String deliveryLocation,

        AsServiceType serviceType,
        Long siteContactId,
        // 접수/수정 시 선택한 고객사 담당자(CustomerContact) id 교체용. null 이면 변경 안 함(부분 업데이트).
        // 스냅샷(siteContact* 필드)이 항상 진실이며, 이건 연결 추적용 보조 필드다.
        Long customerContactId,
        String siteContactName,
        String siteContactPhone,
        String siteContactPosition,
        LocalDateTime inboundAt,
        LocalDate visitDate,
        String workReport,
        // 출장 엔지니어 변경용. null 이면 변경 안 함 (기존 handledBy 유지).
        Long handledById,

        // A/S 건의 영업담당자(등록 직원) 변경용. 3-state(Jackson 3 의 Optional 역직렬화로 키 유무 구분):
        //   * 키 생략(null Optional 참조) → 변경 안 함(기존 영업담당자 유지).
        //   * "salesUserId": null (Optional.empty) → 영업담당자 해제.
        //   * "salesUserId": 5 (Optional.of)       → 그 직원으로 교체.
        Optional<Long> salesUserId,

        // 추가 담당자(여러 명) 변경용 AppUser id 목록.
        //   * null      → 변경 안 함(기존 추가 담당자 유지). 다른 부분 업데이트 필드와 동일 의미.
        //   * 빈 리스트  → 추가 담당자 전체 해제(모두 제거).
        //   * 값 있음    → 그 id 들로 추가 담당자 집합을 통째로 교체(set replace).
        List<Long> additionalHandlerUserIds,
        // 작성자(등록한 사람) 교체용. null 이면 변경 안 함.
        // 활동 기록 도입(2026-07-20) 이전 건은 작성자가 비어 있어 여기서 채운다.
        // 권한: 작성자 본인 / ADMIN / 부장급 이상 (UserPermissionPolicy.canEditCreatedBy).
        Long createdByUserId
) {}
