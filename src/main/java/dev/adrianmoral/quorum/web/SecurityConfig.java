package dev.adrianmoral.quorum.web;

import tools.jackson.databind.ObjectMapper;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.oauth2.client.oidc.web.logout.OidcClientInitiatedLogoutSuccessHandler;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestCustomizers;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestResolver;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;

/**
 * Backend-for-frontend: the browser never sees an OAuth token. Spring signs the user in with Keycloak
 * (authorization code + PKCE), keeps the tokens server-side, and gives the browser an HttpOnly session cookie.
 */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

    static final String CSP = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        + "font-src https://fonts.gstatic.com; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'";

    @Bean
    SecurityFilterChain security(HttpSecurity http, ClientRegistrationRepository clients) throws Exception {
        var api = PathPatternRequestMatcher.withDefaults().matcher("/api/**");
        var webhook = PathPatternRequestMatcher.withDefaults().matcher("/api/stripe/webhook");

        var logout = new OidcClientInitiatedLogoutSuccessHandler(clients);
        logout.setPostLogoutRedirectUri("{baseUrl}/");
        // The SPA logs out with fetch, which can't follow a redirect to Keycloak; hand it the URL to go to instead.
        logout.setRedirectStrategy((request, response, url) -> {
            response.setStatus(HttpStatus.OK.value());
            response.setContentType("application/json");
            response.getWriter().write(new ObjectMapper().writeValueAsString(java.util.Map.of("url", url)));
        });

        http
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/", "/index.html", "/assets/**", "/favicon.svg", "/actuator/health").permitAll()
                .requestMatchers(webhook).permitAll()
                .requestMatchers(api).authenticated()
                .anyRequest().authenticated())
            .oauth2Login(login -> login
                .authorizationEndpoint(a -> a.authorizationRequestResolver(pkce(clients)))
                .defaultSuccessUrl("/", false))
            .logout(out -> out.logoutSuccessHandler(logout))
            // The SPA reads the XSRF-TOKEN cookie and echoes it in a header on every change.
            .csrf(csrf -> csrf.spa().ignoringRequestMatchers(webhook))
            // API calls get a 401 to act on, not a redirect to the login page.
            .exceptionHandling(ex -> ex.defaultAuthenticationEntryPointFor(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED), api))
            .headers(h -> h
                .contentSecurityPolicy(csp -> csp.policyDirectives(CSP))
                .referrerPolicy(r -> r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.SAME_ORIGIN)));
        return http.build();
    }

    /** PKCE on top of the client secret, as OAuth 2.1 recommends for every client. */
    private static OAuth2AuthorizationRequestResolver pkce(ClientRegistrationRepository clients) {
        var resolver = new DefaultOAuth2AuthorizationRequestResolver(clients, "/oauth2/authorization");
        resolver.setAuthorizationRequestCustomizer(OAuth2AuthorizationRequestCustomizers.withPkce());
        return resolver;
    }
}
