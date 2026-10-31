package dev.adrianmoral.quorum.account;

import dev.adrianmoral.quorum.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** The signed-in person, as a row in our database. Created on first sign-in and kept in step with Keycloak. */
@Component
public class CurrentUser {

    private final UserRepository users;

    public CurrentUser(UserRepository users) {
        this.users = users;
    }

    public record Identity(String subject, String email, String name, boolean emailVerified) {}

    public Identity identity() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof OidcUser oidc)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "unauthorized", "Sign in first");
        }
        String name = oidc.getFullName() != null ? oidc.getFullName() : oidc.getPreferredUsername();
        return new Identity(oidc.getSubject(), oidc.getEmail(), name == null ? oidc.getEmail() : name,
            Boolean.TRUE.equals(oidc.getEmailVerified()));
    }

    @Transactional
    public User get() {
        Identity id = identity();
        if (id.email() == null) throw ApiException.forbidden("Your account has no email address");
        User user = users.findBySubject(id.subject()).orElseGet(() -> users.save(new User(id.subject(), id.email(), id.name())));
        if (!user.email().equals(id.email()) || !user.name().equals(id.name())) user.refresh(id.email(), id.name());
        return user;
    }
}
