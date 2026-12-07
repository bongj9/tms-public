package tera.inventorysystemv2;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling // 캘린더 SSE 하트비트(@Scheduled) 용
public class InventorySystemV2Application {

    public static void main(String[] args) {
        SpringApplication.run(InventorySystemV2Application.class, args);
    }

}
