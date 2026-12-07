package tera.inventorysystemv2.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI inventoryOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("InventorySystemV2 API")
                        .description("TERATEC 서버 납품 및 부품 관리 백엔드 API 문서")
                        .version("v1")
                        .license(new License().name("Internal Use")));
    }
}
