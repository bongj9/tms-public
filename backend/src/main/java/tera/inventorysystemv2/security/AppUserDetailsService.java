package tera.inventorysystemv2.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.Duration;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import tera.inventorysystemv2.repository.AppUserRepository;

/**
 * JWT 검증 시 사용자 정보를 매 요청마다 DB 에서 조회하면, 일시적 DB 슬로우/락 발생 시
 * 그 짧은 순간 들어온 요청들의 인증이 모두 실패해 무더기로 403 이 발생한다.
 *
 * <p>같은 사용자 정보를 매 요청마다 새로 조회할 필요는 없으므로 60초짜리 in-memory
 * Caffeine 캐시를 둔다. 같은 사용자의 API 호출이 1분 동안 100번 들어와도 DB 조회는
 * 1회. role 변경/비활성화 등 사용자 정보 변경은 늦어도 60초 뒤에 반영되며,
 * 즉시 반영이 필요한 경우 {@link #evict(String)} 으로 무효화 가능.
 */
@Service
public class AppUserDetailsService implements UserDetailsService{
    private static final Duration CACHE_TTL = Duration.ofSeconds(60);

    private final AppUserRepository appUserRepository;
    private final Cache<String, UserDetails> cache = Caffeine.newBuilder()
            .expireAfterWrite(CACHE_TTL)
            .maximumSize(500)
            .build();

    public AppUserDetailsService(AppUserRepository appUserRepository) {
        this.appUserRepository = appUserRepository;
    }

    @Override
    public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
        UserDetails cached = cache.getIfPresent(normalize(username));
        if (cached != null) {
            return cached;
        }
        UserDetails fresh = appUserRepository.findByLoginIdIgnoreCase(username)
                .map(AppUserPrincipal::new)
                .orElseThrow(() -> new UsernameNotFoundException("User not found: " + username));
        cache.put(normalize(username), fresh);
        return fresh;
    }

    /** 사용자 정보 변경(권한/상태/비밀번호) 직후 즉시 반영이 필요할 때 호출. */
    public void evict(String username) {
        if (username != null) {
            cache.invalidate(normalize(username));
        }
    }

    /** 전체 캐시 비우기 — 관리자 작업이나 테스트용. */
    public void evictAll() {
        cache.invalidateAll();
    }

    private static String normalize(String username) {
        return username == null ? "" : username.toLowerCase();
    }
}
