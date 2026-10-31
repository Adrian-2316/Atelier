package dev.adrianmoral.quorum.workspace;

import dev.adrianmoral.quorum.account.CurrentUser;
import dev.adrianmoral.quorum.account.User;
import dev.adrianmoral.quorum.web.ApiException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/** Answers "may this person do this here?" for every workspace request. */
@Component
public class Access {

    private final CurrentUser currentUser;
    private final Repositories.Workspaces workspaces;
    private final Repositories.Memberships memberships;

    public Access(CurrentUser currentUser, Repositories.Workspaces workspaces, Repositories.Memberships memberships) {
        this.currentUser = currentUser;
        this.workspaces = workspaces;
        this.memberships = memberships;
    }

    /** Who is asking, in which workspace, with which role. */
    public record Ctx(Workspace workspace, User user, Role role) {
        public UUID id() { return workspace.id(); }
    }

    /**
     * The caller's context in a workspace, if their role is at least {@code minimum}. Non-members get a 404 rather
     * than a 403, so workspace names can't be probed.
     */
    @Transactional(readOnly = true)
    public Ctx require(String slug, Role minimum) {
        User user = currentUser.get();
        Workspace ws = workspaces.findBySlug(slug).orElseThrow(() -> ApiException.notFound("Workspace"));
        Membership m = memberships.findById(new Membership.Key(ws.id(), user.id()))
            .orElseThrow(() -> ApiException.notFound("Workspace"));
        if (!m.role().atLeast(minimum)) {
            throw ApiException.forbidden("This needs the " + minimum.name().toLowerCase() + " role");
        }
        return new Ctx(ws, user, m.role());
    }
}
