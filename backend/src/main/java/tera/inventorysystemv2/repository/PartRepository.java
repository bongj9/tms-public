package tera.inventorysystemv2.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import tera.inventorysystemv2.domain.Part;

public interface PartRepository extends JpaRepository<Part, Long> {
    // V019 이후 category 는 String — part_category.code 와 매칭되는 자유 값.
    Optional<Part> findByCategoryAndPartNameIgnoreCase(String category, String partName);

    @Query(value = """
            SELECT *
            FROM part p
            WHERE p.category = :category
              AND (
                LOWER(p.part_name) = LOWER(:value)
                OR LOWER(p.part_code) = LOWER(:value)
              )
            ORDER BY p.id ASC
            LIMIT 1
            """, nativeQuery = true)
    Optional<Part> findFirstByCategoryAndNameOrCodeIgnoreCase(
            @Param("category") String category,
            @Param("value") String value
    );

    List<Part> findByLegacyFalse();
}
