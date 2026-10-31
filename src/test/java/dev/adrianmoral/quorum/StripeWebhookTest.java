package dev.adrianmoral.quorum;

import com.stripe.Stripe;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** With Stripe configured, plans change only through webhooks that carry a valid signature. No network is used. */
@TestPropertySource(properties = {
    "quorum.billing.stripe-secret-key=sk_test_not_real",
    "quorum.billing.stripe-webhook-secret=whsec_test_only",
    "quorum.billing.price-team=price_team",
    "quorum.billing.price-business=price_business",
})
class StripeWebhookTest extends IntegrationTest {

    static final String SECRET = "whsec_test_only";
    @Autowired JdbcTemplate jdbc;

    @Test
    void unsignedOrBadlySignedEventsAreRejected() throws Exception {
        String ws = workspace("ana", "hook-bad");
        String payload = checkoutCompleted(ws, "BUSINESS");

        mvc.perform(post("/api/stripe/webhook").contentType(MediaType.APPLICATION_JSON).content(payload))
            .andExpect(status().isBadRequest());
        mvc.perform(post("/api/stripe/webhook").contentType(MediaType.APPLICATION_JSON).content(payload)
                .header("Stripe-Signature", sign(payload, "whsec_someone_else")))
            .andExpect(status().isBadRequest());
        GET("ana", "/api/w/" + ws).andExpect(jsonPath("$.plan").value("FREE"));
    }

    @Test
    void aSignedCheckoutUpgradesTheWorkspace() throws Exception {
        String ws = workspace("ana", "hook-ok");
        String payload = checkoutCompleted(ws, "BUSINESS");

        mvc.perform(post("/api/stripe/webhook").contentType(MediaType.APPLICATION_JSON).content(payload)
                .header("Stripe-Signature", sign(payload, SECRET)))
            .andExpect(status().isNoContent());
        GET("ana", "/api/w/" + ws).andExpect(jsonPath("$.plan").value("BUSINESS")).andExpect(jsonPath("$.billingMode").value("stripe"));
    }

    private String checkoutCompleted(String slug, String plan) {
        String id = jdbc.queryForObject("select id::text from workspaces where slug = ?", String.class, slug);
        return """
            {"id":"evt_test","object":"event","api_version":"%s","type":"checkout.session.completed","created":1,
             "data":{"object":{"id":"cs_test","object":"checkout.session","client_reference_id":"%s",
               "customer":"cus_test_%s","subscription":"sub_test_%s","metadata":{"workspace_id":"%s","plan":"%s"}}}}
            """.formatted(Stripe.API_VERSION, id, run, run, id, plan);
    }

    private static String sign(String payload, String secret) throws Exception {
        long t = System.currentTimeMillis() / 1000;
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String sig = HexFormat.of().formatHex(mac.doFinal((t + "." + payload).getBytes(StandardCharsets.UTF_8)));
        return "t=" + t + ",v1=" + sig;
    }
}
