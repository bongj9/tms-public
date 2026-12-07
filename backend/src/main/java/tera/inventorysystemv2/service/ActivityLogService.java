package tera.inventorysystemv2.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.ActivityAction;
import tera.inventorysystemv2.domain.ActivityLog;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.dto.ActivityLogDto;
import tera.inventorysystemv2.dto.PageResponse;
import tera.inventorysystemv2.repository.ActivityLogRepository;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.security.UserPermissionPolicy;

/**
 * 활동 기록 적재/조회 서비스.
 *
 * <p>적재는 {@link #record}(핵심 액션 발생 지점에서 한 줄 호출)로, 조회는 ADMIN 전용
 * 컨트롤러에서 {@link #search} 로 한다. 기록은 부가기능이라 실패가 본 트랜잭션을 깨지 않도록
 * NOT_SUPPORTED 로 별도 처리하고 예외를 삼킨다(알림 발행과 같은 성격).
 */
@Service
public class ActivityLogService {

    private final ActivityLogRepository activityLogRepository;
    private final AppUserRepository appUserRepository;

    public ActivityLogService(ActivityLogRepository activityLogRepository,
                              AppUserRepository appUserRepository) {
        this.activityLogRepository = activityLogRepository;
        this.appUserRepository = appUserRepository;
    }

    /**
     * 활동 기록 한 건 적재. actorUserId 가 null 이면 SecurityContext 의 현재 사용자를 actor 로 쓴다
     * (없으면 actor=null 로 남긴다 — 비대화형 경로 허용). 기록 실패는 본 흐름을 막지 않는다.
     *
     * <p>REQUIRES_NEW 로 별도 트랜잭션에 적재해, 기록이 실패하더라도 호출한 본 트랜잭션에
     * rollback-only 표식이 번지지 않게 한다.
     */
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.REQUIRES_NEW)
    public void record(Long actorUserId, ActivityAction action, String summary,
                       String linkType, String linkRef) {
        try {
            ActivityLog log = new ActivityLog();
            log.setActor(resolveActor(actorUserId));
            log.setAction(action);
            log.setSummary(summary != null && !summary.isBlank() ? summary : action.name());
            log.setLinkType(linkType);
            log.setLinkRef(linkRef);
            activityLogRepository.save(log);
        } catch (RuntimeException ignored) {
            // 활동 기록은 부가기능 — 적재 실패가 본 흐름을 막지 않는다.
        }
    }

    private AppUser resolveActor(Long actorUserId) {
        if (actorUserId != null) {
            return appUserRepository.findById(actorUserId).orElse(null);
        }
        try {
            return UserPermissionPolicy.currentUser();
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    /**
     * 최근순 조회. actorId/from/to/actions 는 모두 옵션 필터. from/to 는 날짜(포함 시작 ~ 포함 끝)
     * 기준으로 [from 00:00, (to+1일) 00:00) 반열린 구간으로 변환한다.
     *
     * <p>actions 가 비어있으면(= 전체) IN 조건 없는 쿼리를, 하나 이상이면 IN 조건 쿼리를 쓴다.
     * 필터는 서버에서 걸어야 페이징·총건수가 필터 결과 기준으로 맞는다(프론트에서 걸면 현재
     * 불러온 페이지 안에서만 걸러져 "더 보기"가 어긋난다).
     */
    @Transactional(readOnly = true)
    public PageResponse<ActivityLogDto> search(Long actorId, LocalDate from, LocalDate to,
                                               List<ActivityAction> actions, int page, int size) {
        LocalDateTime fromDt = from != null ? from.atStartOfDay() : null;
        LocalDateTime toDt = to != null ? to.plusDays(1).atStartOfDay() : null;
        PageRequest pageRequest = PageRequest.of(page, size);
        Page<ActivityLogDto> result = (actions == null || actions.isEmpty()
                ? activityLogRepository.search(actorId, fromDt, toDt, pageRequest)
                : activityLogRepository.searchByActions(actorId, fromDt, toDt, actions, pageRequest))
                .map(ActivityLogDto::from);
        return PageResponse.from(result);
    }
}
