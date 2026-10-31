package dev.adrianmoral.quorum;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import tools.jackson.databind.ObjectMapper;

import java.util.UUID;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oidcLogin;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * Boots the whole app against the test database. Keycloak is replaced by a fixed client registration and
 * {@code oidcLogin()}, so the tests need Postgres and nothing else. Every test uses fresh people and workspace
 * addresses, so tests don't depend on each other or on a clean database.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(IntegrationTest.FakeKeycloak.class)
public abstract class IntegrationTest {

    @Autowired protected MockMvc mvc;
    protected final ObjectMapper json = new ObjectMapper();
    protected final String run = UUID.randomUUID().toString().substring(0, 8);

    @TestConfiguration
    static class FakeKeycloak {
        @Bean
        ClientRegistrationRepository clientRegistrations() {
            return new InMemoryClientRegistrationRepository(ClientRegistration.withRegistrationId("keycloak")
                .clientId("quorum-web").clientSecret("not-a-real-secret")
                .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                .redirectUri("{baseUrl}/login/oauth2/code/{registrationId}")
                .scope("openid", "profile", "email")
                .authorizationUri("http://keycloak.invalid/auth").tokenUri("http://keycloak.invalid/token")
                .jwkSetUri("http://keycloak.invalid/certs").userInfoUri("http://keycloak.invalid/userinfo")
                .userNameAttributeName("sub").build());
        }
    }

    /** Someone signed in through Keycloak with a verified email address. */
    protected RequestPostProcessor as(String who) {
        String name = Character.toUpperCase(who.charAt(0)) + who.substring(1) + " Test";
        return oidcLogin().idToken(t -> t.subject("sub-" + who + "-" + run)
            .claim("email", email(who)).claim("email_verified", true).claim("name", name));
    }

    protected String email(String who) {
        return who + "-" + run + "@example.test";
    }

    protected String slug(String base) {
        return base + "-" + run;
    }

    protected ResultActions call(String who, MockHttpServletRequestBuilder req, Object body) throws Exception {
        // What the SPA does: echo the XSRF-TOKEN cookie in the X-XSRF-TOKEN header.
        String token = UUID.randomUUID().toString();
        req.with(as(who)).cookie(new jakarta.servlet.http.Cookie("XSRF-TOKEN", token)).header("X-XSRF-TOKEN", token);
        if (body != null) req.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        return mvc.perform(req);
    }

    protected ResultActions GET(String who, String path) throws Exception { return call(who, get(path), null); }
    protected ResultActions POST(String who, String path, Object body) throws Exception { return call(who, post(path), body); }
    protected ResultActions PUT(String who, String path) throws Exception { return call(who, put(path), null); }
    protected ResultActions PATCH(String who, String path, Object body) throws Exception { return call(who, patch(path), body); }
    protected ResultActions DELETE(String who, String path) throws Exception { return call(who, delete(path), null); }

    protected tools.jackson.databind.JsonNode body(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }

    /** Creates a workspace owned by {@code owner} and returns its address. */
    protected String workspace(String owner, String base) throws Exception {
        String s = slug(base);
        POST(owner, "/api/workspaces", java.util.Map.of("name", base, "slug", s))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isCreated());
        return s;
    }

    /** Invites {@code who} and has them accept. */
    protected void join(String admin, String ws, String who, String role) throws Exception {
        String link = body(POST(admin, "/api/w/" + ws + "/invitations", java.util.Map.of("email", email(who), "role", role))).get("link").asString();
        POST(who, "/api/invitations/" + link.substring(link.lastIndexOf('/') + 1) + "/accept", null)
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk());
    }

    protected String firstBoard(String who, String ws) throws Exception {
        return body(GET(who, "/api/w/" + ws + "/boards")).get(0).get("id").asString();
    }

    protected String newPost(String who, String ws, String board, String title) throws Exception {
        return body(POST(who, "/api/w/" + ws + "/boards/" + board + "/posts", java.util.Map.of("title", title, "body", ""))).get("id").asString();
    }
}
