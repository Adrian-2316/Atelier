package dev.adrianmoral.quorum.workspace;

import dev.adrianmoral.quorum.account.CurrentUser;
import dev.adrianmoral.quorum.account.User;
import dev.adrianmoral.quorum.audit.AuditLog;
import dev.adrianmoral.quorum.web.ApiException;
import dev.adrianmoral.quorum.workspace.Access.Ctx;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Invitations are links with a random token. Only the token's SHA-256 is stored, so a database leak doesn't hand out
 * working links. A link only works for the email address it was sent to, once Keycloak has verified that address.
 */
@Service
public class InvitationService {

    static final Duration VALID_FOR = Duration.ofDays(7);
    private static final SecureRandom RANDOM = new SecureRandom();

    public interface Invitations extends JpaRepository<Invitation, UUID> {
        Optional<Invitation> findByTokenHash(String tokenHash);

        @Query("select i from Invitation i where i.workspaceId = ?1 and i.acceptedAt is null and i.expiresAt > ?2 order by i.createdAt desc")
        List<Invitation> pending(UUID workspaceId, Instant now);

        @Query("select count(i) from Invitation i where i.workspaceId = ?1 and i.acceptedAt is null and i.expiresAt > ?2")
        long countPending(UUID workspaceId, Instant now);
    }

    private final Invitations invitations;
    private final Repositories.Workspaces workspaces;
    private final Repositories.Memberships memberships;
    private final Tenancy tenancy;
    private final AuditLog audit;
    private final CurrentUser currentUser;

    public InvitationService(Invitations invitations, Repositories.Workspaces workspaces, Repositories.Memberships memberships,
                             Tenancy tenancy, AuditLog audit, CurrentUser currentUser) {
        this.invitations = invitations;
        this.workspaces = workspaces;
        this.memberships = memberships;
        this.tenancy = tenancy;
        this.audit = audit;
        this.currentUser = currentUser;
    }

    public record Created(UUID id, String email, String role, Instant expiresAt, String token) {}

    public record Pending(UUID id, String email, String role, Instant expiresAt) {}

    public record Preview(String workspace, String slug, String role, String email, boolean forYou) {}

    public Created invite(Ctx ctx, String email, Role role) {
        WorkspaceService.require(ctx, Role.ADMIN);
        if (role == Role.OWNER) throw ApiException.forbidden("Invite as member or admin; owners are made later");
        String normalized = email.strip().toLowerCase();
        return tenancy.in(ctx.id(), () -> {
            Plan plan = ctx.workspace().plan();
            long seats = memberships.countMembers(ctx.id()) + invitations.countPending(ctx.id(), Instant.now());
            if (seats >= plan.members) {
                throw ApiException.upgrade("The " + plan.label + " plan includes " + plan.members + " people. Upgrade to invite more.");
            }
            byte[] raw = new byte[32];
            RANDOM.nextBytes(raw);
            String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
            Invitation inv = invitations.save(new Invitation(ctx.id(), normalized, role, hash(token), ctx.user().id(),
                Instant.now().plus(VALID_FOR)));
            audit.record(ctx.id(), ctx.user().id(), "member.invited", normalized, "as " + role.name().toLowerCase());
            return new Created(inv.id(), inv.email(), role.name(), inv.expiresAt(), token);
        });
    }

    public List<Pending> pending(Ctx ctx) {
        WorkspaceService.require(ctx, Role.ADMIN);
        return invitations.pending(ctx.id(), Instant.now()).stream()
            .map(i -> new Pending(i.id(), i.email(), i.role().name(), i.expiresAt())).toList();
    }

    public void revoke(Ctx ctx, UUID id) {
        WorkspaceService.require(ctx, Role.ADMIN);
        tenancy.run(ctx.id(), () -> {
            Invitation inv = invitations.findById(id).filter(i -> i.workspaceId().equals(ctx.id()))
                .orElseThrow(() -> ApiException.notFound("Invitation"));
            invitations.delete(inv);
            audit.record(ctx.id(), ctx.user().id(), "member.invite_revoked", inv.email(), "");
        });
    }

    public Preview preview(String token) {
        Invitation inv = open(token);
        Workspace ws = workspaces.findById(inv.workspaceId()).orElseThrow(() -> ApiException.notFound("Invitation"));
        CurrentUser.Identity me = currentUser.identity();
        return new Preview(ws.name(), ws.slug(), inv.role().name(), inv.email(), matches(inv, me));
    }

    public String accept(String token) {
        Invitation inv = open(token);
        CurrentUser.Identity me = currentUser.identity();
        if (!matches(inv, me)) {
            throw ApiException.forbidden("This invitation was sent to another email address. Sign in with that address, "
                + "or ask for a new invitation.");
        }
        User user = currentUser.get();
        Workspace ws = workspaces.findById(inv.workspaceId()).orElseThrow(() -> ApiException.notFound("Invitation"));
        tenancy.run(ws.id(), () -> {
            Invitation fresh = invitations.findById(inv.id()).orElseThrow(() -> ApiException.notFound("Invitation"));
            if (!fresh.open(Instant.now())) throw ApiException.notFound("Invitation");
            fresh.accept(Instant.now());
            if (memberships.existsById(new Membership.Key(ws.id(), user.id()))) return;
            if (memberships.countMembers(ws.id()) >= ws.plan().members) {
                throw ApiException.upgrade(ws.name() + " is full on its current plan. Ask an owner to upgrade.");
            }
            memberships.save(new Membership(ws.id(), user.id(), fresh.role()));
            audit.record(ws.id(), user.id(), "member.joined", user.name() + " <" + user.email() + ">", "as " + fresh.role().name().toLowerCase());
        });
        return ws.slug();
    }

    private Invitation open(String token) {
        if (token == null || !token.matches("[A-Za-z0-9_-]{43}")) throw ApiException.notFound("Invitation");
        return invitations.findByTokenHash(hash(token)).filter(i -> i.open(Instant.now()))
            .orElseThrow(() -> ApiException.notFound("Invitation"));
    }

    private static boolean matches(Invitation inv, CurrentUser.Identity me) {
        return me.emailVerified() && me.email() != null && me.email().equalsIgnoreCase(inv.email());
    }

    static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
