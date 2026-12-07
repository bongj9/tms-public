package tera.inventorysystemv2.security;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.UserRole;

/**
 * 직급 레벨(JobTitleRank) 기반 권한 임계값 회귀 가드.
 *
 * <p>레벨: 사원10·대리20·과장30·차장40·부장50·소장55·실장55·상무60, 미매칭/null→0(fail-closed).
 *  - 취소(canDeleteProduct)       : role∈{ADMIN,PRODUCTION} OR rank≥40
 *  - 담당자 지정(canAssignDeliveryTeam): role==ADMIN OR rank≥50
 * 특히 문자열 셋→레벨 전환으로 '소장(55)'이 두 판정에 새로 포함되는 변화를 잠근다.
 */
class UserPermissionPolicyRankTest {

    private static AppUser user(UserRole role, String jobTitle) {
        AppUser u = new AppUser();
        u.setRole(role);
        u.setJobTitle(jobTitle);
        return u;
    }

    @Test
    void canDeleteProduct_rankThreshold40() {
        assertFalse(UserPermissionPolicy.canDeleteProduct(user(UserRole.SALES, null)));   // rank 0
        assertFalse(UserPermissionPolicy.canDeleteProduct(user(UserRole.SALES, "과장"))); // 30 < 40
        assertTrue(UserPermissionPolicy.canDeleteProduct(user(UserRole.SALES, "차장")));  // 40
        assertTrue(UserPermissionPolicy.canDeleteProduct(user(UserRole.SALES, "소장")));  // 55 (신규 포함)
        assertTrue(UserPermissionPolicy.canDeleteProduct(user(UserRole.PRODUCTION, null))); // role 통과
        assertTrue(UserPermissionPolicy.canDeleteProduct(user(UserRole.ADMIN, null)));      // role 통과
    }

    @Test
    void canAssignDeliveryTeam_rankThreshold50() {
        assertFalse(UserPermissionPolicy.canAssignDeliveryTeam(user(UserRole.SALES, "차장"))); // 40 < 50
        assertTrue(UserPermissionPolicy.canAssignDeliveryTeam(user(UserRole.SALES, "부장")));  // 50
        assertTrue(UserPermissionPolicy.canAssignDeliveryTeam(user(UserRole.SALES, "소장")));  // 55 (신규 포함)
        assertFalse(UserPermissionPolicy.canAssignDeliveryTeam(user(UserRole.PRODUCTION, "과장"))); // role 무통과, 30<50
        assertTrue(UserPermissionPolicy.canAssignDeliveryTeam(user(UserRole.ADMIN, null)));   // role 통과
    }
}
