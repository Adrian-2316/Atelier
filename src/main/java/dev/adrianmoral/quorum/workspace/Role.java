package dev.adrianmoral.quorum.workspace;

/** Owners run billing and can make admins; admins manage boards, members and invitations; members give feedback. */
public enum Role {
    MEMBER, ADMIN, OWNER;

    public boolean atLeast(Role other) {
        return compareTo(other) >= 0;
    }
}
