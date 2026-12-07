package tera.inventorysystemv2.service;

import java.util.List;

public interface CrudFacade<D> {

    List<D> findAll();

    D findById(Long id);

    D create(D dto);

    D update(Long id, D dto);

    void delete(Long id);
}
