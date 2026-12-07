package tera.inventorysystemv2.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import tera.inventorysystemv2.domain.EnterpriseSupportTicket;
import tera.inventorysystemv2.domain.SupportTicketScope;

public interface EnterpriseSupportTicketRepository extends JpaRepository<EnterpriseSupportTicket, Long> {

    @Query("SELECT t FROM EnterpriseSupportTicket t LEFT JOIN FETCH t.createdBy WHERE t.scope = :scope")
    List<EnterpriseSupportTicket> findAllWithCreator(@Param("scope") SupportTicketScope scope);

    @Query("SELECT t FROM EnterpriseSupportTicket t LEFT JOIN FETCH t.createdBy WHERE t.id IN :ids AND t.scope = :scope")
    List<EnterpriseSupportTicket> findAllWithCreatorByIdIn(
            @Param("ids") java.util.Collection<Long> ids, @Param("scope") SupportTicketScope scope);
}
