package com.jobtracker.careerflow.database;

import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.Set;

@Component
public class GroupService {
    private static final int MAX_GROUPS = 200;

    private final Environment environment;
    private final ApplicationService applicationSandboxService;

    public GroupService(Environment environment, ApplicationService applicationSandboxService) {
        this.environment = environment;
        this.applicationSandboxService = applicationSandboxService;
    }

    public GroupOverview overview(String email, String query) throws Exception {
        String keyword = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        try (Connection connection = openConnection()) {
            UserIdentity user = requireActiveUser(connection, email);
            CurrentGroupView currentGroup = user.groupId() == null ? null : loadCurrentGroup(connection, user);
            List<PendingRequestView> myPendingRequests = loadMyPendingRequests(connection, user.id());
            List<IncomingRequestView> incomingRequests = currentGroup != null && currentGroup.isCreator()
                ? loadIncomingRequests(connection, user.groupId())
                : List.of();
            Set<Long> myPendingGroupIds = new HashSet<>();
            for (PendingRequestView item : myPendingRequests) {
                myPendingGroupIds.add(Long.parseLong(item.groupId()));
            }
            List<GroupSummary> groups = listGroups(connection, keyword, myPendingGroupIds, user.groupId());
            return new GroupOverview(currentGroup, myPendingRequests, incomingRequests, groups);
        }
    }

    public GroupMutationResult createGroup(String email, String rawName) throws Exception {
        String cleanName = cleanGroupName(rawName);
        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                UserIdentity user = requireActiveUser(connection, email);
                if (user.groupId() != null) {
                    throw new GroupValidationException("你当前已在小组中，请先退出当前小组再创建新小组");
                }
                ensureGroupNameAvailable(connection, cleanName);
                long groupId;
                try (PreparedStatement statement = connection.prepareStatement(
                    "INSERT INTO interview_groups(name,creator_user_id) VALUES(?,?) RETURNING id"
                )) {
                    statement.setString(1, cleanName);
                    statement.setLong(2, user.id());
                    try (ResultSet result = statement.executeQuery()) {
                        result.next();
                        groupId = result.getLong(1);
                    }
                }
                try (PreparedStatement update = connection.prepareStatement("UPDATE users SET group_id=? WHERE id=?")) {
                    update.setLong(1, groupId);
                    update.setLong(2, user.id());
                    update.executeUpdate();
                }
                cancelPendingRequestsForUser(connection, user.id(), user.id());
                connection.commit();
                return new GroupMutationResult(true, String.valueOf(groupId), "小组已创建并自动加入");
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    public JoinRequestResult requestJoin(String email, long groupId) throws Exception {
        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                UserIdentity user = requireActiveUser(connection, email);
                if (user.groupId() != null) {
                    throw new GroupValidationException("你当前已在小组中，请先退出当前小组再申请加入其他小组");
                }
                String groupName;
                try (PreparedStatement check = connection.prepareStatement(
                    "SELECT name FROM interview_groups WHERE id=?"
                )) {
                    check.setLong(1, groupId);
                    try (ResultSet result = check.executeQuery()) {
                        if (!result.next()) throw new GroupNotFoundException("目标小组不存在或已解散");
                        groupName = result.getString(1);
                    }
                }
                try (PreparedStatement dup = connection.prepareStatement(
                    "SELECT 1 FROM group_join_requests WHERE group_id=? AND user_id=? AND status='pending'"
                )) {
                    dup.setLong(1, groupId);
                    dup.setLong(2, user.id());
                    try (ResultSet result = dup.executeQuery()) {
                        if (result.next()) throw new GroupConflictException("你已向该小组提交过申请，请等待创建者审批");
                    }
                }
                long requestId;
                try (PreparedStatement insert = connection.prepareStatement(
                    "INSERT INTO group_join_requests(group_id,user_id,status) VALUES(?,?,'pending') RETURNING id"
                )) {
                    insert.setLong(1, groupId);
                    insert.setLong(2, user.id());
                    try (ResultSet result = insert.executeQuery()) {
                        result.next();
                        requestId = result.getLong(1);
                    }
                }
                connection.commit();
                return new JoinRequestResult(true, String.valueOf(requestId), "已提交加入「" + groupName + "」的申请，等待创建者同意");
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    public GroupMutationResult cancelJoinRequest(String email, long requestId) throws Exception {
        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                UserIdentity user = requireActiveUser(connection, email);
                try (PreparedStatement update = connection.prepareStatement(
                    "UPDATE group_join_requests SET status='cancelled',reviewed_at=NOW(),reviewed_by=? "
                        + "WHERE id=? AND user_id=? AND status='pending'"
                )) {
                    update.setLong(1, user.id());
                    update.setLong(2, requestId);
                    update.setLong(3, user.id());
                    if (update.executeUpdate() != 1) {
                        throw new GroupNotFoundException("未找到可撤回的加入申请");
                    }
                }
                connection.commit();
                return new GroupMutationResult(true, "", "已撤回加入申请");
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    public GroupMutationResult reviewJoinRequest(String email, long requestId, boolean approve) throws Exception {
        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                UserIdentity reviewer = requireActiveUser(connection, email);
                long groupId;
                long applicantId;
                Long creatorId;
                String groupName;
                try (PreparedStatement query = connection.prepareStatement(
                    "SELECT r.group_id,r.user_id,g.creator_user_id,g.name "
                        + "FROM group_join_requests r JOIN interview_groups g ON g.id=r.group_id "
                        + "WHERE r.id=? AND r.status='pending'"
                )) {
                    query.setLong(1, requestId);
                    try (ResultSet result = query.executeQuery()) {
                        if (!result.next()) throw new GroupNotFoundException("该申请不存在或已被处理");
                        groupId = result.getLong(1);
                        applicantId = result.getLong(2);
                        Object creatorObj = result.getObject(3);
                        creatorId = creatorObj == null ? null : ((Number) creatorObj).longValue();
                        groupName = result.getString(4);
                    }
                }
                boolean allowed = reviewer.isAdmin() || (creatorId != null && creatorId == reviewer.id());
                if (!allowed) {
                    throw new GroupForbiddenException("只有小组创建者或管理员可以审批加入申请");
                }
                if (approve) {
                    Long applicantCurrentGroup;
                    try (PreparedStatement checkApplicant = connection.prepareStatement(
                        "SELECT group_id,disabled_at IS NOT NULL AS disabled FROM users WHERE id=?"
                    )) {
                        checkApplicant.setLong(1, applicantId);
                        try (ResultSet result = checkApplicant.executeQuery()) {
                            if (!result.next() || result.getBoolean("disabled")) {
                                markRequestStatus(connection, requestId, "rejected", reviewer.id());
                                connection.commit();
                                throw new GroupValidationException("申请用户不存在或已停用，已自动关闭申请");
                            }
                            Object grp = result.getObject("group_id");
                            applicantCurrentGroup = grp == null ? null : ((Number) grp).longValue();
                        }
                    }
                    if (applicantCurrentGroup != null) {
                        markRequestStatus(connection, requestId, "cancelled", reviewer.id());
                        connection.commit();
                        throw new GroupConflictException("该用户已加入其他小组，申请已自动取消");
                    }
                    try (PreparedStatement assign = connection.prepareStatement("UPDATE users SET group_id=? WHERE id=?")) {
                        assign.setLong(1, groupId);
                        assign.setLong(2, applicantId);
                        assign.executeUpdate();
                    }
                    markRequestStatus(connection, requestId, "approved", reviewer.id());
                    cancelPendingRequestsForUser(connection, applicantId, reviewer.id());
                    connection.commit();
                    return new GroupMutationResult(true, String.valueOf(groupId), "已同意加入「" + groupName + "」");
                } else {
                    markRequestStatus(connection, requestId, "rejected", reviewer.id());
                    connection.commit();
                    return new GroupMutationResult(true, String.valueOf(groupId), "已拒绝该加入申请");
                }
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    public GroupMutationResult leaveGroup(String email) throws Exception {
        try (Connection connection = openConnection()) {
            connection.setAutoCommit(false);
            try {
                UserIdentity user = requireActiveUser(connection, email);
                if (user.groupId() == null) {
                    throw new GroupValidationException("你当前未加入任何小组");
                }
                long oldGroupId = user.groupId();
                try (PreparedStatement update = connection.prepareStatement("UPDATE users SET group_id=NULL WHERE id=?")) {
                    update.setLong(1, user.id());
                    update.executeUpdate();
                }
                boolean deleted = reconcileGroupAfterMemberRemoval(connection, oldGroupId);
                connection.commit();
                return new GroupMutationResult(true, "", deleted ? "已退出小组，小组因人数为 0 已自动删除" : "已退出小组");
            } catch (Exception exception) {
                connection.rollback();
                throw exception;
            }
        }
    }

    /**
     * After a member leaves or is removed from {@code groupId}, deletes the group if it has 0 members left,
     * or transfers {@code creator_user_id} to the earliest remaining member if the creator is no longer in the group.
     *
     * @return {@code true} if the group was automatically deleted.
     */
    public static boolean reconcileGroupAfterMemberRemoval(Connection connection, long groupId) throws Exception {
        Long firstRemainingUserId = null;
        int remainingCount = 0;
        try (PreparedStatement countStmt = connection.prepareStatement(
            "SELECT id FROM users WHERE group_id=? ORDER BY created_at ASC,id ASC"
        )) {
            countStmt.setLong(1, groupId);
            try (ResultSet result = countStmt.executeQuery()) {
                while (result.next()) {
                    if (firstRemainingUserId == null) firstRemainingUserId = result.getLong(1);
                    remainingCount++;
                }
            }
        }
        if (remainingCount == 0) {
            try (PreparedStatement del = connection.prepareStatement("DELETE FROM interview_groups WHERE id=?")) {
                del.setLong(1, groupId);
                del.executeUpdate();
            }
            return true;
        }
        Long currentCreatorId = null;
        try (PreparedStatement creatorStmt = connection.prepareStatement(
            "SELECT creator_user_id FROM interview_groups WHERE id=?"
        )) {
            creatorStmt.setLong(1, groupId);
            try (ResultSet result = creatorStmt.executeQuery()) {
                if (result.next() && result.getObject(1) != null) {
                    currentCreatorId = ((Number) result.getObject(1)).longValue();
                }
            }
        }
        boolean creatorStillInGroup = false;
        if (currentCreatorId != null) {
            try (PreparedStatement check = connection.prepareStatement(
                "SELECT 1 FROM users WHERE id=? AND group_id=?"
            )) {
                check.setLong(1, currentCreatorId);
                check.setLong(2, groupId);
                try (ResultSet result = check.executeQuery()) {
                    creatorStillInGroup = result.next();
                }
            }
        }
        if (!creatorStillInGroup && firstRemainingUserId != null) {
            try (PreparedStatement transfer = connection.prepareStatement(
                "UPDATE interview_groups SET creator_user_id=? WHERE id=?"
            )) {
                transfer.setLong(1, firstRemainingUserId);
                transfer.setLong(2, groupId);
                transfer.executeUpdate();
            }
        }
        return false;
    }

    public static void ensureGroupCreatorIfEmpty(Connection connection, long groupId, long candidateUserId) throws Exception {
        try (PreparedStatement update = connection.prepareStatement(
            "UPDATE interview_groups SET creator_user_id=? WHERE id=? AND creator_user_id IS NULL"
        )) {
            update.setLong(1, candidateUserId);
            update.setLong(2, groupId);
            update.executeUpdate();
        }
    }

    public static void cancelPendingRequestsForUser(Connection connection, long userId, long reviewerId) throws Exception {
        try (PreparedStatement cancel = connection.prepareStatement(
            "UPDATE group_join_requests SET status='cancelled',reviewed_at=NOW(),reviewed_by=? "
                + "WHERE user_id=? AND status='pending'"
        )) {
            cancel.setLong(1, reviewerId);
            cancel.setLong(2, userId);
            cancel.executeUpdate();
        }
    }

    private void markRequestStatus(Connection connection, long requestId, String status, long reviewerId) throws Exception {
        try (PreparedStatement update = connection.prepareStatement(
            "UPDATE group_join_requests SET status=?,reviewed_at=NOW(),reviewed_by=? WHERE id=?"
        )) {
            update.setString(1, status);
            update.setLong(2, reviewerId);
            update.setLong(3, requestId);
            update.executeUpdate();
        }
    }

    private void ensureGroupNameAvailable(Connection connection, String cleanName) throws Exception {
        try (PreparedStatement duplicate = connection.prepareStatement(
            "SELECT 1 FROM interview_groups WHERE lower(trim(name))=lower(?)"
        )) {
            duplicate.setString(1, cleanName);
            try (ResultSet result = duplicate.executeQuery()) {
                if (result.next()) throw new GroupConflictException("已存在同名小组，请换一个名称");
            }
        }
    }

    private CurrentGroupView loadCurrentGroup(Connection connection, UserIdentity user) throws Exception {
        long groupId = user.groupId();
        String name;
        Long creatorId;
        try (PreparedStatement stmt = connection.prepareStatement(
            "SELECT name,creator_user_id FROM interview_groups WHERE id=?"
        )) {
            stmt.setLong(1, groupId);
            try (ResultSet result = stmt.executeQuery()) {
                if (!result.next()) return null;
                name = result.getString(1);
                Object creatorObj = result.getObject(2);
                creatorId = creatorObj == null ? null : ((Number) creatorObj).longValue();
            }
        }
        List<GroupMemberView> members = new ArrayList<>();
        String creatorName = "";
        try (PreparedStatement stmt = connection.prepareStatement(
            "SELECT id,email,display_name FROM users WHERE group_id=? AND disabled_at IS NULL "
                + "ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END,created_at ASC,id ASC"
        )) {
            stmt.setLong(1, groupId);
            stmt.setLong(2, creatorId == null ? -1L : creatorId);
            try (ResultSet result = stmt.executeQuery()) {
                while (result.next()) {
                    long memberId = result.getLong("id");
                    String memberEmail = result.getString("email");
                    String display = nonBlankName(result.getString("display_name"), memberEmail);
                    boolean isCreator = creatorId != null && creatorId == memberId;
                    if (isCreator) creatorName = display;
                    members.add(new GroupMemberView(String.valueOf(memberId), memberEmail, display, isCreator));
                }
            }
        }
        boolean isCreator = creatorId != null && creatorId == user.id();
        return new CurrentGroupView(
            String.valueOf(groupId),
            name,
            creatorId == null ? "" : String.valueOf(creatorId),
            creatorName,
            isCreator,
            List.copyOf(members)
        );
    }

    private List<PendingRequestView> loadMyPendingRequests(Connection connection, long userId) throws Exception {
        List<PendingRequestView> items = new ArrayList<>();
        try (PreparedStatement stmt = connection.prepareStatement(
            "SELECT r.id,r.group_id,g.name AS group_name,r.created_at "
                + "FROM group_join_requests r JOIN interview_groups g ON g.id=r.group_id "
                + "WHERE r.user_id=? AND r.status='pending' ORDER BY r.created_at DESC,r.id DESC"
        )) {
            stmt.setLong(1, userId);
            try (ResultSet result = stmt.executeQuery()) {
                while (result.next()) {
                    items.add(new PendingRequestView(
                        String.valueOf(result.getLong("id")),
                        String.valueOf(result.getLong("group_id")),
                        result.getString("group_name"),
                        DatabaseTime.instant(result, "created_at")
                    ));
                }
            }
        }
        return List.copyOf(items);
    }

    private List<IncomingRequestView> loadIncomingRequests(Connection connection, long groupId) throws Exception {
        List<IncomingRequestView> items = new ArrayList<>();
        try (PreparedStatement stmt = connection.prepareStatement(
            "SELECT r.id,r.user_id,u.email,u.display_name,r.created_at "
                + "FROM group_join_requests r JOIN users u ON u.id=r.user_id "
                + "WHERE r.group_id=? AND r.status='pending' AND u.disabled_at IS NULL "
                + "ORDER BY r.created_at ASC,r.id ASC"
        )) {
            stmt.setLong(1, groupId);
            try (ResultSet result = stmt.executeQuery()) {
                while (result.next()) {
                    String applicantEmail = result.getString("email");
                    items.add(new IncomingRequestView(
                        String.valueOf(result.getLong("id")),
                        String.valueOf(result.getLong("user_id")),
                        applicantEmail,
                        nonBlankName(result.getString("display_name"), applicantEmail),
                        DatabaseTime.instant(result, "created_at")
                    ));
                }
            }
        }
        return List.copyOf(items);
    }

    private List<GroupSummary> listGroups(
        Connection connection,
        String keyword,
        Set<Long> myPendingGroupIds,
        Long currentGroupId
    ) throws Exception {
        List<GroupSummary> items = new ArrayList<>();
        String sql = "SELECT g.id,g.name,g.creator_user_id,c.display_name AS creator_display_name,c.email AS creator_email,"
            + "COUNT(u.id) AS member_count "
            + "FROM interview_groups g "
            + "LEFT JOIN users c ON c.id=g.creator_user_id "
            + "LEFT JOIN users u ON u.group_id=g.id AND u.disabled_at IS NULL "
            + "GROUP BY g.id,g.name,g.creator_user_id,c.display_name,c.email "
            + "ORDER BY lower(g.name),g.id LIMIT ?";
        try (PreparedStatement stmt = connection.prepareStatement(sql)) {
            stmt.setInt(1, MAX_GROUPS);
            try (ResultSet result = stmt.executeQuery()) {
                while (result.next()) {
                    long id = result.getLong("id");
                    String name = result.getString("name");
                    String creatorName = nonBlankName(result.getString("creator_display_name"), result.getString("creator_email"));
                    if (!keyword.isBlank()) {
                        String hay = (name + " " + creatorName).toLowerCase(Locale.ROOT);
                        if (!hay.contains(keyword)) continue;
                    }
                    items.add(new GroupSummary(
                        String.valueOf(id),
                        name,
                        result.getInt("member_count"),
                        creatorName,
                        myPendingGroupIds.contains(id),
                        currentGroupId != null && currentGroupId == id
                    ));
                }
            }
        }
        return List.copyOf(items);
    }

    private UserIdentity requireActiveUser(Connection connection, String email) throws Exception {
        try (PreparedStatement stmt = connection.prepareStatement(
            "SELECT id,email,display_name,group_id,is_admin FROM users WHERE lower(email)=? AND disabled_at IS NULL"
        )) {
            stmt.setString(1, email == null ? "" : email.trim().toLowerCase(Locale.ROOT));
            try (ResultSet result = stmt.executeQuery()) {
                if (!result.next()) throw new GroupForbiddenException("当前账号不可用");
                Object grp = result.getObject("group_id");
                return new UserIdentity(
                    result.getLong("id"),
                    result.getString("email"),
                    result.getString("display_name"),
                    grp == null ? null : ((Number) grp).longValue(),
                    result.getBoolean("is_admin")
                );
            }
        }
    }

    private String cleanGroupName(String raw) {
        String clean = raw == null ? "" : raw.trim().replaceAll("\\s+", " ");
        if (clean.isBlank() || clean.length() > 40) {
            throw new GroupValidationException("小组名称需为 1–40 个字符");
        }
        return clean;
    }

    private String nonBlankName(String displayName, String email) {
        if (displayName != null && !displayName.isBlank()) return displayName.trim();
        if (email != null && !email.isBlank()) {
            int at = email.indexOf('@');
            return at > 0 ? email.substring(0, at) : email;
        }
        return "";
    }

    private Connection openConnection() throws Exception {
        var status = applicationSandboxService.status();
        if (!status.enabled()) throw new GroupDisabledException(status.message());
        LegacyDatabaseUrl config = LegacyDatabaseUrl.parse(com.jobtracker.careerflow.config.AppEnvironment.databaseUrl(environment));
        Properties properties = new Properties();
        if (config.username() != null) properties.setProperty("user", config.username());
        if (config.password() != null) properties.setProperty("password", config.password());
        properties.setProperty("ApplicationName", "careerflow-groups");
        return PooledConnections.open(config, properties);
    }

    private record UserIdentity(long id, String email, String displayName, Long groupId, boolean isAdmin) {}

    public record GroupMemberView(String id, String email, String displayName, boolean isCreator) {}
    public record CurrentGroupView(String id, String name, String creatorUserId, String creatorName,
                                   boolean isCreator, List<GroupMemberView> members) {}
    public record PendingRequestView(String id, String groupId, String groupName, String createdAt) {}
    public record IncomingRequestView(String id, String userId, String email, String displayName, String createdAt) {}
    public record GroupSummary(String id, String name, int memberCount, String creatorName,
                               boolean hasPendingRequest, boolean isCurrentGroup) {}
    public record GroupOverview(CurrentGroupView currentGroup, List<PendingRequestView> myPendingRequests,
                                List<IncomingRequestView> incomingRequests, List<GroupSummary> groups) {}
    public record GroupMutationResult(boolean ok, String groupId, String message) {}
    public record JoinRequestResult(boolean ok, String requestId, String message) {}

    public static class GroupDisabledException extends RuntimeException { public GroupDisabledException(String m) { super(m); } }
    public static class GroupValidationException extends RuntimeException { public GroupValidationException(String m) { super(m); } }
    public static class GroupConflictException extends RuntimeException { public GroupConflictException(String m) { super(m); } }
    public static class GroupForbiddenException extends RuntimeException { public GroupForbiddenException(String m) { super(m); } }
    public static class GroupNotFoundException extends RuntimeException { public GroupNotFoundException(String m) { super(m); } }
}
