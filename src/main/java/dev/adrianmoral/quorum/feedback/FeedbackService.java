package dev.adrianmoral.quorum.feedback;

import dev.adrianmoral.quorum.account.User;
import dev.adrianmoral.quorum.account.UserRepository;
import dev.adrianmoral.quorum.audit.AuditLog;
import dev.adrianmoral.quorum.web.ApiException;
import dev.adrianmoral.quorum.workspace.Access.Ctx;
import dev.adrianmoral.quorum.workspace.Role;
import dev.adrianmoral.quorum.workspace.Tenancy;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import java.util.stream.Collectors;

/** Boards, posts, votes and comments. Every method runs inside the caller's workspace. */
@Service
public class FeedbackService {

    private final Tenancy tenancy;
    private final FeedbackRepos.Boards boards;
    private final FeedbackRepos.Posts posts;
    private final FeedbackRepos.Votes votes;
    private final FeedbackRepos.Comments comments;
    private final UserRepository users;
    private final AuditLog audit;

    public FeedbackService(Tenancy tenancy, FeedbackRepos.Boards boards, FeedbackRepos.Posts posts, FeedbackRepos.Votes votes,
                           FeedbackRepos.Comments comments, UserRepository users, AuditLog audit) {
        this.tenancy = tenancy;
        this.boards = boards;
        this.posts = posts;
        this.votes = votes;
        this.comments = comments;
        this.users = users;
        this.audit = audit;
    }

    public record BoardView(UUID id, String name, String description, long posts) {}

    public record PostView(UUID id, UUID boardId, String title, String body, String status, String author, int votes,
                           int comments, boolean voted, Instant createdAt) {}

    public record CommentView(UUID id, String author, String body, Instant createdAt) {}

    public record PostDetail(PostView post, List<CommentView> comments) {}

    public List<BoardView> boards(Ctx ctx) {
        return tenancy.in(ctx.id(), () -> boards.findAllByOrderByCreatedAt().stream()
            .map(b -> new BoardView(b.id(), b.name(), b.description(), posts.countByBoardId(b.id()))).toList());
    }

    public long boardCount(Ctx ctx) {
        return tenancy.in(ctx.id(), boards::count);
    }

    public BoardView createBoard(Ctx ctx, String name, String description) {
        require(ctx, Role.ADMIN);
        return tenancy.in(ctx.id(), () -> {
            if (boards.count() >= ctx.workspace().plan().boards) {
                throw ApiException.upgrade("The " + ctx.workspace().plan().label + " plan includes "
                    + ctx.workspace().plan().boards + " board" + (ctx.workspace().plan().boards == 1 ? "" : "s") + ". Upgrade to add more.");
            }
            Board b = boards.save(new Board(ctx.id(), name, description));
            audit.record(ctx.id(), ctx.user().id(), "board.created", b.name(), "");
            return new BoardView(b.id(), b.name(), b.description(), 0);
        });
    }

    public void deleteBoard(Ctx ctx, UUID boardId) {
        require(ctx, Role.ADMIN);
        tenancy.run(ctx.id(), () -> {
            Board b = boards.findById(boardId).orElseThrow(() -> ApiException.notFound("Board"));
            if (boards.count() == 1) throw ApiException.conflict("A workspace needs at least one board");
            boards.delete(b);
            audit.record(ctx.id(), ctx.user().id(), "board.deleted", b.name(), "");
        });
    }

    public List<PostView> posts(Ctx ctx, UUID boardId, String sort) {
        return tenancy.in(ctx.id(), () -> {
            boards.findById(boardId).orElseThrow(() -> ApiException.notFound("Board"));
            List<Post> list = "new".equals(sort) ? posts.findByBoardIdOrderByCreatedAtDesc(boardId)
                : posts.findByBoardIdOrderByVoteCountDescCreatedAtDesc(boardId);
            return views(ctx, list);
        });
    }

    public PostView createPost(Ctx ctx, UUID boardId, String title, String body) {
        return tenancy.in(ctx.id(), () -> {
            boards.findById(boardId).orElseThrow(() -> ApiException.notFound("Board"));
            Post p = posts.save(new Post(ctx.id(), boardId, title, body, ctx.user().id()));
            // You support your own idea.
            votes.save(new Vote(ctx.id(), p.id(), ctx.user().id()));
            posts.flush();
            posts.addVotes(p.id(), 1);
            return new PostView(p.id(), boardId, p.title(), p.body(), p.status().name(), ctx.user().name(), 1, 0, true, p.createdAt());
        });
    }

    public PostDetail post(Ctx ctx, UUID postId) {
        return tenancy.in(ctx.id(), () -> {
            Post p = posts.findById(postId).orElseThrow(() -> ApiException.notFound("Post"));
            List<Comment> list = comments.findByPostIdOrderByCreatedAt(postId);
            Set<UUID> people = new HashSet<>(list.stream().map(Comment::authorId).toList());
            Map<UUID, String> names = names(people);
            return new PostDetail(views(ctx, List.of(p)).getFirst(),
                list.stream().map(c -> new CommentView(c.id(), names.getOrDefault(c.authorId(), "Someone"), c.body(), c.createdAt())).toList());
        });
    }

    public void setStatus(Ctx ctx, UUID postId, Post.Status status) {
        require(ctx, Role.ADMIN);
        tenancy.run(ctx.id(), () -> {
            Post p = posts.findById(postId).orElseThrow(() -> ApiException.notFound("Post"));
            if (p.status() == status) return;
            String before = p.status().name();
            p.changeStatus(status);
            audit.record(ctx.id(), ctx.user().id(), "post.status_changed", p.title(), before + " → " + status.name());
        });
    }

    /** Votes are idempotent: voting twice counts once. */
    public void vote(Ctx ctx, UUID postId, boolean on) {
        tenancy.run(ctx.id(), () -> {
            posts.findById(postId).orElseThrow(() -> ApiException.notFound("Post"));
            Vote.Key key = new Vote.Key(postId, ctx.user().id());
            boolean has = votes.existsById(key);
            if (on && !has) {
                votes.save(new Vote(ctx.id(), postId, ctx.user().id()));
                votes.flush();
                posts.addVotes(postId, 1);
            } else if (!on && has) {
                votes.deleteById(key);
                votes.flush();
                posts.addVotes(postId, -1);
            }
        });
    }

    public CommentView comment(Ctx ctx, UUID postId, String body) {
        return tenancy.in(ctx.id(), () -> {
            posts.findById(postId).orElseThrow(() -> ApiException.notFound("Post"));
            Comment c = comments.save(new Comment(ctx.id(), postId, ctx.user().id(), body));
            comments.flush();
            posts.addComment(postId);
            return new CommentView(c.id(), ctx.user().name(), c.body(), c.createdAt());
        });
    }

    private List<PostView> views(Ctx ctx, List<Post> list) {
        if (list.isEmpty()) return List.of();
        Set<UUID> voted = new HashSet<>(votes.votedBy(ctx.user().id(), list.stream().map(Post::id).toList()));
        Map<UUID, String> names = names(list.stream().map(Post::authorId).collect(Collectors.toSet()));
        return list.stream().map(p -> new PostView(p.id(), p.boardId(), p.title(), p.body(), p.status().name(),
            names.getOrDefault(p.authorId(), "Someone"), p.voteCount(), p.commentCount(), voted.contains(p.id()), p.createdAt())).toList();
    }

    private Map<UUID, String> names(Collection<UUID> ids) {
        return users.findAllById(ids).stream().collect(Collectors.toMap(User::id, User::name, (a, b) -> a, () -> new java.util.HashMap<>()));
    }

    private static void require(Ctx ctx, Role role) {
        if (!ctx.role().atLeast(role)) throw ApiException.forbidden("This needs the " + role.name().toLowerCase() + " role");
    }

}
