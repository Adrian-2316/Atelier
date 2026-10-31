package dev.adrianmoral.quorum.billing;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Stripe settings. With no secret key, billing runs in demo mode: "upgrading" switches the plan at once, so the
 * whole app can be tried without a Stripe account.
 */
@ConfigurationProperties("quorum.billing")
public record BillingProperties(String stripeSecretKey, String stripeWebhookSecret, String priceTeam, String priceBusiness,
                                String baseUrl) {
    public boolean stripe() {
        return stripeSecretKey != null && !stripeSecretKey.isBlank();
    }
}
