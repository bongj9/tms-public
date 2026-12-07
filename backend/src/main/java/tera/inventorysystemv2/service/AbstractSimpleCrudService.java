package tera.inventorysystemv2.service;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.exception.ResourceNotFoundException;

@Transactional(readOnly = true)
public abstract class AbstractSimpleCrudService<E, D> implements CrudFacade<D> {

    private final JpaRepository<E, Long> repository;

    protected AbstractSimpleCrudService(JpaRepository<E, Long> repository) {
        this.repository = repository;
    }

    @Override
    public List<D> findAll() {
        return repository.findAll().stream()
                .map(this::toDto)
                .toList();
    }

    @Override
    public D findById(Long id) {
        return toDto(getEntity(id));
    }

    @Override
    @Transactional
    public D create(D dto) {
        E entity = newEntity();
        apply(entity, dto);
        return toDto(repository.save(entity));
    }

    @Override
    @Transactional
    public D update(Long id, D dto) {
        E entity = getEntity(id);
        apply(entity, dto);
        return toDto(repository.save(entity));
    }

    @Override
    @Transactional
    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException(resourceName(), id);
        }
        repository.deleteById(id);
    }

    protected E getEntity(Long id) {
        return repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(resourceName(), id));
    }

    protected abstract String resourceName();

    protected abstract E newEntity();

    protected abstract void apply(E entity, D dto);

    protected abstract D toDto(E entity);
}
