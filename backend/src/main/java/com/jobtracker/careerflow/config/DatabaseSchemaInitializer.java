package com.jobtracker.careerflow.config;

import com.jobtracker.careerflow.database.LegacyDatabaseUrl;
import com.jobtracker.careerflow.database.PooledConnections;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.env.Environment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.Statement;
import java.util.Properties;

@Component
@Order(10)
public class DatabaseSchemaInitializer implements ApplicationRunner {
    private final Environment environment;

    public DatabaseSchemaInitializer(Environment environment) {
        this.environment = environment;
    }

    @Override
    public void run(ApplicationArguments args) throws Exception {
        String databaseUrl = AppEnvironment.databaseUrl(environment);
        if (databaseUrl == null) return;
        LegacyDatabaseUrl config = LegacyDatabaseUrl.parse(databaseUrl);
        Properties properties = new Properties();
        if (config.username() != null) properties.setProperty("user", config.username());
        if (config.password() != null) properties.setProperty("password", config.password());
        properties.setProperty("ApplicationName", "job-tracker-schema");
        String resource = config.isSqlite() ? "schema-sqlite.sql" : "schema.sql";
        String sql = new ClassPathResource(resource).getContentAsString(StandardCharsets.UTF_8);
        try (Connection connection = PooledConnections.open(config, properties);
             Statement statement = connection.createStatement()) {
            if (config.isSqlite()) {
                for (String command : sql.split(";")) {
                    if (!command.isBlank()) statement.execute(command);
                }
                boolean hasBodyHtml = false;
                try (var columns = statement.executeQuery("PRAGMA table_info(collected_mails)")) {
                    while (columns.next()) if ("body_html".equalsIgnoreCase(columns.getString("name"))) hasBodyHtml = true;
                }
                if (!hasBodyHtml) statement.executeUpdate("ALTER TABLE collected_mails ADD COLUMN body_html TEXT");
                boolean hasCreatorUserId = false;
                try (var columns = statement.executeQuery("PRAGMA table_info(interview_groups)")) {
                    while (columns.next()) if ("creator_user_id".equalsIgnoreCase(columns.getString("name"))) hasCreatorUserId = true;
                }
                if (!hasCreatorUserId) {
                    statement.executeUpdate("ALTER TABLE interview_groups ADD COLUMN creator_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL");
                }
                boolean hasResumeDisplayName = false;
                try (var columns = statement.executeQuery("PRAGMA table_info(resume_attachments)")) {
                    while (columns.next()) if ("display_name".equalsIgnoreCase(columns.getString("name"))) hasResumeDisplayName = true;
                }
                if (!hasResumeDisplayName) {
                    statement.executeUpdate("ALTER TABLE resume_attachments ADD COLUMN display_name TEXT NOT NULL DEFAULT ''");
                }
            } else {
                statement.execute(sql);
                statement.executeUpdate("ALTER TABLE collected_mails ADD COLUMN IF NOT EXISTS body_html TEXT");
                statement.executeUpdate("ALTER TABLE interview_groups ADD COLUMN IF NOT EXISTS creator_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL");
                statement.executeUpdate("ALTER TABLE resume_attachments ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT ''");
            }
            statement.executeUpdate("DELETE FROM sessions WHERE expires_at <= NOW()");
            String adminEmail = environment.getProperty("ADMIN_EMAIL", "").trim().toLowerCase();
            if (!adminEmail.isBlank()) {
                try (var update = connection.prepareStatement("UPDATE users SET is_admin=TRUE WHERE lower(email)=?")) {
                    update.setString(1, adminEmail);
                    update.executeUpdate();
                }
            }
        }
    }
}
