package tera.inventorysystemv2.security;

import java.util.Set;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.UserRole;

/**
 * 도메인 행위별 권한 판단 정책.
 *
 * <p>역할(ROLE) 매트릭스만으로 잡히지 않는 "특정 직급 이상에게만 허용" 같은
 * 비즈니스 규칙을 한 곳에 모은다. 같은 정책을 프론트에도 그대로 둬서
 * UI 가시성과 서버 가드가 일치하도록 한다.
 *
 * <p>직급 판단은 문자열 완전일치 화이트리스트가 아니라 {@link JobTitleRank} 의 레벨
 * 임계값으로 한다. jobTitle 은 자유 텍스트라 오타/미등록은 rank 0(권한 없음)으로 처리된다.
 */
public final class UserPermissionPolicy {

    /** 제품/자산 취소(=soft delete) 최소 직급 레벨: 차장(40) 이상. */
    private static final int DELETE_MIN_RANK = 40;

    /** 납품 담당자 지정/추가/변경 최소 직급 레벨: 부장(50) 이상. */
    private static final int ASSIGN_DELIVERY_TEAM_MIN_RANK = 50;

    /** 이미 지정된 납품 담당자 변경 최소 직급 레벨: 부장(50) 이상. */
    private static final int EDIT_DELIVERED_BY_MIN_RANK = 50;

    /** 팀원 납품 건 대리 납품완료(승인) 최소 직급 레벨: 부장(50) 이상 → 부장/소장/실장/상무 포함. */
    private static final int CONFIRM_DELIVERED_MIN_RANK = 50;

    /** 활동 기록 열람 최소 직급 레벨: 부장(50) 이상 → 부장/소장/실장/상무 포함. */
    private static final int VIEW_ACTIVITY_LOG_MIN_RANK = 50;

    /** A/S·이슈 작성자 변경 최소 직급 레벨: 부장(50) 이상. 작성자 본인은 직급과 무관하게 허용. */
    private static final int EDIT_CREATED_BY_MIN_RANK = 50;

    /** 활동 기록 열람 지명 예외(loginId) — 직급/역할과 무관하게 허용. 프론트 permissions.ts 와 동시 수정. */
    private static final Set<String> VIEW_ACTIVITY_LOG_LOGIN_IDS = Set.of("auditor");

    private UserPermissionPolicy() {}

    /**
     * 현재 인증된 사용자(AppUser)를 반환한다. 인증 정보가 없으면 {@link AccessDeniedException}.
     * 전이 권한 판단처럼 "현재 사용자 본인 여부" 를 함께 봐야 하는 곳에서 사용.
     */
    public static AppUser currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof AppUserPrincipal principal)) {
            throw new AccessDeniedException("인증 정보가 없어 권한을 확인할 수 없습니다.");
        }
        return principal.getUser();
    }

    /**
     * 시스템(=납품/자산) 취소(삭제)를 수행할 수 있는지.
     * 정책:
     *   role ∈ {ADMIN, PRODUCTION}  OR  직급 레벨 ≥ 40(차장 이상)
     */
    public static boolean canDeleteProduct(AppUser user) {
        if (user == null) return false;
        // ADMIN, PRODUCTION(생산팀) 은 직급과 무관하게 항상 취소(삭제) 허용.
        // PRODUCTION 은 마스터/제품/자산 DELETE 권한을 부여받았으므로 시스템 취소도 통과시킨다.
        if (user.getRole() == UserRole.ADMIN || user.getRole() == UserRole.PRODUCTION) return true;
        return JobTitleRank.rankOf(user.getJobTitle()) >= DELETE_MIN_RANK;
    }

    /**
     * Spring Security 컨텍스트에서 현재 사용자를 찾아 {@link #canDeleteProduct} 정책을
     * 검사하고, 미충족 시 {@link AccessDeniedException} 으로 끊는다. 서비스 메서드 진입부에서
     * 한 줄로 호출해 사용한다. 인증 자체가 없는 경우(드물지만 테스트/필터 우회)도 거부 처리.
     */
    public static void requireCanDeleteProduct() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof AppUserPrincipal principal)) {
            throw new AccessDeniedException("이 작업을 수행할 권한이 없습니다.");
        }
        if (!canDeleteProduct(principal.getUser())) {
            throw new AccessDeniedException("이 작업을 수행할 권한이 없습니다.");
        }
    }

    /**
     * 납품 담당자(deliveredByUser, =기술지원팀) 를 지정/변경하거나 추가 담당자를 다중 지정할 수 있는지.
     * 정책:
     *   role == ADMIN  OR  직급 레벨 ≥ 50(부장 이상)
     */
    public static boolean canAssignDeliveryTeam(AppUser user) {
        if (user == null) return false;
        if (user.getRole() == UserRole.ADMIN) return true;
        return JobTitleRank.rankOf(user.getJobTitle()) >= ASSIGN_DELIVERY_TEAM_MIN_RANK;
    }

    /**
     * Spring Security 컨텍스트에서 현재 사용자를 찾아 {@link #canAssignDeliveryTeam} 정책을 검사하고,
     * 미충족 시 {@link AccessDeniedException} 으로 끊는다. 납품 담당자(주/추가)를 지정·변경하는 모든
     * mutation 경로(단건/그룹 지정, 그룹 추가 담당자 지정) 진입부에서 한 줄로 호출한다.
     */
    public static void requireCanAssignDeliveryTeam() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof AppUserPrincipal principal)) {
            throw new AccessDeniedException(
                    "납품 담당자를 지정/추가할 권한이 없습니다. 부장급 이상 또는 관리자만 가능합니다.");
        }
        if (!canAssignDeliveryTeam(principal.getUser())) {
            throw new AccessDeniedException(
                    "납품 담당자를 지정/추가할 권한이 없습니다. 부장급 이상 또는 관리자만 가능합니다.");
        }
    }

    /**
     * 팀원의 납품 건을 대신 납품완료(승인)할 수 있는지(상급자 대리 승인).
     * 정책:
     *   role == ADMIN  OR  직급 레벨 ≥ 50(부장 이상 = 부장/소장/실장/상무)
     * 프론트 isSupervisor 게이팅과 거울. 담당자 본인 여부는 호출측에서 별도로 함께 본다.
     */
    public static boolean canConfirmDeliveredForOthers(AppUser user) {
        if (user == null) return false;
        if (user.getRole() == UserRole.ADMIN) return true;
        return JobTitleRank.rankOf(user.getJobTitle()) >= CONFIRM_DELIVERED_MIN_RANK;
    }

    /**
     * 이미 지정된 납품 담당자(기술지원팀)를 다른 사람으로 변경(수정)할 수 있는지.
     * 정책:
     *   role == ADMIN  OR  직급 레벨 ≥ 50(부장 이상)
     */
    public static boolean canEditDeliveredBy(AppUser user) {
        if (user == null) return false;
        // ADMIN 은 기존 정책 일관성을 위해 직급과 무관하게 항상 변경 허용.
        if (user.getRole() == UserRole.ADMIN) return true;
        return JobTitleRank.rankOf(user.getJobTitle()) >= EDIT_DELIVERED_BY_MIN_RANK;
    }

    /**
     * 활동 기록(감사 로그) 열람 권한.
     * 정책:
     *   role == ADMIN  OR  직급 레벨 ≥ 50(부장 이상 = 부장/소장/실장/상무)
     *   OR  loginId ∈ {@link #VIEW_ACTIVITY_LOG_LOGIN_IDS} — 직급 무관 지명 예외
     * 프론트 permissions.ts canViewActivityLog 와 거울.
     */
    public static boolean canViewActivityLog(AppUser user) {
        if (user == null) return false;
        if (user.getRole() == UserRole.ADMIN) return true;
        if (VIEW_ACTIVITY_LOG_LOGIN_IDS.contains(user.getLoginId())) return true;
        return JobTitleRank.rankOf(user.getJobTitle()) >= VIEW_ACTIVITY_LOG_MIN_RANK;
    }

    /** {@link #canViewActivityLog} 미충족 시 {@link AccessDeniedException} 으로 끊는다. */
    public static void requireCanViewActivityLog() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof AppUserPrincipal principal)
                || !canViewActivityLog(principal.getUser())) {
            throw new AccessDeniedException("활동 기록은 부장급 이상 또는 관리자만 볼 수 있습니다.");
        }
    }

    /**
     * Spring Security 컨텍스트에서 현재 사용자를 찾아 {@link #canEditDeliveredBy} 정책을
     * 검사하고, 미충족 시 {@link AccessDeniedException} 으로 끊는다. 이미 지정된 납품
     * 담당자를 다른 사람으로 바꾸는 경로(수정)에서만 호출한다. 최초 지정은 가드 없이 통과.
     */
    public static void requireCanEditDeliveredBy() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof AppUserPrincipal principal)) {
            throw new AccessDeniedException(
                    "기술지원팀(납품 담당자)을 수정할 권한이 없습니다. 부장급 이상만 변경할 수 있습니다.");
        }
        if (!canEditDeliveredBy(principal.getUser())) {
            throw new AccessDeniedException(
                    "기술지원팀(납품 담당자)을 수정할 권한이 없습니다. 부장급 이상만 변경할 수 있습니다.");
        }
    }

    /**
     * A/S·이슈의 작성자(등록한 사람)를 바꿀 수 있는지.
     * 정책:
     *   작성자 본인  OR  role == ADMIN  OR  직급 레벨 ≥ 50(부장 이상 = 부장/소장/실장/상무)
     *
     * <p>작성자는 "이 사람이 올렸다"는 귀속 정보라 아무나 바꾸면 기록의 의미가 없어진다.
     * 다만 활동 기록 도입(2026-07-20) 이전 건은 작성자가 비어 있어 본인 판정이 성립하지 않으므로,
     * 그 건들을 채우는 일은 관리자/부장급의 몫이 된다.
     * 프론트 permissions.ts canEditCreatedBy 와 거울.
     */
    public static boolean canEditCreatedBy(AppUser user, AppUser currentCreatedBy) {
        if (user == null) return false;
        if (user.getRole() == UserRole.ADMIN) return true;
        if (currentCreatedBy != null && currentCreatedBy.getId() != null
                && currentCreatedBy.getId().equals(user.getId())) {
            return true;
        }
        return JobTitleRank.rankOf(user.getJobTitle()) >= EDIT_CREATED_BY_MIN_RANK;
    }

    /** {@link #canEditCreatedBy} 미충족 시 {@link AccessDeniedException} 으로 끊는다. */
    public static void requireCanEditCreatedBy(AppUser currentCreatedBy) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof AppUserPrincipal principal)
                || !canEditCreatedBy(principal.getUser(), currentCreatedBy)) {
            throw new AccessDeniedException(
                    "작성자는 본인 또는 부장급 이상·관리자만 변경할 수 있습니다.");
        }
    }
}
