package dev.adrianmoral.quorum.audit;

import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

/**
 * Who did what, when. Written in the same transaction as the change it describes, so a change is never stored
 * without its audit entry. Rows are tenant data and fall under row-level security like everything else.
 */
@Component
public class AuditLog {

    public interface Events extends JpaRepository<AuditEvent, Long> {
        List<AuditEvent> findByWorkspaceIdAndIdLessThanOrderByIdDesc(UUID workspaceId, long before, Limit limit);
        List<AuditEvent> findByWorkspaceIdOrderByIdDesc(UUID workspaceId);
    }

    private final Events events;

    public AuditLog(Events events) {
        this.events = events;
    }

    /** Must run inside {@code Tenancy.in(workspaceId, ...)}. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(UUID workspaceId, UUID actorId, String action, String target, String detail) {
        events.save(new AuditEvent(workspaceId, actorId, action, target, detail));
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public List<AuditEvent> page(UUID workspaceId, Long before, int size) {
        return events.findByWorkspaceIdAndIdLessThanOrderByIdDesc(workspaceId, before == null ? Long.MAX_VALUE : before, Limit.of(size));
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public List<AuditEvent> all(UUID workspaceId) {
        return events.findByWorkspaceIdOrderByIdDesc(workspaceId);
    }
}
