package dev.adrianmoral.quorum.feedback;

import jakarta.persistence.Column;
import org.hibernate.annotations.DynamicUpdate;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/**
 * One piece of feedback: an idea, a request, a bug. Votes and comments hang off it. Counters change through
 * single SQL updates, so updates write only changed columns and never overwrite a newer count.
 */
@Entity
@DynamicUpdate
@Table(name = "posts")
public class Post {

    public enum Status { OPEN, PLANNED, IN_PROGRESS, DONE, DECLINED }

    @Id
    private UUID id;
    @Column(name = "workspace_id", nullable = false)
    private UUID workspaceId;
    @Column(name = "board_id", nullable = false)
    private UUID boardId;
    @Column(nullable = false)
    private String title;
    @Column(nullable = false)
    private String body;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status = Status.OPEN;
    @Column(name = "author_id", nullable = false)
    private UUID authorId;
    @Column(name = "vote_count", nullable = false)
    private int voteCount;
    @Column(name = "comment_count", nullable = false)
    private int commentCount;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Post() {}

    public Post(UUID workspaceId, UUID boardId, String title, String body, UUID authorId) {
        this.id = UUID.randomUUID();
        this.workspaceId = workspaceId;
        this.boardId = boardId;
        this.title = title;
        this.body = body;
        this.authorId = authorId;
        this.createdAt = Instant.now();
    }

    public UUID id() { return id; }
    public UUID boardId() { return boardId; }
    public String title() { return title; }
    public String body() { return body; }
    public Status status() { return status; }
    public UUID authorId() { return authorId; }
    public int voteCount() { return voteCount; }
    public int commentCount() { return commentCount; }
    public Instant createdAt() { return createdAt; }

    void changeStatus(Status status) { this.status = status; }
    void votes(int delta) { this.voteCount += delta; }
    void commented() { this.commentCount++; }
}
