package dev.adrianmoral.quorum.feedback;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "comments")
public class Comment {
    @Id
    private UUID id;
    @Column(name = "workspace_id", nullable = false)
    private UUID workspaceId;
    @Column(name = "post_id", nullable = false)
    private UUID postId;
    @Column(name = "author_id", nullable = false)
    private UUID authorId;
    @Column(nullable = false)
    private String body;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Comment() {}

    Comment(UUID workspaceId, UUID postId, UUID authorId, String body) {
        this.id = UUID.randomUUID();
        this.workspaceId = workspaceId;
        this.postId = postId;
        this.authorId = authorId;
        this.body = body;
        this.createdAt = Instant.now();
    }

    public UUID id() { return id; }
    public UUID authorId() { return authorId; }
    public String body() { return body; }
    public Instant createdAt() { return createdAt; }
}
