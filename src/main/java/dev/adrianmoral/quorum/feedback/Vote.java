package dev.adrianmoral.quorum.feedback;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "votes")
public class Vote {

    @Embeddable
    public record Key(@Column(name = "post_id") UUID postId, @Column(name = "user_id") UUID userId) implements Serializable {}

    @EmbeddedId
    private Key key;
    @Column(name = "workspace_id", nullable = false)
    private UUID workspaceId;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Vote() {}

    Vote(UUID workspaceId, UUID postId, UUID userId) {
        this.key = new Key(postId, userId);
        this.workspaceId = workspaceId;
        this.createdAt = Instant.now();
    }
}
