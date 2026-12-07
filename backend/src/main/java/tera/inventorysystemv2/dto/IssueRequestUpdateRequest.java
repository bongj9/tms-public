package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import tera.inventorysystemv2.domain.IssueCategory;
import tera.inventorysystemv2.domain.IssueStatus;

/**
 * 이슈 수정 요청(부분 업데이트). A/S(AsRequestUpdateRequest) 거울이되 차이점 반영:
 *   * category 추가, status 타입을 IssueStatus 로, serviceType / inboundAt / visitDate 제외.
 *   * salesUserId 는 Optional<Long> 3-state 유지(키 생략=유지 / null=해제 / 값=교체).
 *   * additionalHandlerUserIds: null=유지 / 빈 리스트=전체 해제 / 값=set replace.
 */
public record IssueRequestUpdateRequest(
        String issueSummary,
        IssueStatus status,
        // 이슈 분류 변경용. null 이면 변경 안 함(부분 업데이트). 해제는 별도로 지원하지 않는다(A/S serviceType 와 동일 패턴).
        IssueCategory category,
        // 화면 "등록일"(사용자 지정 날짜) 변경용. null 이면 변경 안 함(부분 업데이트, category 와 동일 패턴).
        LocalDate issueDate,
        LocalDateTime resolvedAt,

        // 대상 제품 교체용. null 이면 변경 안 함(기존 product 유지). 값이 있으면 그 제품으로 교체.
        Long productId,
        // 자유 입력 메모 수정용. null 이면 변경 안 함.
        String freeProductInfo,

        Long siteContactId,
        // 접수/수정 시 선택한 고객사 담당자(CustomerContact) id 교체용. null 이면 변경 안 함(부분 업데이트).
        Long customerContactId,
        String siteContactName,
        String siteContactPhone,
        String siteContactPosition,
        String workReport,
        // 처리 담당자 변경용. null 이면 변경 안 함 (기존 handledBy 유지).
        Long handledById,

        // 이슈 건의 영업담당자(등록 직원) 변경용. 3-state(Jackson Optional 역직렬화로 키 유무 구분):
        //   * 키 생략(null Optional 참조) → 변경 안 함(기존 영업담당자 유지).
        //   * "salesUserId": null (Optional.empty) → 영업담당자 해제.
        //   * "salesUserId": 5 (Optional.of)       → 그 직원으로 교체.
        Optional<Long> salesUserId,

        // 추가 담당자(여러 명) 변경용 AppUser id 목록.
        //   * null      → 변경 안 함(기존 추가 담당자 유지).
        //   * 빈 리스트  → 추가 담당자 전체 해제(모두 제거).
        //   * 값 있음    → 그 id 들로 추가 담당자 집합을 통째로 교체(set replace).
        List<Long> additionalHandlerUserIds,
        // 작성자(등록한 사람) 교체용. null 이면 변경 안 함.
        // 활동 기록 도입(2026-07-20) 이전 건은 작성자가 비어 있어 여기서 채운다.
        // 권한: 작성자 본인 / ADMIN / 부장급 이상 (UserPermissionPolicy.canEditCreatedBy).
        Long createdByUserId
) {}
