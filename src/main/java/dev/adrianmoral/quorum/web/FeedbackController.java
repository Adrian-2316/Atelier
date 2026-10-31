package dev.adrianmoral.quorum.web;

import dev.adrianmoral.quorum.feedback.FeedbackService;
import dev.adrianmoral.quorum.feedback.Post;
import dev.adrianmoral.quorum.workspace.Access;
import dev.adrianmoral.quorum.workspace.Role;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/w/{slug}")
public class FeedbackController {

    private final Access access;
    private final FeedbackService feedback;

    public FeedbackController(Access access, FeedbackService feedback) {
        this.access = access;
        this.feedback = feedback;
    }

    @GetMapping("/boards")
    public List<FeedbackService.BoardView> boards(@PathVariable String slug) {
        return feedback.boards(access.require(slug, Role.MEMBER));
    }

    public record NewBoard(@NotBlank @Size(max = 60) String name, @Size(max = 280) String description) {}

    @PostMapping("/boards")
    @ResponseStatus(HttpStatus.CREATED)
    public FeedbackService.BoardView createBoard(@PathVariable String slug, @Valid @RequestBody NewBoard body) {
        return feedback.createBoard(access.require(slug, Role.ADMIN), body.name().strip(),
            body.description() == null ? "" : body.description().strip());
    }

    @DeleteMapping("/boards/{boardId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteBoard(@PathVariable String slug, @PathVariable UUID boardId) {
        feedback.deleteBoard(access.require(slug, Role.ADMIN), boardId);
    }

    @GetMapping("/boards/{boardId}/posts")
    public List<FeedbackService.PostView> posts(@PathVariable String slug, @PathVariable UUID boardId,
                                                @RequestParam(defaultValue = "top") String sort) {
        return feedback.posts(access.require(slug, Role.MEMBER), boardId, sort);
    }

    public record NewPost(@NotBlank @Size(max = 120) String title, @Size(max = 4000) String body) {}

    @PostMapping("/boards/{boardId}/posts")
    @ResponseStatus(HttpStatus.CREATED)
    public FeedbackService.PostView createPost(@PathVariable String slug, @PathVariable UUID boardId, @Valid @RequestBody NewPost body) {
        return feedback.createPost(access.require(slug, Role.MEMBER), boardId, body.title().strip(),
            body.body() == null ? "" : body.body().strip());
    }

    @GetMapping("/posts/{postId}")
    public FeedbackService.PostDetail post(@PathVariable String slug, @PathVariable UUID postId) {
        return feedback.post(access.require(slug, Role.MEMBER), postId);
    }

    public record Status(@NotNull Post.Status status) {}

    @PatchMapping("/posts/{postId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void status(@PathVariable String slug, @PathVariable UUID postId, @Valid @RequestBody Status body) {
        feedback.setStatus(access.require(slug, Role.ADMIN), postId, body.status());
    }

    @PutMapping("/posts/{postId}/vote")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void vote(@PathVariable String slug, @PathVariable UUID postId) {
        feedback.vote(access.require(slug, Role.MEMBER), postId, true);
    }

    @DeleteMapping("/posts/{postId}/vote")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unvote(@PathVariable String slug, @PathVariable UUID postId) {
        feedback.vote(access.require(slug, Role.MEMBER), postId, false);
    }

    public record NewComment(@NotBlank @Size(max = 2000) String body) {}

    @PostMapping("/posts/{postId}/comments")
    @ResponseStatus(HttpStatus.CREATED)
    public FeedbackService.CommentView comment(@PathVariable String slug, @PathVariable UUID postId, @Valid @RequestBody NewComment body) {
        return feedback.comment(access.require(slug, Role.MEMBER), postId, body.body().strip());
    }
}
