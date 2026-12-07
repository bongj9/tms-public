package tera.inventorysystemv2.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.UserRole;

/**
 * 작성자 변경 권한 단위 테스트.
 *
 * <p>작성자는 "이 사람이 올렸다"는 귀속 정보라 아무나 바꾸면 기록의 의미가 없어진다.
 * 정책: 작성자 본인 OR ADMIN OR 직급 ≥ 50(부장 이상).
 */
class CanEditCreatedByTest {

    private AppUser user(Long id, UserRole role, String jobTitle) {
        AppUser u = new AppUser();
        u.setId(id);
        u.setRole(role);
        u.setJobTitle(jobTitle);
        return u;
    }

    @Test
    void 작성자_본인은_직급이_낮아도_바꿀_수_있다() {
        AppUser me = user(1L, UserRole.ENGINEER, "사원");

        assertThat(UserPermissionPolicy.canEditCreatedBy(me, me)).isTrue();
    }

    @Test
    void 남의_건은_사원_대리급이_바꿀_수_없다() {
        AppUser me = user(1L, UserRole.ENGINEER, "대리");
        AppUser author = user(2L, UserRole.ENGINEER, "사원");

        assertThat(UserPermissionPolicy.canEditCreatedBy(me, author)).isFalse();
    }

    @Test
    void 부장급_이상은_남의_건도_바꿀_수_있다() {
        AppUser author = user(2L, UserRole.ENGINEER, "사원");

        assertThat(UserPermissionPolicy.canEditCreatedBy(user(1L, UserRole.ENGINEER, "부장"), author)).isTrue();
        assertThat(UserPermissionPolicy.canEditCreatedBy(user(1L, UserRole.ENGINEER, "상무"), author)).isTrue();
        // 차장(40)은 기준(50) 미만 — 경계 확인.
        assertThat(UserPermissionPolicy.canEditCreatedBy(user(1L, UserRole.ENGINEER, "차장"), author)).isFalse();
    }

    @Test
    void ADMIN_은_직급과_무관하게_바꿀_수_있다() {
        AppUser admin = user(1L, UserRole.ADMIN, null);
        AppUser author = user(2L, UserRole.ENGINEER, "부장");

        assertThat(UserPermissionPolicy.canEditCreatedBy(admin, author)).isTrue();
    }

    @Test
    void 작성자가_비어있는_옛날_건은_부장급_이상만_채울_수_있다() {
        // 활동 기록 도입(2026-07-20) 이전 건 — 작성자가 null 이라 '본인' 판정이 성립하지 않는다.
        assertThat(UserPermissionPolicy.canEditCreatedBy(user(1L, UserRole.ENGINEER, "사원"), null)).isFalse();
        assertThat(UserPermissionPolicy.canEditCreatedBy(user(1L, UserRole.ENGINEER, "부장"), null)).isTrue();
        assertThat(UserPermissionPolicy.canEditCreatedBy(user(1L, UserRole.ADMIN, null), null)).isTrue();
    }

    @Test
    void 비로그인은_불가() {
        assertThat(UserPermissionPolicy.canEditCreatedBy(null, user(2L, UserRole.ENGINEER, "사원"))).isFalse();
    }
}
