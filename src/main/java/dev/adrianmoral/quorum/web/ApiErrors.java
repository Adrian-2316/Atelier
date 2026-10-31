package dev.adrianmoral.quorum.web;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.http.converter.HttpMessageNotReadableException;


@RestControllerAdvice
public class ApiErrors {

    private static final Logger log = LoggerFactory.getLogger(ApiErrors.class);

    public record Error(String code, String error) {}

    @ExceptionHandler(ApiException.class)
    ResponseEntity<Error> api(ApiException e) {
        return ResponseEntity.status(e.status).body(new Error(e.code, e.getMessage()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<Error> invalid(MethodArgumentNotValidException e) {
        var field = e.getBindingResult().getFieldErrors().stream().findFirst();
        String message = field.map(f -> f.getField() + " " + f.getDefaultMessage()).orElse("Invalid request");
        return ResponseEntity.badRequest().body(new Error("invalid", message));
    }

    @ExceptionHandler({HandlerMethodValidationException.class, MethodArgumentTypeMismatchException.class, HttpMessageNotReadableException.class})
    ResponseEntity<Error> unreadable(Exception e) {
        return ResponseEntity.badRequest().body(new Error("invalid", "Invalid request"));
    }

    /** Two requests raced for the same unique value, such as a workspace address. */
    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<Error> duplicate(DataIntegrityViolationException e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new Error("conflict", "That already exists"));
    }

    /** Spring's own errors (unknown path, wrong method) keep their status. */
    @ExceptionHandler(ErrorResponseException.class)
    ResponseEntity<Error> spring(ErrorResponseException e) {
        return ResponseEntity.status(e.getStatusCode()).body(new Error("error", e.getBody().getTitle() == null ? "Error" : e.getBody().getTitle()));
    }

    /** Anything unexpected: logged in full, reported without internals. */
    @ExceptionHandler(RuntimeException.class)
    ResponseEntity<Error> unexpected(RuntimeException e) {
        log.error("Unhandled error", e);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(new Error("server_error", "Something went wrong on our side"));
    }
}
