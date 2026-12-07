package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.PartDto;
import tera.inventorysystemv2.service.CrudFacade;
import tera.inventorysystemv2.service.PartService;

@RestController
@RequestMapping("/api/parts")
@Tag(name = "Parts", description = "부품 마스터 조회 및 등록 API")
public class PartController extends AbstractCrudController<PartDto> {

    private final PartService partService;

    public PartController(PartService partService) {
        this.partService = partService;
    }

    @Override
    protected CrudFacade<PartDto> service() {
        return partService;
    }
}
