package dev.adrianmoral.quorum.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** Someone who has signed in through Keycloak. Keycloak owns passwords and MFA; we keep a profile row to link to. */
@Entity
@Table(name = "users")
public class User {
    @Id
    private UUID id;
    @Column(nullable = false, unique = true)
    private String subject;
    @Column(nullable = false)
    private String email;
    @Column(nullable = false)
    private String name;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected User() {}

    public User(String subject, String email, String name) {
        this.id = UUID.randomUUID();
        this.subject = subject;
        this.email = email;
        this.name = name;
        this.createdAt = Instant.now();
    }

    public UUID id() { return id; }
    public String subject() { return subject; }
    public String email() { return email; }
    public String name() { return name; }

    void refresh(String email, String name) {
        this.email = email;
        this.name = name;
    }
}
