package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import tera.inventorysystemv2.domain.AsServiceType;
import tera.inventorysystemv2.domain.AsStatus;

/**
 * Phase 3:
 *   * memo / handledByName / receivedAt 컬럼 제거에 따라 필드 삭제.
 *   * handler 이름은 AppUser 조인으로 조회 → handledByName 을 DTO 에 다시 포함 (UI 호환 유지).
 */
public record AsRequestDto(
        Long id,
        // 자유 텍스트 접수 건은 product 가 null 이라 아래 product* 필드가 모두 null 이다.
        Long productId,
        String productCode,
        String productName,
        // 연결된 제품(AsRequest.product)의 생산일(Product.shipDate) — 파생(컬럼 없음).
        // A/S 에서 "납품 정보 보기"로 납품 상세(그룹키=customerId+shipDate+productName+siteId)를 열 때 필요.
        // product 가 null(자유접수)이면 null.
        LocalDate shipDate,
        String systemSerialNo,
        // 동일 A/S 건에 연결된 전체 납품 서버. 기존 대표 제품 필드는 하위 호환용으로 유지.
        List<AsProductRef> linkedProducts,
        // 제품을 모를 때 적은 자유 텍스트. product 가 null 인 자유입력 건을 프론트가 표시하는 데 쓴다.
        String freeProductInfo,
        Long customerId,
        String customerName,
        Long siteId,
        String siteName,
        String siteRegion,
        // A/S 접수 시 저장한 작업 위치. 기존 데이터는 null 이며 프론트가 siteName 으로 폴백한다.
        String deliveryLocation,

        String issueSummary,
        AsStatus status,

        Long handledById,
        String handledByName,      // AppUser.userName 에서 조회 (컬럼은 없음)

        LocalDateTime resolvedAt,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,

        // A/S 건의 영업담당자(등록 직원). 처리 담당자(handledById/Name)와 별개. 미지정이면 null.
        Long salesUserId,
        String salesUserName,         // AppUser.userName 에서 조회 (컬럼은 없음)

        // 연결된 제품(AsRequest.product)의 조립자/QC 담당자 — 파생(컬럼 없음).
        // Product.assembleUser/qcUser(AppUser)에서 id·userName 을 끌어온다.
        // product 가 null(자유접수)이면 4개 모두 null.
        Long assembleUserId,
        String assembleUserName,
        Long qcUserId,
        String qcUserName,

        // 처리 유형 & 연관
        AsServiceType serviceType,
        Long siteContactId,
        // 접수 시 선택한 고객사 담당자(CustomerContact) id. 자유입력 건이면 null.
        // 현장 담당자 스냅샷(siteContact* 필드)이 항상 진실이고, 이건 연결 추적용이다.
        Long customerContactId,
        // 연결된 고객사 담당자(CustomerContact)에서 파생. 미연결이면 null.
        String customerContactName,
        String customerContactPhone,
        String customerContactPosition,
        String siteContactName,
        String siteContactPhone,
        String siteContactPosition,

        LocalDateTime inboundAt,
        LocalDate visitDate,
        String workReport,

        // 추가 담당자(여러 명). 주 담당자(handledById/handledByName)와 별개로 함께 참여한 등록 직원 목록.
        // 항상 non-null(빈 리스트 가능). 각 원소는 {userId, userName}.
        List<HandlerRef> additionalHandlers,

        // 처리자(주 담당)가 변경된 진행 중 건이면 "이전이름 → 새이름" (변경 이력에서 파생, 컬럼 없음).
        // 목록에서 담당 교체를 한눈에 보여주는 용도. 건이 완료되면 null 로 내려가 표시가 사라진다.
        String recentHandlerChange,
        // 그 변경을 실행한 사람 이름과 시각 (툴팁 "변경: 홍부장 · 7/23" 용). change 가 null 이면 함께 null.
        String recentHandlerChangeBy,
        LocalDateTime recentHandlerChangeAt,

        // 이 건을 등록한 사람 이름 — 접수 시점의 로그인 사용자. 담당자(handledByName)와 별개다.
        // V076 에서 컬럼(fk_created_by_user_id)으로 추가하고 활동 기록으로 백필했다.
        // 활동 기록 도입(2026-07-20) 이전 건은 백필할 근거가 없어 null 이며, 화면에서 직접 채운다.
        String createdByName,
        // 작성자의 app_user.id — 프론트가 '본인 여부'를 이름 대신 id 로 판정하게 한다(동명이인 대비).
        Long createdByUserId,
        // 기술지원 케이스 번호(#N). TeraEnt 케이스와 같은 번호 흐름. 케이스 없는 건은 null.
        Long ticketId
) {}
