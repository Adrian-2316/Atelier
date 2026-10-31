package dev.adrianmoral.quorum.workspace;

/** What each plan allows. Limits are checked on the server whenever something is created. */
public enum Plan {
    FREE("Free", 0, 1, 3, false),
    TEAM("Team", 29, 10, 15, false),
    BUSINESS("Business", 99, Integer.MAX_VALUE, Integer.MAX_VALUE, true);

    public final String label;
    public final int eurosPerMonth;
    public final int boards;
    public final int members;
    public final boolean auditExport;

    Plan(String label, int eurosPerMonth, int boards, int members, boolean auditExport) {
        this.label = label;
        this.eurosPerMonth = eurosPerMonth;
        this.boards = boards;
        this.members = members;
        this.auditExport = auditExport;
    }
}
