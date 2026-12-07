package tera.inventorysystemv2.repository;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import tera.inventorysystemv2.domain.Notification;
import tera.inventorysystemv2.domain.NotificationType;

public interface NotificationRepository extends JpaRepository<Notification, Long> {

    /** 해제 표식 존재 여부(멱등 dismiss 용) — 같은 (수신자, 합성 type, linkRef) 표식이 이미 있으면 재삽입 생략. */
    boolean existsByRecipient_IdAndTypeAndLinkRef(Long recipientId, NotificationType type, String linkRef);

    /**
     * 수신자의 특정 합성 type 해제 표식 linkRef 목록 — 합성 생성부에서 제외할 ref 집합.
     * 해당 type(DELIVERY_DUE/TIMETREE_AS_PENDING)은 해제 표식으로만 저장되므로 전부 해제분이다.
     */
    @Query("SELECT n.linkRef FROM Notification n "
            + "WHERE n.recipient.id = :recipientId AND n.type = :type AND n.linkRef IS NOT NULL")
    List<String> findDismissedRefs(
            @Param("recipientId") Long recipientId, @Param("type") NotificationType type);

    /** 특정 수신자의 영속 알림 최신순(Pageable 로 상위 N 제한). */
    List<Notification> findByRecipient_IdOrderByCreatedAtDesc(Long recipientId, Pageable pageable);

    /** 특정 수신자의 안읽음 영속 알림 수. */
    long countByRecipient_IdAndIsReadFalse(Long recipientId);

    /**
     * 특정 수신자의 안읽음 영속 알림을 linkType 별로 집계 → [linkType, count] 행.
     * 탭 배지(예: as_management, issue_management) 카운트용. linkType 화이트리스트로 좁혀 조회한다.
     */
    @Query("SELECT n.linkType, COUNT(n) FROM Notification n "
            + "WHERE n.recipient.id = :recipientId AND n.isRead = false AND n.linkType IN :linkTypes "
            + "AND n.createdAt >= :weekStart "
            + "GROUP BY n.linkType")
    List<Object[]> countUnreadByLinkType(
            @Param("recipientId") Long recipientId, @Param("linkTypes") Collection<String> linkTypes,
            @Param("weekStart") LocalDateTime weekStart);

    /**
     * 특정 수신자의 안읽음 브로드캐스트 알림을 actor(등록자)별로 집계 → [actorId, count] 행.
     * linkType 화이트리스트(as_management/issue_management)로 브로드캐스트만 좁히고, actor 가 null 인
     * 과거 데이터는 제외. 직원 선택 드롭다운의 "이름 옆 신규건수" 배지용. countUnreadByLinkType 거울.
     * 카운트는 항목(distinct linkRef) 수 — 같은 건이 접수+상태변경으로 알림 2개여도 로스터 점 1개와 일치시킨다.
     */
    @Query("SELECT n.actor.id, COUNT(DISTINCT n.linkRef) FROM Notification n "
            + "WHERE n.recipient.id = :recipientId AND n.isRead = false "
            + "AND n.actor IS NOT NULL AND n.linkType IN :linkTypes "
            + "AND n.createdAt >= :weekStart "
            + "GROUP BY n.actor.id")
    List<Object[]> countUnreadByActor(
            @Param("recipientId") Long recipientId, @Param("linkTypes") Collection<String> linkTypes,
            @Param("weekStart") LocalDateTime weekStart);

    /**
     * 이번 주(weekStart 이후) 안읽음 브로드캐스트의 [linkType, linkRef, actorId] 목록.
     * 로스터에서 어느 항목(linkRef)이 미확인인지 점(●) 표시 + actor별 카운트 산출용.
     */
    @Query("SELECT n.linkType, n.linkRef, n.actor.id FROM Notification n "
            + "WHERE n.recipient.id = :recipientId AND n.isRead = false "
            + "AND n.actor IS NOT NULL AND n.linkType IN :linkTypes "
            + "AND n.createdAt >= :weekStart")
    List<Object[]> findUnreadBroadcastRefs(
            @Param("recipientId") Long recipientId, @Param("linkTypes") Collection<String> linkTypes,
            @Param("weekStart") LocalDateTime weekStart);

    /** 단건 읽음 처리 — 본인(수신자) 것만 갱신(반환 1=성공, 0=없음/타인 것). */
    @Modifying
    @Query("UPDATE Notification n SET n.isRead = true "
            + "WHERE n.id = :id AND n.recipient.id = :recipientId AND n.isRead = false")
    int markRead(@Param("id") Long id, @Param("recipientId") Long recipientId);

    /** 전체 읽음 처리 — 해당 수신자의 안읽음 전부(반환=갱신 건수). */
    @Modifying
    @Query("UPDATE Notification n SET n.isRead = true "
            + "WHERE n.recipient.id = :recipientId AND n.isRead = false")
    int markAllRead(@Param("recipientId") Long recipientId);

    /** 탭 단위 읽음 처리 — 해당 수신자의 특정 linkType 안읽음만(탭 진입 시 배지 소거용). */
    @Modifying
    @Query("UPDATE Notification n SET n.isRead = true "
            + "WHERE n.recipient.id = :recipientId AND n.linkType = :linkType AND n.isRead = false")
    int markReadByLinkType(@Param("recipientId") Long recipientId, @Param("linkType") String linkType);
}
