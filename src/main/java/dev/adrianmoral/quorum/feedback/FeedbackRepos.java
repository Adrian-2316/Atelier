package dev.adrianmoral.quorum.feedback;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * Note that none of these filter by workspace beyond what the method names say: row-level security already limits
 * every query to the workspace of the current transaction.
 */
public final class FeedbackRepos {
    private FeedbackRepos() {}

    public interface Boards extends JpaRepository<Board, UUID> {
        List<Board> findAllByOrderByCreatedAt();
    }

    public interface Posts extends JpaRepository<Post, UUID> {
        List<Post> findByBoardIdOrderByVoteCountDescCreatedAtDesc(UUID boardId);
        List<Post> findByBoardIdOrderByCreatedAtDesc(UUID boardId);
        long countByBoardId(UUID boardId);

        @Modifying
        @Query("update Post p set p.voteCount = p.voteCount + ?2 where p.id = ?1")
        void addVotes(UUID postId, int delta);

        @Modifying
        @Query("update Post p set p.commentCount = p.commentCount + 1 where p.id = ?1")
        void addComment(UUID postId);
    }

    public interface Votes extends JpaRepository<Vote, Vote.Key> {
        @Query("select v.key.postId from Vote v where v.key.userId = ?1 and v.key.postId in ?2")
        List<UUID> votedBy(UUID userId, Collection<UUID> postIds);
    }

    public interface Comments extends JpaRepository<Comment, UUID> {
        List<Comment> findByPostIdOrderByCreatedAt(UUID postId);
    }
}
