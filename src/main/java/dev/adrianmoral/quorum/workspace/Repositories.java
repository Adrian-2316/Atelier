package dev.adrianmoral.quorum.workspace;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public final class Repositories {
    private Repositories() {}

    public interface Workspaces extends JpaRepository<Workspace, UUID> {
        Optional<Workspace> findBySlug(String slug);
        boolean existsBySlug(String slug);
        Optional<Workspace> findByStripeCustomerId(String customerId);
        long countByCreatedBy(UUID userId);
    }

    public interface Memberships extends JpaRepository<Membership, Membership.Key> {
        @Query("select m from Membership m where m.key.userId = ?1")
        List<Membership> forUser(UUID userId);

        @Query("select m from Membership m where m.key.workspaceId = ?1 order by m.createdAt")
        List<Membership> forWorkspace(UUID workspaceId);

        @Query("select count(m) from Membership m where m.key.workspaceId = ?1")
        long countMembers(UUID workspaceId);

        @Query("select count(m) from Membership m where m.key.workspaceId = ?1 and m.role = dev.adrianmoral.quorum.workspace.Role.OWNER")
        long countOwners(UUID workspaceId);
    }
}
