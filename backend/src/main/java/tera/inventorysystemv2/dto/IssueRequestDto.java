package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import tera.inventorysystemv2.domain.IssueCategory;
import tera.inventorysystemv2.domain.IssueStatus;

/**
 * 이슈 응답 DTO. A/S(AsRequestDto) 거울이되 차이점 반영:
 *   * status 타입을 IssueStatus(OPEN=활성/DONE=해결) 로.
 *   * category(IssueCategory, nullable) 추가.
 *   * serviceType / inboundAt / visitDate 계열 제외.
 */
public record IssueRequestDto(
        Long id,
        // 자유 텍스트 접수 건은 product 가 null 이라 아래 product* 필드가 모두 null 이다.
        Long productId,
        String productCode,
        String productName,
        // 연결된 제품(IssueRequest.product)의 생산일(Product.shipDate) — 파생(컬럼 없음).
        LocalDate shipDate,
        String systemSerialNo,
        // 제품을 모를 때 적은 자유 텍스트. product 가 null 인 자유입력 건을 프론트가 표시하는 데 쓴다.
        String freeProductInfo,
        Long customerId,
        String customerName,
        Long siteId,
        String siteName,
        String siteRegion,

        String issueSummary,
        IssueStatus status,
        // 이슈 분류. 미지정이면 null.
        IssueCategory category,
        // 화면 "등록일"(사용자 지정 날짜). 직렬화 "YYYY-MM-DD". 생성 시 미지정이면 오늘로 채워져 항상 non-null.
        LocalDate issueDate,

        Long handledById,
        String handledByName,      // AppUser.userName 에서 조회 (컬럼은 없음)

        LocalDateTime resolvedAt,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,

        // 이슈 건의 영업담당자(등록 직원). 처리 담당자(handledById/Name)와 별개. 미지정이면 null.
        Long salesUserId,
        String salesUserName,         // AppUser.userName 에서 조회 (컬럼은 없음)

        // 연결된 제품(IssueRequest.product)의 조립자/QC 담당자 — 파생(컬럼 없음).
        // product 가 null(자유접수)이면 4개 모두 null.
        Long assembleUserId,
        String assembleUserName,
        Long qcUserId,
        String qcUserName,

        Long siteContactId,
        // 접수 시 선택한 고객사 담당자(CustomerContact) id. 자유입력 건이면 null.
        Long customerContactId,
        // 연결된 고객사 담당자(CustomerContact)에서 파생. 미연결이면 null.
        String customerContactName,
        String customerContactPhone,
        String customerContactPosition,
        String siteContactName,
        String siteContactPhone,
        String siteContactPosition,

        String workReport,

        // 추가 담당자(여러 명). 주 담당자(handledById/handledByName)와 별개로 함께 참여한 등록 직원 목록.
        // 항상 non-null(빈 리스트 가능). 각 원소는 {userId, userName}.
        List<HandlerRef> additionalHandlers,

        // 이 건을 등록한 사람 이름 — 등록 시점의 로그인 사용자. 담당자(handledByName)와 별개다.
        // handledBy 는 등록 시 담당자를 고르면 그 사람이 되므로 작성자와 다를 수 있다.
        // V076 에서 컬럼(fk_created_by_user_id)으로 추가하고 활동 기록으로 백필했다.
        // 활동 기록 도입(2026-07-20) 이전 건은 백필할 근거가 없어 null 이며, 화면에서 직접 채운다.
        String createdByName,
        // 작성자의 app_user.id — 프론트가 '본인 여부'를 이름 대신 id 로 판정하게 한다(동명이인 대비).
        Long createdByUserId
) {}
