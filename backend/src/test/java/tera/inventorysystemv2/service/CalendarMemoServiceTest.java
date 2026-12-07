package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.CalendarMemo;
import tera.inventorysystemv2.domain.UserRole;
import tera.inventorysystemv2.dto.CalendarMemoCreateRequest;
import tera.inventorysystemv2.dto.CalendarMemoDto;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.CalendarMemoRepository;

/**
 * 캘린더 메모 서비스 단위 테스트 — 생성 시 작성자 자동 기록, 타인 삭제 시 403(AccessDeniedException) 검증.
 */
@ExtendWith(MockitoExtension.class)
class CalendarMemoServiceTest {

    @Mock private CalendarMemoRepository calendarMemoRepository;
    @Mock private AppUserRepository appUserRepository;

    @InjectMocks
    private CalendarMemoService calendarMemoService;

    private AppUser user(Long id, UserRole role) {
        AppUser u = new AppUser();
        u.setId(id);
        u.setUserName("이름" + id);
        u.setRole(role);
        return u;
    }

    @Test
    void create_recordsCurrentUserAsAuthor() {
        AppUser author = user(10L, UserRole.SALES);
        when(appUserRepository.findById(10L)).thenReturn(Optional.of(author));
        when(calendarMemoRepository.save(any(CalendarMemo.class)))
                .thenAnswer(inv -> {
                    CalendarMemo m = inv.getArgument(0);
                    m.setId(1L);
                    return m;
                });

        CalendarMemoDto dto = calendarMemoService.create(
                new CalendarMemoCreateRequest(LocalDate.of(2026, 7, 10), "현장 점검 메모"), 10L);

        assertThat(dto.authorUserId()).isEqualTo(10L);
        assertThat(dto.authorName()).isEqualTo("이름10");
        assertThat(dto.content()).isEqualTo("현장 점검 메모");
        assertThat(dto.memoDate()).isEqualTo(LocalDate.of(2026, 7, 10));
    }

    @Test
    void delete_byNonAuthorNonAdmin_throwsForbidden() {
        AppUser author = user(10L, UserRole.SALES);
        CalendarMemo memo = new CalendarMemo();
        memo.setId(5L);
        memo.setAuthor(author);
        AppUser other = user(20L, UserRole.SALES);
        when(calendarMemoRepository.findById(5L)).thenReturn(Optional.of(memo));
        when(appUserRepository.findById(20L)).thenReturn(Optional.of(other));

        assertThatThrownBy(() -> calendarMemoService.delete(5L, 20L))
                .isInstanceOf(AccessDeniedException.class);
        verify(calendarMemoRepository, never()).delete(any());
    }

    @Test
    void delete_byAdmin_succeeds() {
        AppUser author = user(10L, UserRole.SALES);
        CalendarMemo memo = new CalendarMemo();
        memo.setId(5L);
        memo.setAuthor(author);
        AppUser admin = user(99L, UserRole.ADMIN);
        when(calendarMemoRepository.findById(5L)).thenReturn(Optional.of(memo));
        when(appUserRepository.findById(99L)).thenReturn(Optional.of(admin));

        calendarMemoService.delete(5L, 99L);

        verify(calendarMemoRepository).delete(memo);
    }
}
