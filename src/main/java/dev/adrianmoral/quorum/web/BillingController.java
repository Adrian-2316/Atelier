package dev.adrianmoral.quorum.web;

import dev.adrianmoral.quorum.audit.AuditEvent;
import dev.adrianmoral.quorum.audit.AuditLog;
import dev.adrianmoral.quorum.account.UserRepository;
import dev.adrianmoral.quorum.account.User;
import dev.adrianmoral.quorum.billing.BillingService;
import dev.adrianmoral.quorum.workspace.Access;
import dev.adrianmoral.quorum.workspace.Plan;
import dev.adrianmoral.quorum.workspace.Role;
import dev.adrianmoral.quorum.workspace.Tenancy;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api")
public class BillingController {

    private final Access access;
    private final BillingService billing;
    private final AuditLog audit;
    private final Tenancy tenancy;
    private final UserRepository users;

    public BillingController(Access access, BillingService billing, AuditLog audit, Tenancy tenancy, UserRepository users) {
        this.access = access;
        this.billing = billing;
        this.audit = audit;
        this.tenancy = tenancy;
        this.users = users;
    }

    public record PlanView(String id, String label, int eurosPerMonth, int boards, int members, boolean auditExport) {}

    public record Billing(String plan, String mode, boolean subscribed, List<PlanView> plans) {}

    @GetMapping("/w/{slug}/billing")
    public Billing billing(@PathVariable String slug) {
        var ctx = access.require(slug, Role.MEMBER);
        return new Billing(ctx.workspace().plan().name(), billing.mode(), ctx.workspace().stripeSubscriptionId() != null,
            Arrays.stream(Plan.values()).map(p -> new PlanView(p.name(), p.label, p.eurosPerMonth,
                p.boards == Integer.MAX_VALUE ? -1 : p.boards, p.members == Integer.MAX_VALUE ? -1 : p.members, p.auditExport)).toList());
    }

    public record Checkout(@NotNull Plan plan) {}

    public record Redirect(String url) {}

    @PostMapping("/w/{slug}/billing/checkout")
    public Redirect checkout(@PathVariable String slug, @Valid @RequestBody Checkout body) {
        return new Redirect(billing.checkout(access.require(slug, Role.OWNER), body.plan()));
    }

    @PostMapping("/w/{slug}/billing/portal")
    public Redirect portal(@PathVariable String slug) {
        return new Redirect(billing.portal(access.require(slug, Role.OWNER)));
    }

    @PostMapping("/w/{slug}/billing/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel(@PathVariable String slug) {
        billing.cancelDemo(access.require(slug, Role.OWNER));
    }

    /** Called by Stripe, not the browser: no session, no CSRF token, authenticated by its signature instead. */
    @PostMapping(path = "/stripe/webhook", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void webhook(@RequestBody String payload, @RequestHeader(name = "Stripe-Signature", required = false) String signature) {
        billing.webhook(payload, signature);
    }

    public record AuditView(long id, String actor, String action, String target, String detail, Instant at) {}

    @GetMapping("/w/{slug}/audit")
    public List<AuditView> audit(@PathVariable String slug, @RequestParam(required = false) Long before) {
        var ctx = access.require(slug, Role.ADMIN);
        return views(tenancy.in(ctx.id(), () -> audit.page(ctx.id(), before, 50)));
    }

    /** The full log as CSV, on plans that include it. */
    @GetMapping("/w/{slug}/audit.csv")
    public ResponseEntity<String> export(@PathVariable String slug) {
        var ctx = access.require(slug, Role.ADMIN);
        if (!ctx.workspace().plan().auditExport) throw ApiException.upgrade("Exporting the audit log is part of the Business plan");
        List<AuditView> rows = views(tenancy.in(ctx.id(), () -> audit.all(ctx.id())));
        StringBuilder csv = new StringBuilder("time,actor,action,target,detail\n");
        for (AuditView r : rows) {
            csv.append(String.join(",", cell(r.at().toString()), cell(r.actor()), cell(r.action()), cell(r.target()), cell(r.detail()))).append('\n');
        }
        return ResponseEntity.ok()
            .contentType(new MediaType("text", "csv", java.nio.charset.StandardCharsets.UTF_8))
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + slug + "-audit.csv\"")
            .body(csv.toString());
    }

    private List<AuditView> views(List<AuditEvent> events) {
        var ids = events.stream().map(AuditEvent::actorId).filter(Objects::nonNull).collect(Collectors.toCollection(HashSet::new));
        Map<UUID, String> names = users.findAllById(ids).stream().collect(Collectors.toMap(User::id, User::name));
        return events.stream().map(e -> new AuditView(e.id(), e.actorId() == null ? "Billing" : names.getOrDefault(e.actorId(), "Former member"),
            e.action(), e.target(), e.detail(), e.createdAt())).toList();
    }

    /**
     * Quotes a CSV cell, and defuses spreadsheet formulas: a cell starting with = + - @ would run as a formula in
     * Excel, so it gets a leading apostrophe.
     */
    static String cell(String value) {
        String v = value == null ? "" : value;
        if (!v.isEmpty() && "=+-@\t\r".indexOf(v.charAt(0)) >= 0) v = "'" + v;
        return "\"" + v.replace("\"", "\"\"") + "\"";
    }
}
