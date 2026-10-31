package dev.adrianmoral.quorum.workspace;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** One customer company: the tenant. */
@Entity
@Table(name = "workspaces")
public class Workspace {
    @Id
    private UUID id;
    @Column(nullable = false, unique = true)
    private String slug;
    @Column(nullable = false)
    private String name;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Plan plan = Plan.FREE;
    @Column(name = "stripe_customer_id")
    private String stripeCustomerId;
    @Column(name = "stripe_subscription_id")
    private String stripeSubscriptionId;
    @Column(name = "created_by", nullable = false)
    private UUID createdBy;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Workspace() {}

    public Workspace(String slug, String name, UUID createdBy) {
        this.id = UUID.randomUUID();
        this.slug = slug;
        this.name = name;
        this.createdBy = createdBy;
        this.createdAt = Instant.now();
    }

    public UUID id() { return id; }
    public String slug() { return slug; }
    public String name() { return name; }
    public Plan plan() { return plan; }
    public String stripeCustomerId() { return stripeCustomerId; }
    public String stripeSubscriptionId() { return stripeSubscriptionId; }

    public void rename(String name) { this.name = name; }
    public void changePlan(Plan plan) { this.plan = plan; }
    public void linkStripe(String customerId, String subscriptionId) {
        this.stripeCustomerId = customerId;
        this.stripeSubscriptionId = subscriptionId;
    }
}
