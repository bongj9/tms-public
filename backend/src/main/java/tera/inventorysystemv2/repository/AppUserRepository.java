package tera.inventorysystemv2.repository;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.UserStatus;

public interface AppUserRepository extends JpaRepository<AppUser, Long> {
    Optional<AppUser> findByLoginIdIgnoreCase(String loginId);

    Optional<AppUser> findByInitialCodeIgnoreCase(String initialCode);

    Optional<AppUser> findByUserNameIgnoreCase(String userName);

    // 이름으로 재직(ACTIVE) 사용자만 매칭 — TimeTree 납품 자동배정에서 퇴사자 오배정 방지.
    Optional<AppUser> findByUserNameIgnoreCaseAndStatus(String userName, UserStatus status);

    // 상급자 알림 브로드캐스트 대상 조회 — 직급(jobTitle)이 화이트리스트에 정확히 일치하는 재직(ACTIVE) 사용자.
    // jobTitle 은 자유 텍스트 컬럼이라 문자열 매칭. 퇴사자(INACTIVE)는 제외한다.
    @Query("SELECT u FROM AppUser u WHERE u.status = tera.inventorysystemv2.domain.UserStatus.ACTIVE "
            + "AND u.jobTitle IN :titles")
    List<AppUser> findActiveByJobTitleIn(@Param("titles") Collection<String> titles);

    // 알림 '모두 읽음' watermark 갱신. 엔티티 dirty-check 대신 직접 UPDATE 로 확실히 반영(flush/readOnly 영향 배제).
    @Modifying
    @Query("UPDATE AppUser u SET u.notificationsReadAt = :readAt WHERE u.id = :id")
    void updateNotificationsReadAt(@Param("id") Long id, @Param("readAt") LocalDateTime readAt);
}
