package dev.adrianmoral.quorum.workspace;

import dev.adrianmoral.quorum.account.User;
import dev.adrianmoral.quorum.account.UserRepository;
import dev.adrianmoral.quorum.audit.AuditLog;
import dev.adrianmoral.quorum.feedback.Board;
import dev.adrianmoral.quorum.feedback.FeedbackRepos;
import dev.adrianmoral.quorum.web.ApiException;
import dev.adrianmoral.quorum.workspace.Access.Ctx;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class WorkspaceService {

    /** Stops one account from creating workspaces without end. */
    static final int MAX_WORKSPACES_PER_USER = 5;
    static final Set<String> RESERVED = Set.of("api", "admin", "app", "login", "logout", "settings", "billing", "new", "www");

    private final Tenancy tenancy;
    private final Repositories.Workspaces workspaces;
    private final Repositories.Memberships memberships;
    private final UserRepository users;
    private final FeedbackRepos.Boards boards;
    private final AuditLog audit;

    public WorkspaceService(Tenancy tenancy, Repositories.Workspaces workspaces, Repositories.Memberships memberships,
                            UserRepository users, FeedbackRepos.Boards boards, AuditLog audit) {
        this.tenancy = tenancy;
        this.workspaces = workspaces;
        this.memberships = memberships;
        this.users = users;
        this.boards = boards;
        this.audit = audit;
    }

    public record Summary(String slug, String name, String role, String plan) {}

    public record MemberView(UUID userId, String name, String email, String role, Instant since, boolean you) {}

    public List<Summary> mine(User user) {
        List<Membership> list = memberships.forUser(user.id());
        Map<UUID, Workspace> byId = workspaces.findAllById(list.stream().map(Membership::workspaceId).toList()).stream()
            .collect(Collectors.toMap(Workspace::id, Function.identity()));
        return list.stream().map(m -> {
            Workspace w = byId.get(m.workspaceId());
            return new Summary(w.slug(), w.name(), m.role().name(), w.plan().name());
        }).sorted((a, b) -> a.name().compareToIgnoreCase(b.name())).toList();
    }

    /** A new workspace on the Free plan, its creator as owner, and a first board to start with. */
    public Workspace create(User user, String name, String slug) {
        if (RESERVED.contains(slug)) throw ApiException.conflict("That address is reserved, pick another");
        if (workspaces.countByCreatedBy(user.id()) >= MAX_WORKSPACES_PER_USER) {
            throw ApiException.conflict("You can create up to " + MAX_WORKSPACES_PER_USER + " workspaces");
        }
        Workspace ws = new Workspace(slug, name, user.id());
        // The workspace row has to exist before row-level security will accept its boards.
        tenancy.run(ws.id(), () -> {
            if (workspaces.existsBySlug(slug)) throw ApiException.conflict("That address is taken");
            workspaces.saveAndFlush(ws);
            memberships.save(new Membership(ws.id(), user.id(), Role.OWNER));
            boards.save(new Board(ws.id(), "Feature requests", "Ideas and requests from your customers"));
            audit.record(ws.id(), user.id(), "workspace.created", name, "");
        });
        return ws;
    }

    public void rename(Ctx ctx, String name) {
        require(ctx, Role.ADMIN);
        tenancy.run(ctx.id(), () -> {
            Workspace ws = workspaces.findById(ctx.id()).orElseThrow();
            String before = ws.name();
            ws.rename(name);
            audit.record(ctx.id(), ctx.user().id(), "workspace.renamed", name, "was " + before);
        });
    }

    public List<MemberView> members(Ctx ctx) {
        List<Membership> list = memberships.forWorkspace(ctx.id());
        Map<UUID, User> people = users.findAllById(list.stream().map(Membership::userId).toList()).stream()
            .collect(Collectors.toMap(User::id, Function.identity()));
        return list.stream().map(m -> {
            User u = people.get(m.userId());
            return new MemberView(u.id(), u.name(), u.email(), m.role().name(), m.createdAt(), u.id().equals(ctx.user().id()));
        }).toList();
    }

    public long memberCount(UUID workspaceId) {
        return memberships.countMembers(workspaceId);
    }

    /**
     * Admins can switch members between member and admin. Only owners can make or unmake owners, and a workspace
     * always keeps at least one owner.
     */
    public void changeRole(Ctx ctx, UUID userId, Role role) {
        require(ctx, Role.ADMIN);
        tenancy.run(ctx.id(), () -> {
            Membership m = memberships.findById(new Membership.Key(ctx.id(), userId)).orElseThrow(() -> ApiException.notFound("Member"));
            if (m.role() == role) return;
            if ((role == Role.OWNER || m.role() == Role.OWNER) && ctx.role() != Role.OWNER) {
                throw ApiException.forbidden("Only an owner can change who owns the workspace");
            }
            if (m.role() == Role.OWNER && memberships.countOwners(ctx.id()) == 1) {
                throw ApiException.conflict("Make someone else an owner first");
            }
            Role before = m.role();
            m.changeRole(role);
            audit.record(ctx.id(), ctx.user().id(), "member.role_changed", name(userId), before + " → " + role);
        });
    }

    /** Admins remove members; anyone can remove themselves. Owners can only be removed by owners. */
    public void remove(Ctx ctx, UUID userId) {
        boolean self = userId.equals(ctx.user().id());
        if (!self) require(ctx, Role.ADMIN);
        tenancy.run(ctx.id(), () -> {
            Membership m = memberships.findById(new Membership.Key(ctx.id(), userId)).orElseThrow(() -> ApiException.notFound("Member"));
            if (m.role() == Role.OWNER) {
                if (!self && ctx.role() != Role.OWNER) throw ApiException.forbidden("Only an owner can remove an owner");
                if (memberships.countOwners(ctx.id()) == 1) throw ApiException.conflict("Make someone else an owner first");
            }
            memberships.delete(m);
            audit.record(ctx.id(), ctx.user().id(), self ? "member.left" : "member.removed", name(userId), "");
        });
    }

    private String name(UUID userId) {
        return users.findById(userId).map(u -> u.name() + " <" + u.email() + ">").orElse(userId.toString());
    }

    static void require(Ctx ctx, Role role) {
        if (!ctx.role().atLeast(role)) throw ApiException.forbidden("This needs the " + role.name().toLowerCase() + " role");
    }
}
