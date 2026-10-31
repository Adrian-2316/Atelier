package dev.adrianmoral.quorum.web;

import dev.adrianmoral.quorum.account.CurrentUser;
import dev.adrianmoral.quorum.account.User;
import dev.adrianmoral.quorum.billing.BillingService;
import dev.adrianmoral.quorum.feedback.FeedbackService;
import dev.adrianmoral.quorum.workspace.Access;
import dev.adrianmoral.quorum.workspace.InvitationService;
import dev.adrianmoral.quorum.workspace.Plan;
import dev.adrianmoral.quorum.workspace.Role;
import dev.adrianmoral.quorum.workspace.Workspace;
import dev.adrianmoral.quorum.workspace.WorkspaceService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class WorkspaceController {

    private final CurrentUser currentUser;
    private final Access access;
    private final WorkspaceService workspaces;
    private final InvitationService invitations;
    private final FeedbackService feedback;
    private final BillingService billing;

    public WorkspaceController(CurrentUser currentUser, Access access, WorkspaceService workspaces, InvitationService invitations,
                               FeedbackService feedback, BillingService billing) {
        this.currentUser = currentUser;
        this.access = access;
        this.workspaces = workspaces;
        this.invitations = invitations;
        this.feedback = feedback;
        this.billing = billing;
    }

    public record Me(String name, String email, List<WorkspaceService.Summary> workspaces) {}

    @GetMapping("/me")
    public Me me() {
        User user = currentUser.get();
        return new Me(user.name(), user.email(), workspaces.mine(user));
    }

    public record NewWorkspace(@NotBlank @Size(max = 80) String name,
                               @NotNull @Pattern(regexp = "[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])", message = "must be 3–40 lowercase letters, digits or dashes") String slug) {}

    @PostMapping("/workspaces")
    @ResponseStatus(HttpStatus.CREATED)
    public WorkspaceService.Summary create(@Valid @RequestBody NewWorkspace body) {
        Workspace ws = workspaces.create(currentUser.get(), body.name().strip(), body.slug());
        return new WorkspaceService.Summary(ws.slug(), ws.name(), Role.OWNER.name(), ws.plan().name());
    }

    public record Limits(int boards, int members, boolean auditExport) {}

    public record Usage(long boards, long members) {}

    public record Detail(String slug, String name, String role, String plan, Usage usage, Limits limits, String billingMode) {}

    @GetMapping("/w/{slug}")
    public Detail workspace(@PathVariable String slug) {
        var ctx = access.require(slug, Role.MEMBER);
        Plan plan = ctx.workspace().plan();
        return new Detail(slug, ctx.workspace().name(), ctx.role().name(), plan.name(),
            new Usage(feedback.boardCount(ctx), workspaces.memberCount(ctx.id())),
            new Limits(plan.boards, plan.members, plan.auditExport), billing.mode());
    }

    public record Rename(@NotBlank @Size(max = 80) String name) {}

    @PatchMapping("/w/{slug}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void rename(@PathVariable String slug, @Valid @RequestBody Rename body) {
        workspaces.rename(access.require(slug, Role.ADMIN), body.name().strip());
    }

    @GetMapping("/w/{slug}/members")
    public List<WorkspaceService.MemberView> members(@PathVariable String slug) {
        return workspaces.members(access.require(slug, Role.MEMBER));
    }

    public record ChangeRole(@NotNull Role role) {}

    @PatchMapping("/w/{slug}/members/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changeRole(@PathVariable String slug, @PathVariable UUID userId, @Valid @RequestBody ChangeRole body) {
        workspaces.changeRole(access.require(slug, Role.ADMIN), userId, body.role());
    }

    @DeleteMapping("/w/{slug}/members/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeMember(@PathVariable String slug, @PathVariable UUID userId) {
        workspaces.remove(access.require(slug, Role.MEMBER), userId);
    }

    @GetMapping("/w/{slug}/invitations")
    public List<InvitationService.Pending> pending(@PathVariable String slug) {
        return invitations.pending(access.require(slug, Role.ADMIN));
    }

    public record Invite(@NotBlank @Email @Size(max = 254) String email, @NotNull Role role) {}

    public record InviteLink(UUID id, String email, String role, String link) {}

    @PostMapping("/w/{slug}/invitations")
    @ResponseStatus(HttpStatus.CREATED)
    public InviteLink invite(@PathVariable String slug, @Valid @RequestBody Invite body) {
        var created = invitations.invite(access.require(slug, Role.ADMIN), body.email(), body.role());
        // Shown once to the admin to send on; in production this would go out by email instead.
        return new InviteLink(created.id(), created.email(), created.role(), "/#/join/" + created.token());
    }

    @DeleteMapping("/w/{slug}/invitations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke(@PathVariable String slug, @PathVariable UUID id) {
        invitations.revoke(access.require(slug, Role.ADMIN), id);
    }

    @GetMapping("/invitations/{token}")
    public InvitationService.Preview preview(@PathVariable String token) {
        return invitations.preview(token);
    }

    public record Joined(String slug) {}

    @PostMapping("/invitations/{token}/accept")
    public Joined accept(@PathVariable String token) {
        return new Joined(invitations.accept(token));
    }
}
