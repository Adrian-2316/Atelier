package dev.adrianmoral.quorum.workspace;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;
import java.util.function.Supplier;

/**
 * Runs work inside one workspace. It opens a transaction and tells Postgres which workspace it is for, so the
 * row-level security policies (see V1__schema.sql) hide every other tenant's rows, even from a query that forgot
 * its {@code where workspace_id = ...}. The setting is transaction-local and disappears at commit.
 */
@Component
public class Tenancy {

    private final TransactionTemplate tx;
    private final JdbcTemplate jdbc;

    public Tenancy(TransactionTemplate tx, JdbcTemplate jdbc) {
        this.tx = tx;
        this.jdbc = jdbc;
    }

    public <T> T in(UUID workspaceId, Supplier<T> work) {
        return tx.execute(status -> {
            jdbc.queryForObject("select set_config('app.workspace_id', ?, true)", String.class, workspaceId.toString());
            return work.get();
        });
    }

    public void run(UUID workspaceId, Runnable work) {
        in(workspaceId, () -> {
            work.run();
            return null;
        });
    }
}
