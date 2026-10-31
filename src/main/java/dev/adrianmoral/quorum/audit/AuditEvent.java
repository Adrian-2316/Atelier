package dev.adrianmoral.quorum.audit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "audit_events")
public class AuditEvent {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "workspace_id", nullable = false)
    private UUID workspaceId;
    @Column(name = "actor_id")
    private UUID actorId;
    @Column(nullable = false)
    private String action;
    @Column(nullable = false)
    private String target;
    @Column(nullable = false)
    private String detail;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected AuditEvent() {}

    AuditEvent(UUID workspaceId, UUID actorId, String action, String target, String detail) {
        this.workspaceId = workspaceId;
        this.actorId = actorId;
        this.action = action;
        this.target = target.length() > 160 ? target.substring(0, 160) : target;
        this.detail = detail.length() > 1000 ? detail.substring(0, 1000) : detail;
        this.createdAt = Instant.now();
    }

    public Long id() { return id; }
    public UUID actorId() { return actorId; }
    public String action() { return action; }
    public String target() { return target; }
    public String detail() { return detail; }
    public Instant createdAt() { return createdAt; }
}
