package dev.adrianmoral.quorum.workspace;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "memberships")
public class Membership {

    @Embeddable
    public record Key(@Column(name = "workspace_id") UUID workspaceId, @Column(name = "user_id") UUID userId) implements Serializable {}

    @EmbeddedId
    private Key key;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Role role;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Membership() {}

    public Membership(UUID workspaceId, UUID userId, Role role) {
        this.key = new Key(workspaceId, userId);
        this.role = role;
        this.createdAt = Instant.now();
    }

    public UUID workspaceId() { return key.workspaceId(); }
    public UUID userId() { return key.userId(); }
    public Role role() { return role; }
    public Instant createdAt() { return createdAt; }
    public void changeRole(Role role) { this.role = role; }
}
