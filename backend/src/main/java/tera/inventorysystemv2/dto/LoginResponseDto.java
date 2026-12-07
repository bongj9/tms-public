package tera.inventorysystemv2.dto;

public record LoginResponseDto(
        String token,
        AppUserDto user
) {
}
