package tera.inventorysystemv2.controller;

import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import tera.inventorysystemv2.service.CrudFacade;

public abstract class AbstractCrudController<D> {

    protected abstract CrudFacade<D> service();

    @GetMapping
    public List<D> findAll() {
        return service().findAll();
    }

    @GetMapping("/{id:[0-9]+}")
    public D findById(@PathVariable Long id) {
        return service().findById(id);
    }

    @PostMapping
    public ResponseEntity<D> create(@Valid @RequestBody D dto) {
        return ResponseEntity.ok(service().create(dto));
    }

    @PutMapping("/{id:[0-9]+}")
    public D update(@PathVariable Long id, @Valid @RequestBody D dto) {
        return service().update(id, dto);
    }

    @DeleteMapping("/{id:[0-9]+}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service().delete(id);
        return ResponseEntity.noContent().build();
    }
}
