package tera.inventorysystemv2.service;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.UserRole;
import tera.inventorysystemv2.domain.UserStatus;
import tera.inventorysystemv2.dto.AppUserDto;
import tera.inventorysystemv2.repository.AppUserRepository;

@Service
public class AppUserService extends AbstractSimpleCrudService<AppUser, AppUserDto> {

    private final AppUserRepository appUserRepository;
    private final PasswordEncoder passwordEncoder;

    public AppUserService(AppUserRepository appUserRepository, PasswordEncoder passwordEncoder) {
        super(appUserRepository);
        this.appUserRepository = appUserRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    protected String resourceName() {
        return "AppUser";
    }

    @Override
    protected AppUser newEntity() {
        return new AppUser();
    }

    @Override
    protected void apply(AppUser entity, AppUserDto dto) {
        entity.setLoginId(dto.loginId().trim());
        entity.setUserName(dto.userName().trim());
        entity.setJobTitle(normalizeText(dto.jobTitle()));
        entity.setRole(dto.role() != null ? dto.role() : UserRole.SALES);
        entity.setInitialCode(normalizeText(dto.initialCode()));
        entity.setStatus(dto.status() != null ? dto.status() : UserStatus.ACTIVE);

        if (entity.getId() == null) {
            entity.setPasswordHash(encodeRequiredPassword(dto.password()));
            return;
        }

        if (hasText(dto.password())) {
            entity.setPasswordHash(passwordEncoder.encode(dto.password().trim()));
        }
    }

    @Override
    protected AppUserDto toDto(AppUser entity) {
        return new AppUserDto(
                entity.getId(),
                entity.getLoginId(),
                null,
                entity.getUserName(),
                entity.getJobTitle(),
                entity.getRole(),
                entity.getInitialCode(),
                entity.getStatus(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }

    private String encodeRequiredPassword(String rawPassword) {
        if (!hasText(rawPassword)) {
            throw new IllegalArgumentException("Password is required");
        }
        return passwordEncoder.encode(rawPassword.trim());
    }

    private boolean hasText(String value) {
        return value != null && !value.trim().isEmpty();
    }

    private String normalizeText(String value) {
        return hasText(value) ? value.trim() : null;
    }
}
