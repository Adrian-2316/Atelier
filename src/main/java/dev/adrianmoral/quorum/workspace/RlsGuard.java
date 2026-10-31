package dev.adrianmoral.quorum.workspace;

import org.springframework.beans.factory.InitializingBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Refuses to start when the database role would skip row-level security. Superusers and BYPASSRLS roles ignore
 * every policy, FORCE included, so connecting as one would quietly turn tenant isolation off.
 */
@Component
class RlsGuard implements InitializingBean {

    private final JdbcTemplate jdbc;

    RlsGuard(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void afterPropertiesSet() {
        Boolean bypasses = jdbc.queryForObject(
            "select rolsuper or rolbypassrls from pg_roles where rolname = current_user", Boolean.class);
        if (Boolean.TRUE.equals(bypasses)) {
            throw new IllegalStateException("The database user bypasses row-level security (it is a superuser or has "
                + "BYPASSRLS). Connect Quorum as a normal role that owns its database; see README.");
        }
    }
}
