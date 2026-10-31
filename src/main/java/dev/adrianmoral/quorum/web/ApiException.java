package dev.adrianmoral.quorum.web;

import org.springframework.http.HttpStatus;

/** A request we refuse on purpose, with a message the person can act on. */
public class ApiException extends RuntimeException {

    public final HttpStatus status;
    public final String code;

    public ApiException(HttpStatus status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    /** Also used for workspaces you aren't in, so their existence doesn't leak. */
    public static ApiException notFound(String what) {
        return new ApiException(HttpStatus.NOT_FOUND, "not_found", what + " not found");
    }

    public static ApiException forbidden(String message) {
        return new ApiException(HttpStatus.FORBIDDEN, "forbidden", message);
    }

    public static ApiException conflict(String message) {
        return new ApiException(HttpStatus.CONFLICT, "conflict", message);
    }

    /** The plan doesn't allow this; the UI offers an upgrade. */
    public static ApiException upgrade(String message) {
        return new ApiException(HttpStatus.PAYMENT_REQUIRED, "upgrade_required", message);
    }
}
