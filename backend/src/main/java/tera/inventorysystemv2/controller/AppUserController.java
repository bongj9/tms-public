package tera.inventorysystemv2.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tera.inventorysystemv2.dto.AppUserDto;
import tera.inventorysystemv2.service.AppUserService;
import tera.inventorysystemv2.service.CrudFacade;

@RestController
@RequestMapping("/api/users")
@Tag(name = "Users", description = "사용자 계정 및 담당자 관리 API")
public class AppUserController extends AbstractCrudController<AppUserDto> {

    private final AppUserService appUserService;

    public AppUserController(AppUserService appUserService) {
        this.appUserService = appUserService;
    }

    @Override
    protected CrudFacade<AppUserDto> service() {
        return appUserService;
    }
}
