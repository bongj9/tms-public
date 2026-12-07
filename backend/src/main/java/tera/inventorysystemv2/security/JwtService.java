package tera.inventorysystemv2.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import java.security.Key;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Date;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tera.inventorysystemv2.domain.AppUser;

@Service
public class JwtService {

    // 만료 정책 기준 시간대: 한국시간. 로그인 시각과 무관하게 "다음 오전 8시(KST)"에 일괄 만료한다.
    private static final ZoneId KST = ZoneId.of("Asia/Seoul");

    private final Key signingKey;

    public JwtService(
            @Value("${app.jwt.secret}") String secret
    ) {
        // 운영 보호: 코드 단의 fallback default 를 제거해 JWT_SECRET 미설정이면 즉시 부팅 실패.
        // 추가로 Base64 디코딩 후 256-bit(32바이트) 미만이면 약한 키이므로 명시적 거부.
        byte[] keyBytes;
        try {
            keyBytes = Decoders.BASE64.decode(secret);
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException(
                    "app.jwt.secret 은 Base64 로 인코딩된 값이어야 합니다.", e);
        }
        if (keyBytes.length < 32) {
            throw new IllegalStateException(
                    "app.jwt.secret 은 Base64 디코딩 시 256-bit(32바이트) 이상이어야 합니다. " +
                    "현재 " + keyBytes.length + "바이트. 운영 환경에서는 무작위 64바이트 이상 권장.");
        }
        this.signingKey = Keys.hmacShaKeyFor(keyBytes);
    }

    /**
     * 주어진 시각 이후 가장 가까운 오전 8시(KST)를 만료 시각으로 계산한다.
     * 예) 06:00 로그인 → 같은 날 08:00 만료. 09:00 로그인 → 다음 날 08:00 만료.
     * 정확히 08:00 이면 다음 날 08:00(즉시 만료 방지).
     */
    private static Instant nextKstEightAm(Instant from) {
        ZonedDateTime nowKst = from.atZone(KST);
        ZonedDateTime eight = nowKst.toLocalDate().atTime(8, 0).atZone(KST);
        if (!eight.isAfter(nowKst)) {
            eight = eight.plusDays(1);
        }
        return eight.toInstant();
    }

    public String generateToken(AppUser user) {
        Instant now = Instant.now();
        // 만료를 "다음 오전 8시(KST)"로 고정 — 로그인 시각과 무관, 매일 오전 8시 전원 일괄 만료.
        Instant expiresAt = nextKstEightAm(now);

        return Jwts.builder()
                .subject(user.getLoginId())
                .claim("uid", user.getId())
                .claim("role", user.getRole().name())
                .claim("name", user.getUserName())
                .issuedAt(Date.from(now))
                .expiration(Date.from(expiresAt))
                .signWith(signingKey)
                .compact();
    }

    public String extractLoginId(String token) {
        return parseClaims(token).getSubject();
    }

    public boolean isTokenValid(String token, AppUserPrincipal principal) {
        Claims claims = parseClaims(token);
        String username = claims.getSubject();
        Date expirationDate = claims.getExpiration();
        return username.equalsIgnoreCase(principal.getUsername())
                && expirationDate != null
                && expirationDate.toInstant().isAfter(Instant.now());
    }

    private Claims parseClaims(String token) {
        return Jwts.parser()
                .verifyWith((javax.crypto.SecretKey) signingKey)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }
}
