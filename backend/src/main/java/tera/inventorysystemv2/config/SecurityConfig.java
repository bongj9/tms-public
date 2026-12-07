package tera.inventorysystemv2.config;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import tera.inventorysystemv2.security.JwtAuthenticationFilter;

@Configuration
@EnableWebSecurity
public class SecurityConfig {
    private final JwtAuthenticationFilter jwtAuthenticationFilter;

    public SecurityConfig(JwtAuthenticationFilter jwtAuthenticationFilter) {
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
                .cors(Customizer.withDefaults())
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(
                                "/api/auth/login",
                                "/swagger-ui.html",
                                "/swagger-ui/**",
                                "/v3/api-docs/**",
                                // 운영 모니터링 엔드포인트 — 내부 망 / 도커 네트워크에서만 접근 가정
                                "/actuator/health",
                                "/actuator/health/**",
                                "/actuator/info",
                                "/actuator/prometheus"
                        ).permitAll()
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        // 납품 서버 스크립트 전용 QC 문서 수집 — JWT 가 아닌 X-QC-Token 헤더로
                        // 컨트롤러에서 직접 인가한다. 다른 /api/products/** 규칙보다 먼저 와야 매칭됨.
                        .requestMatchers(HttpMethod.POST, "/api/products/*/qc-document").permitAll()
                        // 캘린더 실시간 갱신 SSE — 브라우저 EventSource 가 Authorization 헤더를 못 붙이므로
                        // JWT 를 ?token= 쿼리파라미터로 받아 DashboardController 가 직접 검증한다(qc-document 와 동일 방식).
                        .requestMatchers(HttpMethod.GET, "/api/dashboard/stream").permitAll()
                        // 알림 SSE — EventSource 는 헤더 불가라 컨트롤러가 ?token= 을 직접 검증(대시보드 스트림과 동일)
                        .requestMatchers(HttpMethod.GET, "/api/notifications/stream").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/users/**").authenticated()
                        .requestMatchers("/api/users/**").hasRole("ADMIN")
                        .requestMatchers("/api/admin/**").hasRole("ADMIN")
                        // 활동 기록 — role 만으로 판단 불가(부장급 직급 + 지명 예외 포함).
                        // 컨트롤러의 UserPermissionPolicy.requireCanViewActivityLog() 가 인가를 강제한다.
                        .requestMatchers("/api/activity-logs/**").authenticated()

                        // 마스터 데이터·자산·A/S 의 mutating(쓰기/수정/삭제)는 권한 분리.
                        // POST/PUT/PATCH 는 ADMIN+ENGINEER+PRODUCTION.
                        // DELETE 는: 고객사 도메인·A/S·이슈·부품 = ADMIN+ENGINEER+PRODUCTION,
                        //           제품·자산·부품카테고리 = ADMIN+PRODUCTION 전용.
                        // PRODUCTION(생산팀)은 ENGINEER 의 쓰기 권한에 더해, 마스터/제품/자산/A/S 의 DELETE 까지
                        // 가진다(요청에 따라 ENGINEER 보다 강한 삭제 권한 — 사실상 ADMIN 에 준함).
                        // 사용자/관리(/api/users, /api/admin)만 ADMIN 전용으로 남는다.
                        // 부품 마스터(/api/parts/**) 는 ENGINEER 도 삭제 허용(운영 중 즉시 정리용).
                        .requestMatchers(HttpMethod.DELETE, "/api/parts/**")
                                .hasAnyRole("ADMIN", "ENGINEER", "PRODUCTION")
                        // A/S(일반/엔터프라이즈)·이슈 삭제는 ENGINEER 도 허용(현장 처리 인력이 직접 정리).
                        // 이슈(/api/issue-requests/**)는 A/S 와 동일 게이팅(나머지 GET/POST/PATCH 는 인증만).
                        .requestMatchers(HttpMethod.DELETE,
                                "/api/as-requests/**", "/api/enterprise-as-requests/**",
                                "/api/issue-requests/**"
                        ).hasAnyRole("ADMIN", "ENGINEER", "PRODUCTION")
                        // 고객사 도메인(고객사·현장·담당자) 삭제는 A/S·이슈·부품과 동일하게 ENGINEER 도 허용.
                        // (현장 인력이 잘못 등록한 고객/현장/담당자를 직접 정리 — 삭제 권한 일관성 통일)
                        .requestMatchers(HttpMethod.DELETE,
                                "/api/customers/**", "/api/sites/**", "/api/site-contacts/**",
                                "/api/customer-contacts/**"
                        ).hasAnyRole("ADMIN", "ENGINEER", "PRODUCTION")
                        // 엔터프라이즈 자산 삭제는 기술지원(ENGINEER)도 허용(현장 인력이 직접 정리).
                        .requestMatchers(HttpMethod.DELETE,
                                "/api/enterprise-assets/**"
                        ).hasAnyRole("ADMIN", "ENGINEER", "PRODUCTION")
                        // 완본체 PDF 삭제는 업로드(POST /api/products/group/pdf)와 동일하게 인증만 요구한다.
                        // 아래 제품 DELETE(ADMIN·PRODUCTION 전용)보다 먼저 와야 매칭됨 — 납품 row 가 아닌 첨부 파일 정리이므로.
                        .requestMatchers(HttpMethod.DELETE, "/api/products/pdf/**").authenticated()
                        // "내가 아니에요"(본인을 납품 담당에서 제외)는 로그인 사용자 누구나 자기 자신에게만
                        // 수행하므로 인증만 요구한다. 아래 제품 DELETE(ADMIN·PRODUCTION)보다 먼저 와야 매칭됨.
                        .requestMatchers(HttpMethod.DELETE, "/api/products/*/delivery-assignees/me").authenticated()
                        // 제품·부품카테고리 삭제는 여전히 ADMIN·PRODUCTION 전용(납품 데이터 보호).
                        .requestMatchers(HttpMethod.DELETE,
                                "/api/part-categories/**",
                                "/api/products/**", "/api/product-groups/**"
                        ).hasAnyRole("ADMIN", "PRODUCTION")
                        // 엔터프라이즈 자산 쓰기(생성/수정/host-name)도 import·삭제와 동일 게이팅.
                        // 예전엔 단건 POST/PUT/PATCH 가 무게이트라 로그인만 하면 누구나 자산 대장을
                        // 생성·수정 가능하던 비대칭 — 비인가 쓰기 차단(POST /** 는 import/preview·commit 포함).
                        .requestMatchers(HttpMethod.POST,
                                "/api/part-categories/**", "/api/parts/**",
                                "/api/enterprise-assets/**"
                        ).hasAnyRole("ADMIN", "ENGINEER", "PRODUCTION")
                        .requestMatchers(HttpMethod.PUT,
                                "/api/part-categories/**", "/api/parts/**",
                                "/api/enterprise-assets/**"
                        ).hasAnyRole("ADMIN", "ENGINEER", "PRODUCTION")
                        .requestMatchers(HttpMethod.PATCH,
                                "/api/enterprise-assets/**"
                        ).hasAnyRole("ADMIN", "ENGINEER", "PRODUCTION")
                        // 배송 처리(택배 → 바로 납품완료): SALES 제외, ADMIN·PRODUCTION·ENGINEER 만.
                        // 다른 납품 PATCH(confirm-delivered/delivered-by)는 서비스 레이어에서 인가하지만,
                        // 배송 처리는 '담당자 본인' 제약을 두지 않으므로 여기서 역할 게이트를 명시한다.
                        .requestMatchers(HttpMethod.PATCH,
                                "/api/products/group/ship-delivered"
                        ).hasAnyRole("ADMIN", "PRODUCTION", "ENGINEER")
                        // 캘린더 납품예정일 분할/일괄 이동: 서비스 레이어 requireCanAssignDeliveryTeam 이
                        // 실질 방어지만, 방어심도 일관성을 위해 URL 레벨에서도 역할 게이트를 명시한다.
                        .requestMatchers(HttpMethod.PATCH,
                                "/api/products/delivery-scheduled-date"
                        ).hasAnyRole("ADMIN", "PRODUCTION", "ENGINEER")
                        .anyRequest().authenticated()
                )
                // 인증 실패(토큰 만료/미로그인)와 인가 실패(권한/직급 부족)를 분리한다.
                // 이 설정이 없으면 Spring 기본값(Http403ForbiddenEntryPoint)이라 둘 다 403 으로 뭉개져
                // 프론트가 "재로그인해야 함" 과 "권한 없음" 을 구분하지 못한다.
                //  - 미인증(익명) → 401: 프론트가 이걸 받으면 자동 로그아웃/재로그인 유도.
                //  - 인가 실패 → 403 + AccessDeniedException 메시지(예: "부장급 또는 관리자만 가능합니다").
                //    서비스 레이어 UserPermissionPolicy 가 던지는 한글 메시지가 그대로 프론트 토스트로 노출됨.
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((req, res, e) ->
                                writeJsonError(res, HttpServletResponse.SC_UNAUTHORIZED,
                                        "인증이 필요합니다. 다시 로그인해 주세요."))
                        .accessDeniedHandler((req, res, e) ->
                                writeJsonError(res, HttpServletResponse.SC_FORBIDDEN,
                                        e.getMessage() != null ? e.getMessage() : "이 작업을 수행할 권한이 없습니다."))
                )
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    /** 프론트 requestJson 이 파싱하는 {"status","message"} JSON 에러 바디를 직접 쓴다. */
    private static void writeJsonError(HttpServletResponse res, int status, String message) throws IOException {
        res.setStatus(status);
        res.setContentType("application/json;charset=UTF-8");
        res.getWriter().write("{\"status\":" + status + ",\"message\":\"" + jsonEscape(message) + "\"}");
    }

    private static String jsonEscape(String s) {
        return s.replace("\\", "\\\\").replace("\"", "\\\"");
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        // 개발(localhost) + 사내 망 사설 IP 대역(RFC1918) 만 허용.
        // - 10.0.0.0/8
        // - 172.16.0.0 ~ 172.31.255.255 (정확히 16~31, 공인 IP 인 172.32+ 와 172.2.x.x 는 제외)
        // - 192.168.0.0/16
        // 이전엔 '172.2*.*' 와일드카드로 172.20~29 외에 172.2.x.x 같은 공인 IP 도 매칭되던 버그.
        configuration.setAllowedOriginPatterns(List.of(
                "http://localhost:*",  "https://localhost:*",
                "http://127.0.0.1:*",  "https://127.0.0.1:*",
                "http://10.*",         "https://10.*",
                "http://172.16.*",     "https://172.16.*",
                "http://172.17.*",     "https://172.17.*",
                "http://172.18.*",     "https://172.18.*",
                "http://172.19.*",     "https://172.19.*",
                "http://172.20.*",     "https://172.20.*",
                "http://172.21.*",     "https://172.21.*",
                "http://172.22.*",     "https://172.22.*",
                "http://172.23.*",     "https://172.23.*",
                "http://172.24.*",     "https://172.24.*",
                "http://172.25.*",     "https://172.25.*",
                "http://172.26.*",     "https://172.26.*",
                "http://172.27.*",     "https://172.27.*",
                "http://172.28.*",     "https://172.28.*",
                "http://172.29.*",     "https://172.29.*",
                "http://172.30.*",     "https://172.30.*",
                "http://172.31.*",     "https://172.31.*",
                "http://192.168.*",    "https://192.168.*"
        ));
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    public FilterRegistrationBean<JwtAuthenticationFilter> jwtFilterRegistration(JwtAuthenticationFilter filter) {
        FilterRegistrationBean<JwtAuthenticationFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
