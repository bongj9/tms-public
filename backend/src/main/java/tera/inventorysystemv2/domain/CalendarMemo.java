package tera.inventorysystemv2.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/**
 * 캘린더 날짜 메모 — 기술지원 대시보드/캘린더보기 주간 뷰에서 날짜별로 표시되는 자유 메모.
 * <p>날짜(memoDate) 기준으로 조회하며, 작성자(author)는 탈퇴 대비 nullable(FK ON DELETE SET NULL)이다.
 */
@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(
        name = "calendar_memo",
        indexes = {
                @Index(name = "idx_calendar_memo_memo_date", columnList = "memo_date")
        }
)
public class CalendarMemo {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 메모 대상 날짜. 주간 뷰 조회 키(범위 필터). */
    @Column(name = "memo_date", nullable = false)
    private LocalDate memoDate;

    /** 메모 본문. 최대 2000자(검증은 DTO에서). */
    @Column(name = "content", nullable = false, columnDefinition = "TEXT")
    private String content;

    /** 작성자. 탈퇴 대비 nullable — FK ON DELETE SET NULL. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fk_author_user_id")
    private AppUser author;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
