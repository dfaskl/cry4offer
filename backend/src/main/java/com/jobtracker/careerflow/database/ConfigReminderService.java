package com.jobtracker.careerflow.database;

import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Properties;

@Component
public class ConfigReminderService {
    private final Environment environment;
    private final ObjectMapper objectMapper;
    private final ApplicationService applicationSandboxService;
    private final AdminService adminService;

    public ConfigReminderService(
        Environment environment,
        ObjectMapper objectMapper,
        ApplicationService applicationSandboxService,
        AdminService adminService
    ) {
        this.environment = environment;
        this.objectMapper = objectMapper;
        this.applicationSandboxService = applicationSandboxService;
        this.adminService = adminService;
    }

    public PendingReminders pendingForUser(String email) throws Exception {
        try (Connection connection = openConnection()) {
            long userId;
            boolean hasApiKey;
            boolean hasMailAccount;
            boolean hasResume;
            try (PreparedStatement userStmt = connection.prepareStatement(
                "SELECT u.id,d.data::text AS user_data,"
                    + "(c.encrypted_api_key IS NOT NULL) AS has_api_key,"
                    + "EXISTS(SELECT 1 FROM mail_accounts m WHERE m.user_id=u.id) AS has_mail_account "
                    + "FROM users u LEFT JOIN user_data d ON d.user_id=u.id LEFT JOIN api_configs c ON c.user_id=u.id "
                    + "WHERE lower(u.email)=? AND u.disabled_at IS NULL"
            )) {
                userStmt.setString(1, email == null ? "" : email.trim().toLowerCase(Locale.ROOT));
                try (ResultSet result = userStmt.executeQuery()) {
                    if (!result.next()) return new PendingReminders(List.of());
                    userId = result.getLong("id");
                    hasApiKey = result.getBoolean("has_api_key");
                    hasMailAccount = result.getBoolean("has_mail_account");
                    hasResume = adminService.hasConfiguredResume(result.getString("user_data"));
                }
            }

            List<ReminderView> pending = new ArrayList<>();
            List<Long> autoAckIds = new ArrayList<>();
            try (PreparedStatement stmt = connection.prepareStatement(
                "SELECT r.id,r.missing_items,r.note,r.created_at,a.display_name AS admin_name,a.email AS admin_email "
                    + "FROM user_config_reminders r LEFT JOIN users a ON a.id=r.admin_user_id "
                    + "WHERE r.user_id=? AND r.acknowledged_at IS NULL "
                    + "ORDER BY r.created_at DESC,r.id DESC LIMIT 20"
            )) {
                stmt.setLong(1, userId);
                try (ResultSet result = stmt.executeQuery()) {
                    while (result.next()) {
                        long id = result.getLong("id");
                        List<String> requested = parseItems(result.getString("missing_items"));
                        List<String> stillMissing = new ArrayList<>();
                        for (String item : requested) {
                            if ("api".equals(item) && !hasApiKey) stillMissing.add(item);
                            else if ("mail".equals(item) && !hasMailAccount) stillMissing.add(item);
                            else if ("resume".equals(item) && !hasResume) stillMissing.add(item);
                        }
                        if (stillMissing.isEmpty()) {
                            autoAckIds.add(id);
                            continue;
                        }
                        String adminName = result.getString("admin_name");
                        if (adminName == null || adminName.isBlank()) {
                            String adminEmail = result.getString("admin_email");
                            adminName = adminEmail != null && adminEmail.contains("@")
                                ? adminEmail.substring(0, adminEmail.indexOf('@'))
                                : "管理员";
                        }
                        pending.add(new ReminderView(
                            String.valueOf(id),
                            List.copyOf(stillMissing),
                            result.getString("note") == null ? "" : result.getString("note"),
                            adminName,
                            DatabaseTime.instant(result, "created_at")
                        ));
                    }
                }
            }
            for (Long id : autoAckIds) {
                try (PreparedStatement ack = connection.prepareStatement(
                    "UPDATE user_config_reminders SET acknowledged_at=NOW() WHERE id=? AND user_id=?"
                )) {
                    ack.setLong(1, id);
                    ack.setLong(2, userId);
                    ack.executeUpdate();
                }
            }
            return new PendingReminders(List.copyOf(pending));
        }
    }

    public AckResult acknowledge(String email, Long reminderId, boolean all) throws Exception {
        try (Connection connection = openConnection()) {
            long userId;
            try (PreparedStatement userStmt = connection.prepareStatement(
                "SELECT id FROM users WHERE lower(email)=? AND disabled_at IS NULL"
            )) {
                userStmt.setString(1, email == null ? "" : email.trim().toLowerCase(Locale.ROOT));
                try (ResultSet result = userStmt.executeQuery()) {
                    if (!result.next()) return new AckResult(true, 0);
                    userId = result.getLong(1);
                }
            }
            int updated;
            if (all || reminderId == null) {
                try (PreparedStatement ack = connection.prepareStatement(
                    "UPDATE user_config_reminders SET acknowledged_at=NOW() WHERE user_id=? AND acknowledged_at IS NULL"
                )) {
                    ack.setLong(1, userId);
                    updated = ack.executeUpdate();
                }
            } else {
                try (PreparedStatement ack = connection.prepareStatement(
                    "UPDATE user_config_reminders SET acknowledged_at=NOW() WHERE id=? AND user_id=? AND acknowledged_at IS NULL"
                )) {
                    ack.setLong(1, reminderId);
                    ack.setLong(2, userId);
                    updated = ack.executeUpdate();
                }
            }
            return new AckResult(true, updated);
        }
    }

    private List<String> parseItems(String json) {
        List<String> items = new ArrayList<>();
        try {
            JsonNode node = objectMapper.readTree(json == null || json.isBlank() ? "[]" : json);
            if (node.isArray()) {
                for (JsonNode entry : node) {
                    String value = entry.asText("").trim().toLowerCase(Locale.ROOT);
                    if (!value.isBlank() && !items.contains(value)) items.add(value);
                }
            }
        } catch (Exception ignored) {
            // ignore malformed legacy payload
        }
        return items;
    }

    private Connection openConnection() throws Exception {
        var status = applicationSandboxService.status();
        if (!status.enabled()) throw new ReminderDisabledException(status.message());
        LegacyDatabaseUrl config = LegacyDatabaseUrl.parse(com.jobtracker.careerflow.config.AppEnvironment.databaseUrl(environment));
        Properties properties = new Properties();
        if (config.username() != null) properties.setProperty("user", config.username());
        if (config.password() != null) properties.setProperty("password", config.password());
        properties.setProperty("ApplicationName", "careerflow-reminders");
        return PooledConnections.open(config, properties);
    }

    public record ReminderView(String id, List<String> missingItems, String note, String adminName, String createdAt) {}
    public record PendingReminders(List<ReminderView> reminders) {}
    public record AckResult(boolean ok, int acknowledged) {}

    public static class ReminderDisabledException extends RuntimeException {
        public ReminderDisabledException(String message) { super(message); }
    }
}
