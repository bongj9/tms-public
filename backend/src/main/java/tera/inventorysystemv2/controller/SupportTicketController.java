package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.SupportTicketDto;
import tera.inventorysystemv2.dto.SupportTicketSummaryDto;
import tera.inventorysystemv2.dto.SupportTicketUpdateRequest;
import tera.inventorysystemv2.service.SupportTicketService;

/** Teratec 기술지원 케이스. 새 케이스 발행/지원 추가는 POST /api/as-requests(ticketId 선택). */
@RestController
@RequestMapping("/api/support-tickets")
@Tag(name = "기술지원 케이스", description = "장애/요청 단위로 Teratec 지원 건을 묶는 기술지원 케이스 API")
public class SupportTicketController {

    private final SupportTicketService ticketService;

    public SupportTicketController(SupportTicketService ticketService) {
        this.ticketService = ticketService;
    }

    @GetMapping
    @Operation(summary = "케이스 목록 검색", description = "q: #번호·번호·제목·고객사·사이트·사내 S/N·시리얼·모델·증상. status: OPEN|CLOSED|비움.")
    public List<SupportTicketSummaryDto> search(
            @RequestParam(value = "q", defaultValue = "") String query,
            @RequestParam(value = "status", defaultValue = "") String status
    ) {
        return ticketService.search(query, status);
    }

    @GetMapping("/open-suggestions")
    @Operation(summary = "같은 제품 또는 같은 고객사의 진행중 케이스(최대 5)")
    public List<SupportTicketSummaryDto> openSuggestions(
            @RequestParam(value = "productId", required = false) Long productId,
            @RequestParam(value = "customerName", required = false) String customerName
    ) {
        return ticketService.openSuggestions(productId, customerName);
    }

    @GetMapping("/{id:[0-9]+}")
    public SupportTicketDto findById(@PathVariable Long id) {
        return ticketService.findById(id);
    }

    @PatchMapping("/{id:[0-9]+}")
    @Operation(summary = "케이스 제목 수정")
    public SupportTicketDto update(
            @PathVariable Long id,
            @Valid @RequestBody SupportTicketUpdateRequest request
    ) {
        return ticketService.update(id, request);
    }
}
