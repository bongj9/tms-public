package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.EnterpriseSupportTicketCreateRequest;
import tera.inventorysystemv2.dto.EnterpriseSupportTicketDto;
import tera.inventorysystemv2.dto.EnterpriseSupportTicketSummaryDto;
import tera.inventorysystemv2.dto.EnterpriseSupportTicketUpdateRequest;
import tera.inventorysystemv2.security.AppUserPrincipal;
import tera.inventorysystemv2.service.EnterpriseSupportTicketService;

/** 새 접수로 티켓 발행/조치 추가는 POST /api/enterprise-as-requests(ticketId 선택). 여기 POST 는 기존 건 묶음 발행. */
@RestController
@RequestMapping("/api/enterprise-support-tickets")
@Tag(name = "엔터프라이즈 기술지원 케이스", description = "장애/요청 단위로 지원 건을 묶는 기술지원 케이스 API")
public class EnterpriseSupportTicketController {

    private final EnterpriseSupportTicketService ticketService;

    public EnterpriseSupportTicketController(EnterpriseSupportTicketService ticketService) {
        this.ticketService = ticketService;
    }

    @GetMapping
    @Operation(summary = "케이스 목록 검색", description = "q: #번호·번호·제목·사업명·지원 증상·서버 시리얼/호스트명. status: OPEN|CLOSED|비움.")
    public List<EnterpriseSupportTicketSummaryDto> search(
            @RequestParam(value = "q", defaultValue = "") String query,
            @RequestParam(value = "status", defaultValue = "") String status
    ) {
        return ticketService.search(query, status);
    }

    @PostMapping
    @Operation(summary = "기존 기술지원 건을 묶어 케이스 생성", description = "entryIds 는 모두 케이스가 없어야 한다(이미 묶인 건이 있으면 400). 한 트랜잭션.")
    public EnterpriseSupportTicketDto create(
            @Valid @RequestBody EnterpriseSupportTicketCreateRequest request,
            Authentication authentication
    ) {
        Long userId = authentication != null && authentication.getPrincipal() instanceof AppUserPrincipal principal
                ? principal.getUserId() : null;
        return ticketService.create(request, userId);
    }

    @GetMapping("/open-suggestions")
    @Operation(summary = "같은 서버(리비전 무관) 또는 같은 사업의 진행중 케이스(최대 5)")
    public List<EnterpriseSupportTicketSummaryDto> openSuggestions(
            @RequestParam(value = "assetId", required = false) Long assetId,
            @RequestParam(value = "projectName", required = false) String projectName
    ) {
        return ticketService.openSuggestions(assetId, projectName);
    }

    @GetMapping("/{id:[0-9]+}")
    public EnterpriseSupportTicketDto findById(@PathVariable Long id) {
        return ticketService.findById(id);
    }

    @PatchMapping("/{id:[0-9]+}")
    @Operation(summary = "케이스 제목/사업명 수정")
    public EnterpriseSupportTicketDto update(
            @PathVariable Long id,
            @Valid @RequestBody EnterpriseSupportTicketUpdateRequest request
    ) {
        return ticketService.update(id, request);
    }
}
