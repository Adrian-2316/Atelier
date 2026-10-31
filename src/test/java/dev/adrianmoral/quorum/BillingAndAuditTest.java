package dev.adrianmoral.quorum;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Without Stripe keys the app runs in demo mode: plan changes apply at once. */
class BillingAndAuditTest extends IntegrationTest {

    @Test
    void demoCheckoutChangesThePlanAndIsAudited() throws Exception {
        String ws = workspace("ana", "billing");
        join("ana", ws, "al", "ADMIN");

        POST("al", "/api/w/" + ws + "/billing/checkout", Map.of("plan", "TEAM")).andExpect(status().isForbidden());
        POST("ana", "/api/w/" + ws + "/billing/checkout", Map.of("plan", "TEAM"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.url").value("http://localhost:8080/#/w/" + ws + "/billing?upgraded=team"));
        GET("ana", "/api/w/" + ws).andExpect(jsonPath("$.plan").value("TEAM"));
        POST("ana", "/api/w/" + ws + "/boards", Map.of("name", "Bugs", "description", "")).andExpect(status().isCreated());

        var audit = body(GET("al", "/api/w/" + ws + "/audit"));
        assertThat(audit.toString()).contains("billing.plan_changed", "Free → Team", "board.created");

        POST("ana", "/api/w/" + ws + "/billing/cancel", null).andExpect(status().isNoContent());
        GET("ana", "/api/w/" + ws).andExpect(jsonPath("$.plan").value("FREE"));
    }

    @Test
    void csvExportIsForBusinessAndDefusesFormulas() throws Exception {
        String ws = workspace("ana", "csv");
        GET("ana", "/api/w/" + ws + "/audit.csv").andExpect(status().isPaymentRequired());

        POST("ana", "/api/w/" + ws + "/billing/checkout", Map.of("plan", "BUSINESS")).andExpect(status().isOk());
        POST("ana", "/api/w/" + ws + "/boards", Map.of("name", "=HYPERLINK(\"http://evil.test\")", "description", ""))
            .andExpect(status().isCreated());

        String csv = GET("ana", "/api/w/" + ws + "/audit.csv").andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        assertThat(csv).startsWith("time,actor,action,target,detail\n");
        assertThat(csv).contains("\"'=HYPERLINK(\"\"http://evil.test\"\")\"");
        assertThat(csv).doesNotContain(",\"=HYPERLINK");
    }
}
