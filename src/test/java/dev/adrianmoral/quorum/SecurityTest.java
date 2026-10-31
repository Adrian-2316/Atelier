package dev.adrianmoral.quorum;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import java.util.Map;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SecurityTest extends IntegrationTest {

    @Test
    void theApiAnswers401WhenSignedOut() throws Exception {
        mvc.perform(get("/api/me")).andExpect(status().isUnauthorized());
    }

    @Test
    void signingInStartsAnAuthorizationCodeFlowWithPkce() throws Exception {
        mvc.perform(get("/oauth2/authorization/keycloak"))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().string("Location", org.hamcrest.Matchers.startsWith("http://keycloak.invalid/auth?response_type=code")))
            .andExpect(header().string("Location", org.hamcrest.Matchers.containsString("code_challenge_method=S256")));
    }

    @Test
    void changesWithoutTheCsrfTokenAreRefused() throws Exception {
        mvc.perform(post("/api/workspaces").with(as("ana")).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("name", "x", "slug", slug("csrf")))))
            .andExpect(status().isForbidden());
    }

    @Test
    void aCsrfHeaderThatDoesntMatchTheCookieIsRefused() throws Exception {
        mvc.perform(post("/api/workspaces").with(as("ana")).contentType(MediaType.APPLICATION_JSON)
                .cookie(new jakarta.servlet.http.Cookie("XSRF-TOKEN", "from-the-cookie")).header("X-XSRF-TOKEN", "forged")
                .content(json.writeValueAsString(Map.of("name", "x", "slug", slug("csrf2")))))
            .andExpect(status().isForbidden());
    }

    @Test
    void errorsDontLeakInternals() throws Exception {
        GET("ana", "/api/w/" + slug("nope"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.trace").doesNotExist())
            .andExpect(jsonPath("$.exception").doesNotExist());
    }

    @Test
    void pagesCarryAStrictContentSecurityPolicy() throws Exception {
        mvc.perform(get("/actuator/health"))
            .andExpect(header().string("Content-Security-Policy", org.hamcrest.Matchers.containsString("frame-ancestors 'none'")))
            .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    @Test
    void theStripeWebhookIsOffWithoutKeys() throws Exception {
        mvc.perform(post("/api/stripe/webhook").contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isNotFound());
    }
}
