package dev.adrianmoral.quorum.workspace;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "invitations")
public class Invitation {
    @Id
    private UUID id;
    @Column(name = "workspace_id", nullable = false)
    private UUID workspaceId;
    @Column(nullable = false)
    private String email;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Role role;
    @Column(name = "token_hash", nullable = false, unique = true)
    private String tokenHash;
    @Column(name = "invited_by", nullable = false)
    private UUID invitedBy;
    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;
    @Column(name = "accepted_at")
    private Instant acceptedAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Invitation() {}

    Invitation(UUID workspaceId, String email, Role role, String tokenHash, UUID invitedBy, Instant expiresAt) {
        this.id = UUID.randomUUID();
        this.workspaceId = workspaceId;
        this.email = email;
        this.role = role;
        this.tokenHash = tokenHash;
        this.invitedBy = invitedBy;
        this.expiresAt = expiresAt;
        this.createdAt = Instant.now();
    }

    public UUID id() { return id; }
    public UUID workspaceId() { return workspaceId; }
    public String email() { return email; }
    public Role role() { return role; }
    public UUID invitedBy() { return invitedBy; }
    public Instant expiresAt() { return expiresAt; }
    public Instant acceptedAt() { return acceptedAt; }
    public Instant createdAt() { return createdAt; }
    public boolean open(Instant now) { return acceptedAt == null && now.isBefore(expiresAt); }
    void accept(Instant now) { this.acceptedAt = now; }
}
