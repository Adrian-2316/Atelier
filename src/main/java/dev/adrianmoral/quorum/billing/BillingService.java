package dev.adrianmoral.quorum.billing;

import com.stripe.StripeClient;
import com.stripe.exception.SignatureVerificationException;
import com.stripe.exception.StripeException;
import com.stripe.model.Event;
import com.stripe.model.StripeObject;
import com.stripe.model.Subscription;
import com.stripe.model.checkout.Session;
import com.stripe.net.Webhook;
import com.stripe.param.checkout.SessionCreateParams;
import dev.adrianmoral.quorum.audit.AuditLog;
import dev.adrianmoral.quorum.web.ApiException;
import dev.adrianmoral.quorum.workspace.Access.Ctx;
import dev.adrianmoral.quorum.workspace.Plan;
import dev.adrianmoral.quorum.workspace.Repositories;
import dev.adrianmoral.quorum.workspace.Role;
import dev.adrianmoral.quorum.workspace.Tenancy;
import dev.adrianmoral.quorum.workspace.Workspace;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.Set;
import java.util.UUID;

/**
 * Plans and payment. Stripe Checkout takes the card, the Customer Portal handles changes and cancellation, and
 * signed webhooks tell us the outcome. The plan only ever changes from a verified webhook (or in demo mode),
 * never from the browser coming back to a success URL.
 */
@Service
public class BillingService {

    private static final Logger log = LoggerFactory.getLogger(BillingService.class);
    static final Set<String> PAYING = Set.of("active", "trialing", "past_due");

    private final BillingProperties props;
    private final StripeClient stripe;
    private final Repositories.Workspaces workspaces;
    private final Tenancy tenancy;
    private final AuditLog audit;

    public BillingService(BillingProperties props, Repositories.Workspaces workspaces, Tenancy tenancy, AuditLog audit) {
        this.props = props;
        this.stripe = props.stripe() ? new StripeClient(props.stripeSecretKey()) : null;
        this.workspaces = workspaces;
        this.tenancy = tenancy;
        this.audit = audit;
    }

    public String mode() {
        return props.stripe() ? "stripe" : "demo";
    }

    /** Where to send the owner to pay for {@code plan}. */
    public String checkout(Ctx ctx, Plan plan) {
        requireOwner(ctx);
        if (plan == Plan.FREE) throw ApiException.conflict("To go back to Free, cancel in the billing portal");
        if (plan == ctx.workspace().plan()) throw ApiException.conflict("You're already on " + plan.label);
        String back = props.baseUrl() + "/#/w/" + ctx.workspace().slug() + "/billing";
        if (stripe == null) {
            changePlan(ctx.id(), plan, ctx.user().id(), "demo checkout");
            return back + "?upgraded=" + plan.name().toLowerCase();
        }
        if (ctx.workspace().stripeSubscriptionId() != null) return portal(ctx);
        var params = SessionCreateParams.builder()
            .setMode(SessionCreateParams.Mode.SUBSCRIPTION)
            .addLineItem(SessionCreateParams.LineItem.builder().setPrice(priceFor(plan)).setQuantity(1L).build())
            .setClientReferenceId(ctx.id().toString())
            .putMetadata("workspace_id", ctx.id().toString())
            .putMetadata("plan", plan.name())
            .setSuccessUrl(back + "?checkout=done")
            .setCancelUrl(back);
        if (ctx.workspace().stripeCustomerId() != null) params.setCustomer(ctx.workspace().stripeCustomerId());
        else params.setCustomerEmail(ctx.user().email());
        try {
            return stripe.v1().checkout().sessions().create(params.build()).getUrl();
        } catch (StripeException e) {
            log.error("Stripe checkout failed for {}", ctx.id(), e);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "billing_unavailable", "Billing is unavailable right now, try again soon");
        }
    }

    /** Stripe's Customer Portal, where owners change plan, update cards and cancel. */
    public String portal(Ctx ctx) {
        requireOwner(ctx);
        if (stripe == null || ctx.workspace().stripeCustomerId() == null) {
            throw ApiException.conflict("There's no subscription to manage yet");
        }
        try {
            var params = com.stripe.param.billingportal.SessionCreateParams.builder()
                .setCustomer(ctx.workspace().stripeCustomerId())
                .setReturnUrl(props.baseUrl() + "/#/w/" + ctx.workspace().slug() + "/billing")
                .build();
            return stripe.v1().billingPortal().sessions().create(params).getUrl();
        } catch (StripeException e) {
            log.error("Stripe portal failed for {}", ctx.id(), e);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "billing_unavailable", "Billing is unavailable right now, try again soon");
        }
    }

    /** Demo mode only: go back to Free without a portal. */
    public void cancelDemo(Ctx ctx) {
        requireOwner(ctx);
        if (stripe != null) throw ApiException.conflict("Cancel in the billing portal");
        changePlan(ctx.id(), Plan.FREE, ctx.user().id(), "demo cancellation");
    }

    /**
     * Handles a Stripe webhook. The signature is checked against the endpoint secret before anything is read, and
     * events are applied idempotently (setting a plan twice changes nothing).
     */
    public void webhook(String payload, String signature) {
        if (stripe == null || props.stripeWebhookSecret() == null) {
            throw ApiException.notFound("Webhook");
        }
        Event event;
        try {
            event = Webhook.constructEvent(payload, signature, props.stripeWebhookSecret());
        } catch (SignatureVerificationException | RuntimeException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "bad_signature", "Invalid signature");
        }
        StripeObject object;
        try {
            var data = event.getDataObjectDeserializer();
            object = data.getObject().isPresent() ? data.getObject().get() : data.deserializeUnsafe();
        } catch (Exception e) {
            log.warn("Couldn't read Stripe event {} ({})", event.getId(), event.getType());
            return;
        }
        switch (event.getType()) {
            case "checkout.session.completed" -> {
                Session s = (Session) object;
                if (s.getClientReferenceId() == null || s.getMetadata() == null) return;
                UUID workspaceId;
                Plan plan;
                try {
                    workspaceId = UUID.fromString(s.getClientReferenceId());
                    plan = Plan.valueOf(s.getMetadata().getOrDefault("plan", "FREE"));
                } catch (IllegalArgumentException e) {
                    log.warn("Checkout {} has unexpected metadata", s.getId());
                    return;
                }
                UUID id = workspaceId;
                Plan chosen = plan;
                tenancy.run(id, () -> workspaces.findById(id).ifPresent(ws -> {
                    ws.linkStripe(s.getCustomer(), s.getSubscription());
                    apply(ws, chosen, null, "stripe checkout");
                }));
            }
            case "customer.subscription.updated", "customer.subscription.deleted" -> {
                Subscription sub = (Subscription) object;
                workspaces.findByStripeCustomerId(sub.getCustomer()).ifPresent(found -> tenancy.run(found.id(), () -> {
                    Workspace ws = workspaces.findById(found.id()).orElseThrow();
                    boolean paying = event.getType().endsWith("updated") && PAYING.contains(sub.getStatus());
                    Plan plan = paying ? planFor(sub.getItems().getData().getFirst().getPrice().getId()) : Plan.FREE;
                    ws.linkStripe(sub.getCustomer(), paying ? sub.getId() : null);
                    apply(ws, plan, null, "stripe " + sub.getStatus());
                }));
            }
            default -> log.debug("Ignoring Stripe event {}", event.getType());
        }
    }

    private void changePlan(UUID workspaceId, Plan plan, UUID actor, String reason) {
        tenancy.run(workspaceId, () -> apply(workspaces.findById(workspaceId).orElseThrow(), plan, actor, reason));
    }

    private void apply(Workspace ws, Plan plan, UUID actor, String reason) {
        if (ws.plan() == plan) return;
        Plan before = ws.plan();
        ws.changePlan(plan);
        audit.record(ws.id(), actor, "billing.plan_changed", plan.label, before.label + " → " + plan.label + " (" + reason + ")");
    }

    private String priceFor(Plan plan) {
        return switch (plan) {
            case TEAM -> props.priceTeam();
            case BUSINESS -> props.priceBusiness();
            case FREE -> throw new IllegalArgumentException("Free has no price");
        };
    }

    private Plan planFor(String priceId) {
        if (priceId.equals(props.priceBusiness())) return Plan.BUSINESS;
        if (priceId.equals(props.priceTeam())) return Plan.TEAM;
        return Plan.FREE;
    }

    private static void requireOwner(Ctx ctx) {
        if (ctx.role() != Role.OWNER) throw ApiException.forbidden("Only owners can manage billing");
    }
}
