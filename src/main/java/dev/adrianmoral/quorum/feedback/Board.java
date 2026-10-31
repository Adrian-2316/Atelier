package dev.adrianmoral.quorum.feedback;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** A place to collect one kind of feedback, such as "Feature requests" or "Bugs". */
@Entity
@Table(name = "boards")
public class Board {
    @Id
    private UUID id;
    @Column(name = "workspace_id", nullable = false)
    private UUID workspaceId;
    @Column(nullable = false)
    private String name;
    @Column(nullable = false)
    private String description;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Board() {}

    public Board(UUID workspaceId, String name, String description) {
        this.id = UUID.randomUUID();
        this.workspaceId = workspaceId;
        this.name = name;
        this.description = description;
        this.createdAt = Instant.now();
    }

    public UUID id() { return id; }
    public UUID workspaceId() { return workspaceId; }
    public String name() { return name; }
    public String description() { return description; }
    public Instant createdAt() { return createdAt; }
}
