package dev.adrianmoral.quorum;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** One team must never see or touch another team's data: checked at the API and in the database itself. */
class TenancyTest extends IntegrationTest {

    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate tx;

    @Test
    void outsidersGetNotFoundNotForbidden() throws Exception {
        String ws = workspace("ana", "acme");
        String board = firstBoard("ana", ws);
        String postId = newPost("ana", ws, board, "Private idea");

        // A 404 doesn't even confirm the workspace exists.
        GET("ben", "/api/w/" + ws).andExpect(status().isNotFound());
        GET("ben", "/api/w/" + ws + "/boards/" + board + "/posts").andExpect(status().isNotFound());
        GET("ben", "/api/w/" + ws + "/posts/" + postId).andExpect(status().isNotFound());
        PUT("ben", "/api/w/" + ws + "/posts/" + postId + "/vote").andExpect(status().isNotFound());
    }

    @Test
    void anotherWorkspacesIdsDontWorkThroughYourOwn() throws Exception {
        String mine = workspace("ana", "mine");
        String theirs = workspace("ben", "theirs");
        String theirPost = newPost("ben", theirs, firstBoard("ben", theirs), "Their idea");
        String theirBoard = firstBoard("ben", theirs);

        // Ana is a member of "mine", and tries Ben's ids through it.
        GET("ana", "/api/w/" + mine + "/posts/" + theirPost).andExpect(status().isNotFound());
        GET("ana", "/api/w/" + mine + "/boards/" + theirBoard + "/posts").andExpect(status().isNotFound());
        PUT("ana", "/api/w/" + mine + "/posts/" + theirPost + "/vote").andExpect(status().isNotFound());
        POST("ana", "/api/w/" + mine + "/posts/" + theirPost + "/comments", Map.of("body", "hi")).andExpect(status().isNotFound());
    }

    @Test
    void postgresHidesOtherTenantsRowsEvenFromAQueryWithoutAFilter() throws Exception {
        String a = workspace("ana", "rls-a");
        String b = workspace("ben", "rls-b");
        newPost("ana", a, firstBoard("ana", a), "A's idea");
        newPost("ben", b, firstBoard("ben", b), "B's idea");
        UUID idA = id(a), idB = id(b);

        // Inside A's transaction, a query with no where-clause still only sees A.
        Long others = inside(idA, () -> jdbc.queryForObject("select count(*) from posts where workspace_id = ?", Long.class, idB));
        Long all = inside(idA, () -> jdbc.queryForObject("select count(*) from posts", Long.class));
        assertThat(others).isZero();
        assertThat(all).isEqualTo(1);

        // No workspace set: nothing at all.
        Long none = tx.execute(s -> jdbc.queryForObject("select count(*) from posts", Long.class));
        assertThat(none).isZero();

        // Writing into B from A's transaction is refused by the policy's WITH CHECK.
        assertThatThrownBy(() -> inside(idA, () -> jdbc.update(
            "insert into boards (id, workspace_id, name, description) values (gen_random_uuid(), ?, 'sneaky', '')", idB)))
            .isInstanceOf(DataAccessException.class)
            .rootCause().hasMessageContaining("violates row-level security policy");
    }

    private UUID id(String slug) {
        return jdbc.queryForObject("select id from workspaces where slug = ?", UUID.class, slug);
    }

    private <T> T inside(UUID workspace, java.util.function.Supplier<T> work) {
        return tx.execute(s -> {
            jdbc.queryForObject("select set_config('app.workspace_id', ?, true)", String.class, workspace.toString());
            return work.get();
        });
    }
}
