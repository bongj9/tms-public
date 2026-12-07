package tera.inventorysystemv2.security;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithAnonymousUser;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

/**
 * SecurityConfig.exceptionHandling 회귀 가드.
 *
 * <p>핵심 계약: 인증 실패(미로그인/토큰만료)와 인가 실패(권한 부족)를 분리한다.
 *  - 미인증(익명) → 401
 *  - 인증됐으나 역할 부족 → 403
 * 둘 다 프론트 requestJson 이 파싱하는 {"status","message"} JSON 바디를 돌려준다.
 * 이 설정이 없으면 Spring 기본값(Http403ForbiddenEntryPoint)이라 둘 다 403 으로 뭉개져
 * 프론트가 "재로그인" 과 "권한없음" 을 구분하지 못한다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class SecurityExceptionHandlingIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    @WithAnonymousUser
    void anonymousRequestToProtectedEndpointReturns401WithJsonBody() throws Exception {
        mockMvc.perform(get("/api/customers"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.message").exists());
    }

    @Test
    @WithMockUser(username = "sales", roles = {"SALES"})
    void authenticatedButInsufficientRoleReturns403WithJsonBody() throws Exception {
        // DELETE /api/customers/** 는 ADMIN·ENGINEER·PRODUCTION 허용 → SALES 는 URL 게이트에서 거부(403).
        // customer id 존재 여부와 무관하게 필터 단계에서 끊기므로 임의 id 사용.
        mockMvc.perform(delete("/api/customers/999999"))
                .andExpect(status().isForbidden())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.message").exists());
    }

    @Test
    @WithMockUser(username = "engineer", roles = {"ENGINEER"})
    void engineerCanDeleteCustomerSoAuthorizationPasses() throws Exception {
        // 고객사 도메인 삭제를 ENGINEER 에게 허용(삭제 권한 일관성 통일)한 회귀 가드.
        // 인가는 통과해야 하므로 403 이 아니어야 한다(없는 id 라 컨트롤러에서 404).
        mockMvc.perform(delete("/api/customers/999999"))
                .andExpect(status().isNotFound());
    }

    @Test
    @WithMockUser(username = "sales", roles = {"SALES"})
    void enterpriseAssetWriteIsGated_salesForbidden() throws Exception {
        // 엔터프라이즈 자산 쓰기(생성)를 ADMIN·ENGINEER·PRODUCTION 으로 게이팅한 회귀 가드.
        // 예전엔 무게이트라 SALES 도 생성 가능했음 → 이제 URL 게이트에서 403.
        mockMvc.perform(post("/api/enterprise-assets")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"serialNumber\":\"X\"}"))
                .andExpect(status().isForbidden());
    }
}
