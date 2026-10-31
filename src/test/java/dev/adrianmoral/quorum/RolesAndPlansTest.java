package dev.adrianmoral.quorum;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class RolesAndPlansTest extends IntegrationTest {

    @Test
    void membersPostAndVoteButDontRunTheBoard() throws Exception {
        String ws = workspace("ana", "roles");
        join("ana", ws, "mo", "MEMBER");
        String board = firstBoard("ana", ws);
        String id = newPost("mo", ws, board, "Member's idea");

        PUT("ana", "/api/w/" + ws + "/posts/" + id + "/vote").andExpect(status().isNoContent());
        GET("mo", "/api/w/" + ws + "/posts/" + id).andExpect(jsonPath("$.post.votes").value(2));

        PATCH("mo", "/api/w/" + ws + "/posts/" + id, Map.of("status", "DONE")).andExpect(status().isForbidden());
        POST("mo", "/api/w/" + ws + "/invitations", Map.of("email", "x@example.test", "role", "MEMBER")).andExpect(status().isForbidden());
        GET("mo", "/api/w/" + ws + "/audit").andExpect(status().isForbidden());
        PATCH("ana", "/api/w/" + ws + "/posts/" + id, Map.of("status", "PLANNED")).andExpect(status().isNoContent());
    }

    @Test
    void votingTwiceCountsOnce() throws Exception {
        String ws = workspace("ana", "votes");
        String id = newPost("ana", ws, firstBoard("ana", ws), "Idea");
        PUT("ana", "/api/w/" + ws + "/posts/" + id + "/vote").andExpect(status().isNoContent());
        PUT("ana", "/api/w/" + ws + "/posts/" + id + "/vote").andExpect(status().isNoContent());
        GET("ana", "/api/w/" + ws + "/posts/" + id).andExpect(jsonPath("$.post.votes").value(1));
        DELETE("ana", "/api/w/" + ws + "/posts/" + id + "/vote").andExpect(status().isNoContent());
        GET("ana", "/api/w/" + ws + "/posts/" + id).andExpect(jsonPath("$.post.votes").value(0));
    }

    @Test
    void adminsCantPromoteOwnersAndTheLastOwnerCantLeave() throws Exception {
        String ws = workspace("ana", "owners");
        join("ana", ws, "al", "ADMIN");
        String anaId = memberId("ana", ws, email("ana"));
        String alId = memberId("ana", ws, email("al"));

        PATCH("al", "/api/w/" + ws + "/members/" + alId, Map.of("role", "OWNER")).andExpect(status().isForbidden());
        DELETE("al", "/api/w/" + ws + "/members/" + anaId).andExpect(status().isForbidden());
        DELETE("ana", "/api/w/" + ws + "/members/" + anaId).andExpect(status().isConflict());
        POST("ana", "/api/w/" + ws + "/invitations", Map.of("email", "o@example.test", "role", "OWNER")).andExpect(status().isForbidden());
    }

    @Test
    void theFreePlanStopsAtOneBoardAndThreePeople() throws Exception {
        String ws = workspace("ana", "free");
        POST("ana", "/api/w/" + ws + "/boards", Map.of("name", "Bugs", "description", ""))
            .andExpect(status().isPaymentRequired()).andExpect(jsonPath("$.code").value("upgrade_required"));

        join("ana", ws, "b2", "MEMBER");
        join("ana", ws, "b3", "MEMBER");
        POST("ana", "/api/w/" + ws + "/invitations", Map.of("email", email("b4"), "role", "MEMBER"))
            .andExpect(status().isPaymentRequired());
    }

    @Test
    void anInvitationOnlyWorksForItsEmailAndOnlyOnce() throws Exception {
        String ws = workspace("ana", "invites");
        String link = body(POST("ana", "/api/w/" + ws + "/invitations", Map.of("email", email("tom"), "role", "MEMBER"))).get("link").asString();
        String token = link.substring(link.lastIndexOf('/') + 1);

        POST("eve", "/api/invitations/" + token + "/accept", null).andExpect(status().isForbidden());
        GET("eve", "/api/w/" + ws).andExpect(status().isNotFound());
        POST("tom", "/api/invitations/" + token + "/accept", null).andExpect(status().isOk());
        POST("tom", "/api/invitations/" + token + "/accept", null).andExpect(status().isNotFound());
        GET("anyone", "/api/invitations/not-a-token").andExpect(status().isNotFound());
    }

    @Test
    void workspaceAddressesAreValidatedAndUnique() throws Exception {
        String ws = workspace("ana", "unique");
        POST("ben", "/api/workspaces", Map.of("name", "Copy", "slug", ws)).andExpect(status().isConflict());
        POST("ben", "/api/workspaces", Map.of("name", "Bad", "slug", "Not A Slug")).andExpect(status().isBadRequest());
        POST("ben", "/api/workspaces", Map.of("name", "Api", "slug", "api")).andExpect(status().isConflict());
    }

    private String memberId(String who, String ws, String email) throws Exception {
        for (var m : body(GET(who, "/api/w/" + ws + "/members"))) {
            if (m.get("email").asString().equals(email)) return m.get("userId").asString();
        }
        throw new AssertionError("no member " + email);
    }
}
